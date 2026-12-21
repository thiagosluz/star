/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  APLICAÇÃO — Álbum de cartas
 *
 *  O álbum é a leitura que dá sentido à coleção: mostra o que a pessoa TEM, o
 *  que FALTA (com raridade e silhueta) e quanto do conjunto já foi completado.
 *  Sem os buracos visíveis, colecionar vira só acumular.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import {
  COLLECTION_BONUS_TRIGGER,
  collectionMissingLabel,
  collectionProgress,
  type CollectionProgress,
} from '@/domain/gamification/card-collection-rules';
import {
  cardHowToEarn,
  cardProvenance,
  missionProgressIdFromSourceRef,
} from '@/domain/gamification/gamification-facts';
import { isUuid } from '@/domain/validation/id-rules';
import { withTenant, type TxClient } from '@/lib/db/tenant-client';
import { cardFace, collectorNumbers, type CardFace } from '@/domain/gamification/card-face';
import { errorMessage } from '@/lib/db/prisma-errors';
import {
  MAX_PINNED_CARDS,
  resolveArt,
  resolvePalette,
  summarizeAlbum,
  type AlbumEntry,
  type AlbumSummary,
  type CardAnimation,
  type CardArt,
  type CardPalette,
  type CardParticle,
} from '@/domain/gamification/card-rules';
import type { CardRarity, CardTrigger } from '@/domain/gamification/types';
import { logger } from '@/lib/observability/logger';

export type CardErrorCode = 'NOT_FOUND' | 'NOT_OWNED' | 'PIN_LIMIT' | 'INTERNAL';

export type CardResult<T> =
  | ({ ok: true } & T)
  | { ok: false; code: CardErrorCode; message: string };

// ───────────────────────────────────────────────────────────────────────────────
//  Visão da carta
// ───────────────────────────────────────────────────────────────────────────────
export interface CardView {
  templateId: string;
  slug: string;
  name: string;
  description: string | null;
  lore: string | null;
  rarity: CardRarity;
  levelRequired: number;
  palette: CardPalette;
  art: CardArt;
  /** Quantas unidades ainda existem (null = ilimitado). */
  remainingSupply: number | null;
  mintedCount: number;
  isActive: boolean;
  isSecret: boolean;
  trigger: CardTrigger;
  /** Para quem ainda não tem: como ganhar ("Conclua um parecer", "Alcance 1000 XP"). */
  howToEarn: string;
  /** Para quem tem: de onde veio — o verso diz isto (FASE 178 · ADR-625). */
  earnedFrom: string | null;

  /** Dados da carta no álbum DESTA pessoa. */
  userCardId: string | null;
  owned: boolean;
  quantity: number;
  isFoil: boolean;
  isPinned: boolean;
  /**
   * O nível da carta — sobe a cada troca de repetidas (F180 · ADR-635). Vive na cópia
   * COMUM, que é a que troca; quem só tem a holográfica está no nível 1.
   */
  level: number;
  /** Cópias da versão comum: é delas que sai a troca (a primeira nunca entra). */
  plainQuantity: number;
  /**
   * Número da carta na coleção (`#005/008`, Cartas · Fase 1): a posição na ordem
   * do álbum (raridade, depois nome). Secretas não descobertas ficam fora — como no
   * total do progresso —, então descobrir uma secreta pode renumerar as seguintes.
   */
  collectorNumber: number;
  collectionTotal: number;
  /** Quando esta pessoa a conquistou — o verso da carta mostra esta data (FASE 48). */
  grantedAt: Date | null;
  animation: CardAnimation;
  particle: CardParticle;
  /**
   * Cópias que a pessoa ganhou e ainda não VIU chegar (Cartas · Fase 3): o álbum
   * abre com a revelação em tela cheia delas. `null` quando não há nada a revelar.
   */
  reveal: CardRevealView | null;
}

/**
 * O álbum de cada pessoa: as cartas ativas e as excluídas que ela tem.
 *
 * ── CARTA EXCLUÍDA CONTINUA NO ÁLBUM DE QUEM A GANHOU (FASE 43) ──────
 *
 *  Excluir uma carta pára de concedê-la e a tira do catálogo — mas ela é
 *  uma CONQUISTA de quem já a recebeu. Sem esta ressalva, a exclusão
 *  apagaria do álbum alheio o que a pessoa conquistou, que é exatamente o
 *  que uma coleção não pode fazer. Quem NÃO tem deixa de vê-la.
 */
function albumTemplatesWhere(tenantId: string, userId: string) {
  return { tenantId, OR: [{ deletedAt: null }, { userCards: { some: { tenantId, userId } } }] };
}

/** A ordem do álbum — e, por ela, o número da carta na coleção. */
const ALBUM_ORDER = [{ rarity: 'asc' as const }, { name: 'asc' as const }];

export interface OwnedCardFace extends CardFace {
  collectorNumber: number;
  collectionTotal: number;
}

/**
 * O álbum de uma pessoa visto de fora — perfil público e link compartilhado —, com a
 * MESMA regra do álbum: a face de cada carta (`cardFace`, `collectorNumbers`) e o resumo
 * da coleção (`summarizeAlbum`). A carta foil no álbum é foil no perfil, com o mesmo
 * número, nível e cópias; "3 de 8 cartas" no álbum é "3 de 8 cartas" no perfil.
 */
export async function loadAlbumFacts(
  tx: TxClient,
  input: { tenantId: string; userId: string; templateIds: readonly string[] },
): Promise<{ faces: Map<string, OwnedCardFace>; summary: AlbumSummary }> {
  const [templates, owned] = await Promise.all([
    tx.cardTemplate.findMany({
      where: albumTemplatesWhere(input.tenantId, input.userId),
      orderBy: ALBUM_ORDER,
      select: { id: true, slug: true, name: true, rarity: true, isSecret: true },
    }),
    tx.userCard.findMany({
      where: { tenantId: input.tenantId, userId: input.userId },
      select: { cardTemplateId: true, isFoil: true, quantity: true, level: true, isPinned: true },
    }),
  ]);

  const copiesOf = (templateId: string) => owned.filter((copy) => copy.cardTemplateId === templateId);
  const ownedIds = new Set(owned.map((copy) => copy.cardTemplateId));
  const numbers = collectorNumbers(templates, ownedIds);

  const faces = new Map<string, OwnedCardFace>();
  for (const templateId of input.templateIds) {
    const copies = copiesOf(templateId);
    if (copies.length === 0) continue;
    const number = numbers.get(templateId);
    faces.set(templateId, {
      ...cardFace(copies),
      collectorNumber: number?.number ?? 0,
      collectionTotal: number?.total ?? 0,
    });
  }

  const summary = summarizeAlbum(
    templates.map((template) => {
      const copies = copiesOf(template.id);
      return {
        templateId: template.id,
        slug: template.slug,
        name: template.name,
        rarity: template.rarity,
        owned: copies.length > 0,
        ...cardFace(copies),
        isPinned: copies.some((copy) => copy.isPinned),
        secret: template.isSecret,
      };
    }),
  );

  return { faces, summary };
}

/** A face das cartas que o link compartilhado mostra. */
export async function loadCardFaces(
  tx: TxClient,
  input: { tenantId: string; userId: string; templateIds: readonly string[] },
): Promise<Map<string, OwnedCardFace>> {
  return (await loadAlbumFacts(tx, input)).faces;
}

export interface CardRevealView {
  copies: number;
  /** Entre as cópias não vistas há a holográfica. */
  foil: boolean;
  /** Primeira vez no álbum: nenhuma cópia desta carta foi vista ainda. */
  isNew: boolean;
}

export interface AlbumView {
  cards: CardView[];
  summary: AlbumSummary;
  pinned: CardView[];
  /** Cartas recentes, na ordem em que foram obtidas. */
  recent: CardView[];
  /** Cartas secretas ainda não obtidas (não aparecem no álbum, só no aviso). */
  hiddenSecrets: number;
  /** As coleções de evento que têm carta-bônus — o objetivo do álbum (F180 · ADR-634). */
  collections: AlbumCollection[];
}

export interface AlbumCollection {
  eventId: string;
  eventTitle: string;
  progress: CollectionProgress;
  missingLabel: string | null;
  bonusNames: string[];
  bonusOwned: boolean;
}

/**
 * Álbum completo: catálogo + o que a pessoa possui.
 *
 * Uma única consulta ao catálogo e uma à coleção; a junção acontece em memória.
 * Fazer uma consulta por carta seria N+1 em uma tela que sempre mostra o
 * catálogo inteiro.
 */
export async function getAlbum(tenantId: string, userId: string): Promise<CardResult<AlbumView>> {
  try {
    const data = await withTenant(tenantId, async (tx) => {
      const [templates, owned] = await Promise.all([
        tx.cardTemplate.findMany({
          where: albumTemplatesWhere(tenantId, userId),
          orderBy: ALBUM_ORDER,
          select: {
            id: true,
            slug: true,
            name: true,
            description: true,
            lore: true,
            rarity: true,
            levelRequired: true,
            palette: true,
            art: true,
            maxSupply: true,
            mintedCount: true,
            isActive: true,
            isSecret: true,
            trigger: true,
            triggerCondition: true,
            eventId: true,
            deletedAt: true,
            event: { select: { title: true } },
            /** A carta-prêmio de missão visível tem a missão como caminho (A3). */
            taskDefinitions: {
              where: { deletedAt: null, isActive: true, isVisible: true },
              select: { name: true },
              orderBy: { displayOrder: 'asc' },
              take: 1,
            },
          },
        }),
        tx.userCard.findMany({
          where: { tenantId, userId },
          select: {
            id: true,
            cardTemplateId: true,
            quantity: true,
            level: true,
            isFoil: true,
            isPinned: true,
            grantedAt: true,
            source: true,
            sourceRef: true,
            toReveal: true,
          },
        }),
      ]);

      /**
       * A carta-prêmio guarda o progresso da missão (`task:<id>`); o nome da missão
       * vem numa consulta só, para todas as cartas do álbum.
       */
      const progressIds = owned.flatMap((card) => {
        const id = missionProgressIdFromSourceRef(card.sourceRef);
        return id && isUuid(id) ? [id] : [];
      });
      const missionRows = progressIds.length
        ? await tx.userTaskProgress.findMany({
            where: { tenantId, userId, id: { in: progressIds } },
            select: { id: true, taskDefinition: { select: { name: true } } },
          })
        : [];
      const missionNames = new Map(missionRows.map((row) => [row.id, row.taskDefinition.name]));

      return { templates, owned, missionNames };
    });

    /** Agrupa por template, preservando a variante foil como item separado. */
    const ownedByTemplate = new Map<string, typeof data.owned>();
    for (const card of data.owned) {
      const bucket = ownedByTemplate.get(card.cardTemplateId) ?? [];
      bucket.push(card);
      ownedByTemplate.set(card.cardTemplateId, bucket);
    }

    const cards: CardView[] = [];

    for (const template of data.templates) {
      const palette = resolvePalette(template.palette, template.rarity);
      const art = resolveArt(template.art);

      const mine = ownedByTemplate.get(template.id) ?? [];
      const plain = mine.find((card) => !card.isFoil) ?? null;
      const foil = mine.find((card) => card.isFoil) ?? null;
      const main = plain ?? foil;

      /**
       * Carta secreta não obtida fica FORA da listagem: o segredo é o atrativo.
       * Mesmo assim ela é contada em `hiddenSecrets` para que a existência de
       * conteúdo oculto seja honesta.
       */
      if (template.isSecret && !main) continue;

      cards.push({
        templateId: template.id,
        slug: template.slug,
        name: template.name,
        description: template.description,
        lore: template.lore,
        rarity: template.rarity,
        levelRequired: template.levelRequired,
        palette,
        art,
        remainingSupply: template.maxSupply === 0 ? null : Math.max(0, template.maxSupply - template.mintedCount),
        mintedCount: template.mintedCount,
        isActive: template.isActive,
        isSecret: template.isSecret,
        trigger: template.trigger,
        howToEarn: cardHowToEarn({
          trigger: template.trigger,
          condition: template.triggerCondition,
          rewardOfMission: template.taskDefinitions[0]?.name ?? null,
        }),
        earnedFrom: main
          ? cardProvenance({
              source: main.source,
              sourceRef: main.sourceRef,
              missionName: data.missionNames.get(missionProgressIdFromSourceRef(main.sourceRef) ?? '') ?? null,
            })
          : null,
        userCardId: main?.id ?? null,
        owned: Boolean(main),
        ...cardFace(mine),
        isPinned: mine.some((card) => card.isPinned),
        grantedAt: main?.grantedAt ?? null,
        animation: art.animation,
        particle: art.particle,
        collectorNumber: 0,
        collectionTotal: 0,
        reveal: revealOf(plain, foil),
      });
    }

    const numbers = collectorNumbers(data.templates, new Set(ownedByTemplate.keys()));
    for (const card of cards) {
      const number = numbers.get(card.templateId);
      card.collectorNumber = number?.number ?? 0;
      card.collectionTotal = number?.total ?? 0;
    }

    const collections = buildCollections(data.templates, ownedByTemplate);

    const albumEntries: AlbumEntry[] = cards.map((card) => ({
      templateId: card.templateId,
      slug: card.slug,
      name: card.name,
      rarity: card.rarity,
      owned: card.owned,
      isFoil: card.isFoil,
      quantity: card.quantity,
      plainQuantity: card.plainQuantity,
      level: card.level,
      isPinned: card.isPinned,
      secret: card.isSecret,
    }));

    const recent = [...cards]
      .filter((card) => card.owned)
      .sort((a, b) => a.rarity.localeCompare(b.rarity))
      .slice(0, MAX_PINNED_CARDS * 2);

    return {
      ok: true as const,
      cards,
      summary: summarizeAlbum(albumEntries),
      pinned: cards.filter((card) => card.isPinned),
      recent,
      hiddenSecrets: data.templates.filter(
        (template) => template.isSecret && !ownedByTemplate.has(template.id),
      ).length,
      collections,
    };
  } catch (error) {
    logger.error(`[gamification] falha ao carregar álbum: ${errorMessage(error)}`);
    return { ok: false as const, code: 'INTERNAL', message: 'Não foi possível carregar o álbum.' };
  }
}

/**
 * Uma coleção por evento que tem carta-bônus ativa. Evento sem bônus não vira
 * coleção na tela: "complete o conjunto" sem prêmio seria objetivo sem motivo.
 */
function buildCollections(
  templates: readonly {
    id: string;
    name: string;
    isSecret: boolean;
    isActive: boolean;
    deletedAt: Date | null;
    trigger: CardTrigger;
    eventId: string | null;
    event: { title: string } | null;
  }[],
  ownedByTemplate: ReadonlyMap<string, unknown>,
): AlbumCollection[] {
  const live = templates.filter((template) => template.isActive && template.deletedAt === null && template.eventId);
  const eventIds = [...new Set(live.filter((t) => t.trigger === COLLECTION_BONUS_TRIGGER).map((t) => t.eventId!))];
  const ownedIds = new Set(ownedByTemplate.keys());

  return eventIds.flatMap((eventId) => {
    const ofEvent = live.filter((template) => template.eventId === eventId);
    const bonuses = ofEvent.filter((template) => template.trigger === COLLECTION_BONUS_TRIGGER);
    const members = ofEvent.filter((template) => template.trigger !== COLLECTION_BONUS_TRIGGER);
    if (members.length === 0) return [];
    const progress = collectionProgress(members, ownedIds);
    return [
      {
        eventId,
        eventTitle: ofEvent[0]?.event?.title ?? 'Evento',
        progress,
        missingLabel: collectionMissingLabel(progress),
        bonusNames: bonuses.filter((bonus) => !bonus.isSecret).map((bonus) => bonus.name),
        bonusOwned: bonuses.some((bonus) => ownedIds.has(bonus.id)),
      },
    ];
  });
}

// ───────────────────────────────────────────────────────────────────────────────
//  Fixar no perfil
// ───────────────────────────────────────────────────────────────────────────────
/**
 * Fixa/desafixa uma carta no perfil público.
 *
 * Duas regras:
 *   • só se fixa carta QUE A PESSOA POSSUI — o contrário seria exibir uma
 *     conquista que não existe;
 *   • no máximo `MAX_PINNED_CARDS` cartas, senão o "destaque" deixa de destacar.
 */
export async function setCardPinned(input: {
  tenantId: string;
  userId: string;
  userCardId: string;
  isPinned: boolean;
}): Promise<CardResult<{ pinnedCount: number }>> {
  try {
    return await withTenant(input.tenantId, async (tx) => {
      const card = await tx.userCard.findFirst({
        where: { id: input.userCardId, tenantId: input.tenantId, userId: input.userId },
        select: { id: true },
      });

      if (!card) {
        return {
          ok: false as const,
          code: 'NOT_OWNED' as const,
          message: 'Esta carta não está no seu álbum.',
        };
      }

      if (input.isPinned) {
        const pinnedCount = await tx.userCard.count({
          where: { tenantId: input.tenantId, userId: input.userId, isPinned: true },
        });

        if (pinnedCount >= MAX_PINNED_CARDS) {
          return {
            ok: false as const,
            code: 'PIN_LIMIT' as const,
            message: `Você já destacou ${MAX_PINNED_CARDS} cartas. Desafixe uma para destacar outra.`,
          };
        }
      }

      await tx.userCard.update({
        where: { id: card.id },
        data: { isPinned: input.isPinned },
      });

      const pinnedCount = await tx.userCard.count({
        where: { tenantId: input.tenantId, userId: input.userId, isPinned: true },
      });

      return { ok: true as const, pinnedCount };
    });
  } catch (error) {
    logger.error(`[gamification] falha ao fixar carta: ${errorMessage(error)}`);
    return { ok: false as const, code: 'INTERNAL', message: 'Não foi possível alterar o destaque.' };
  }
}

function revealOf(
  plain: { toReveal: number; quantity: number } | null,
  foil: { toReveal: number; quantity: number } | null,
): CardRevealView | null {
  const copies = (plain?.toReveal ?? 0) + (foil?.toReveal ?? 0);
  if (copies <= 0) return null;
  const quantity = (plain?.quantity ?? 0) + (foil?.quantity ?? 0);
  return { copies, foil: (foil?.toReveal ?? 0) > 0, isNew: copies >= quantity };
}

/**
 * A pessoa viu a revelação (Cartas · Fase 3): zera as cópias não vistas das cartas
 * indicadas — ou de todas, sem `templateIds`. Idempotente; revelar de novo não falha.
 *
 * Só zera o que é DELA (o `where` tem `userId`): marcar a carta de outra pessoa é
 * impossível por construção, não por checagem.
 */
export async function markCardsRevealed(input: {
  tenantId: string;
  userId: string;
  templateIds?: readonly string[];
}): Promise<CardResult<{ revealed: number }>> {
  try {
    const ids = input.templateIds?.filter(isUuid);
    if (ids && ids.length === 0) return { ok: true as const, revealed: 0 };
    const result = await withTenant(input.tenantId, (tx) =>
      tx.userCard.updateMany({
        where: {
          tenantId: input.tenantId,
          userId: input.userId,
          toReveal: { gt: 0 },
          ...(ids ? { cardTemplateId: { in: ids } } : {}),
        },
        data: { toReveal: 0 },
      }),
    );
    return { ok: true as const, revealed: result.count };
  } catch (error) {
    logger.error(`[gamification] falha ao marcar cartas reveladas: ${errorMessage(error)}`);
    return { ok: false as const, code: 'INTERNAL', message: 'Não foi possível registrar a revelação.' };
  }
}

/**
 * UMA carta do álbum, pela slug — a página da carta (FASE 48).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE ISTO LÊ O ÁLBUM INTEIRO EM VEZ DE CONSULTAR A CARTA
 * ─────────────────────────────────────────────────────────────────────────────
 *  A tentação é uma consulta direta por `slug`. Ela traria uma segunda régua para
 *  decidir o que a pessoa vê: carta SECRETA que ela não conquistou (que some do
 *  álbum por decisão do produto) e carta EXCLUÍDA pela organização mas já
 *  conquistada (que continua no álbum, FASE 43). Duas réguas divergem — e a que
 *  divergiria aqui é justamente a que protege o segredo.
 *
 *  O custo é uma consulta a mais numa tela que mostra uma carta por vez; o preço
 *  de manter UMA régua é este.
 */
export async function getCardForAlbum(input: {
  tenantId: string;
  userId: string;
  slug: string;
}): Promise<CardResult<{ card: CardView }>> {
  const album = await getAlbum(input.tenantId, input.userId);
  if (!album.ok) return album;

  const card = album.cards.find((entry) => entry.slug === input.slug) ?? null;

  if (!card) {
    return { ok: false as const, code: 'NOT_FOUND' as const, message: 'Carta não encontrada no seu álbum.' };
  }

  return { ok: true as const, card };
}
