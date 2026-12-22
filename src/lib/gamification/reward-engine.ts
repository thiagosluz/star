/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  APLICAÇÃO — Motor de recompensas
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  UM EVENTO DO MUNDO REAL, UMA TRANSAÇÃO, TRÊS EFEITOS
 *  ─────────────────────────────────────────────────────────────────────────────
 *  `awardForEvent` recebe um fato ("a pessoa fez check-in", "o parecer foi
 *  entregue") e aplica, NA MESMA TRANSAÇÃO:
 *
 *      1. XP      — lançamento no livro-razão + recálculo do perfil
 *      2. CARTAS  — no máximo UMA carta, se houver gatilho correspondente
 *      3. MISSÕES — avanço do progresso das metas afetadas
 *
 *  Separar isso em três operações produziria estados impossíveis: participante
 *  com a carta e sem o XP, ou com a missão completa e sem o lançamento que a
 *  completou. Um fato do mundo tem UM efeito contábil.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A IDEMPOTÊNCIA É A GARANTIA PRINCIPAL
 *  ─────────────────────────────────────────────────────────────────────────────
 *  `XpTransaction.idempotencyKey` é UNIQUE. Todo chamador passa uma chave
 *  derivada do FATO (não do momento): `checkin:<tenant>:<registration>`,
 *  `review:<tenant>:<review>`. Reexecutar a ação — retry de rede, duplo clique,
 *  job repetido — não credita duas vezes.
 *
 *  A consulta prévia de duplicidade é só o caminho rápido. A garantia é o índice
 *  único: sob concorrência, quem perde a corrida recebe P2002, a transação
 *  inteira é desfeita (inclusive o incremento do perfil) e a resposta é
 *  "já creditado".
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A RECOMPENSA NUNCA DERRUBA O FLUXO PRINCIPAL
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Nada aqui lança: tudo devolve `Result`. Quem chama a partir de um fluxo
 *  acadêmico (submeter trabalho, enviar parecer) trata a falha como não-fatal.
 *  Gamificação é acessória; a submissão não é.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { isMissionUnlocked } from '@/domain/gamification/mission-sequence-rules';
import { loadCompletedPrerequisites } from './mission-sequence';
import {
  isUnderPerUserLimit,
  parseCardDropRules,
  passesDropChance,
} from '@/domain/gamification/card-distribution-rules';
import { randomUUID } from 'node:crypto';

import { withTenant, type TxClient } from '@/lib/db/tenant-client';
import { errorMessage, isUniqueViolation } from '@/lib/db/prisma-errors';
import { type CardRarity, type CardTrigger, type XpSourceKind, cardTriggerLabel } from '@/domain/gamification/types';
import { notifyCardGranted } from '@/lib/communication/notification-service';
import {
  XP_SOURCES,
  applyStreak,
  resolveXpProgress,
  seasonKey,
  streakBonusXp,
} from '@/domain/gamification/xp-rules';
import {
  cardTriggerForSource,
  pickCard,
  shouldBeFoil,
  type CardCandidate,
} from '@/domain/gamification/card-rules';
import {
  advanceProgress,
  isTaskWindowOpen,
  parseTaskTarget,
  taskPeriodKey,
  type ProgressState,
  type TaskTarget,
} from '@/domain/gamification/task-rules';
import { secureRandom } from '@/lib/gamification/random';
import { parseMissionOptions } from '@/domain/gamification/mission-options-rules';
import {
  COLLECTION_BONUS_TRIGGER,
  collectionProgress,
  collectionSourceRef,
} from '@/domain/gamification/card-collection-rules';
import { logger } from '@/lib/observability/logger';
import { concordarPt } from '@/domain/shared/text-rules';

/** Teto de segurança para um único lançamento (pega erro de unidade). */
export const MAX_XP_PER_EVENT = 100_000;

export type RewardErrorCode = 'INVALID_AMOUNT' | 'INTERNAL';

export class RewardError extends Error {
  constructor(
    readonly code: RewardErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'RewardError';
  }
}

export type RewardResult<T> =
  | ({ ok: true } & T)
  | { ok: false; code: RewardErrorCode; message: string };

// ───────────────────────────────────────────────────────────────────────────────
//  Entrada
// ───────────────────────────────────────────────────────────────────────────────
export interface RewardEventInput {
  tenantId: string;
  userId: string;
  source: XpSourceKind;

  /**
   * Chave derivada do FATO. Repetir a mesma chave nunca credita duas vezes.
   * Deve incluir o tenant: o índice único é global.
   */
  idempotencyKey: string;

  /** Valor explícito. Obrigatório em `BONUS` e `ADMIN_ADJUSTMENT`. */
  amount?: number;
  reason?: string;

  eventId?: string | null;
  activityId?: string | null;
  submissionId?: string | null;
  reviewId?: string | null;
  registrationId?: string | null;

  /** Contexto usado pelos filtros de missão. */
  activityType?: string | null;
  trackId?: string | null;
  minutes?: number | null;

  createdById?: string | null;
  occurredAt?: Date;

  /**
   * Profundidade do resgate automático (F179 · ADR-630). O resgate credita
   * `TASK_COMPLETED`, que pode concluir outra missão de resgate automático: a
   * cadeia é finita (o resgate é idempotente), mas o teto a deixa CURTA por
   * construção, em vez de por argumento.
   */
  autoClaimDepth?: number;

  /**
   * Fonte de aleatoriedade do sorteio de cartas. Injetável para que os testes
   * sejam determinísticos — em produção usa `secureRandom`.
   */
  random?: () => number;
}

// ───────────────────────────────────────────────────────────────────────────────
//  Saída
// ───────────────────────────────────────────────────────────────────────────────
export interface GrantedCard {
  templateId: string;
  slug: string;
  name: string;
  rarity: CardRarity;
  isFoil: boolean;
  /** `true` quando a carta é nova no álbum; `false` quando virou duplicata. */
  isNew: boolean;
  quantity: number;
  trigger: CardTrigger;
}

export interface MissionUpdate {
  taskDefinitionId: string;
  slug: string;
  name: string;
  progress: number;
  target: number;
  status: ProgressState['status'];
  completed: boolean;
  xpReward: number;
  /** A missão se resgata sozinha ao concluir (`metadata.autoClaim`, F179). */
  autoClaim: boolean;
}

export interface RewardOutcome {
  /** O fato já havia sido creditado: nada mudou. */
  duplicate: boolean;
  xpAwarded: number;
  totalXp: number;
  levelBefore: number;
  levelAfter: number;
  prestigeBefore: number;
  prestigeAfter: number;
  leveledUp: boolean;
  prestiged: boolean;
  currentStreak: number;
  longestStreak: number;
  cards: GrantedCard[];
  missions: MissionUpdate[];
}

function emptyOutcome(overrides: Partial<RewardOutcome> = {}): RewardOutcome {
  return {
    duplicate: true,
    xpAwarded: 0,
    totalXp: 0,
    levelBefore: 1,
    levelAfter: 1,
    prestigeBefore: 0,
    prestigeAfter: 0,
    leveledUp: false,
    prestiged: false,
    currentStreak: 0,
    longestStreak: 0,
    cards: [],
    missions: [],
    ...overrides,
  };
}

// ───────────────────────────────────────────────────────────────────────────────
//  Motor
// ───────────────────────────────────────────────────────────────────────────────
export async function awardForEvent(input: RewardEventInput): Promise<RewardResult<RewardOutcome>> {
  try {
    const result = await withTenant(input.tenantId, (tx) => applyRewardInTx(tx, input));

    await autoClaimCompletedMissions(input, result.missions);
    return result;
  } catch (error) {
    /**
     * Corrida de idempotência: outra transação lançou a MESMA chave primeiro.
     * Nada foi aplicado (a transação inteira foi desfeita), então o resultado
     * correto é "já creditado" — não erro.
     */
    if (isUniqueViolation(error)) {
      return { ok: true as const, ...emptyOutcome() };
    }

    if (error instanceof RewardError) {
      return { ok: false as const, code: error.code, message: error.message };
    }

    logger.error(`[gamification] falha ao creditar recompensa: ${errorMessage(error)}`);
    return {
      ok: false as const,
      code: 'INTERNAL' as const,
      message: 'Não foi possível registrar a recompensa.',
    };
  }
}

// ───────────────────────────────────────────────────────────────────────────────
//  O crédito, dentro de uma transação que já existe (FASE 180 · ADR-635)
// ───────────────────────────────────────────────────────────────────────────────
/**
 * O corpo de `awardForEvent`, sem abrir transação. Existe para quem precisa que o XP
 * e OUTRA escrita sejam um fato só — a troca de cartas repetidas: tirar as 3 cópias
 * e creditar o XP em transações separadas deixaria uma janela em que a falha do
 * crédito consome as cartas sem pagar nada.
 *
 * Quem chama assume o que `awardForEvent` faz em volta: tratar a violação de
 * unicidade da chave e NÃO há resgate automático depois do commit (a troca não
 * avança missão nenhuma — `CARD_TRADE` é fonte fora de missão).
 */
/** Fontes que creditam XP sem contar como dia de atividade na ofensiva. */
const NON_ACTIVITY_SOURCES: ReadonlySet<XpSourceKind> = new Set<XpSourceKind>(['CARD_TRADE']);

export async function applyRewardInTx(
  tx: TxClient,
  input: RewardEventInput,
): Promise<{ ok: true } & RewardOutcome> {
  const amount = resolveAmount(input);
  const now = input.occurredAt ?? new Date();
  const random = input.random ?? secureRandom;

    // ── Caminho rápido de idempotência ──────────────────────────────────────
    const existing = await tx.xpTransaction.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
      select: { id: true },
    });

    if (existing) {
      const profile = await tx.userXpProfile.findUnique({
        where: { tenantId_userId: { tenantId: input.tenantId, userId: input.userId } },
        select: {
          totalXp: true,
          level: true,
          prestigeLevel: true,
          currentStreak: true,
          longestStreak: true,
        },
      });

      return {
        ok: true as const,
        ...emptyOutcome({
          totalXp: profile?.totalXp ?? 0,
          levelBefore: profile?.level ?? 1,
          levelAfter: profile?.level ?? 1,
          prestigeBefore: profile?.prestigeLevel ?? 0,
          prestigeAfter: profile?.prestigeLevel ?? 0,
          currentStreak: profile?.currentStreak ?? 0,
          longestStreak: profile?.longestStreak ?? 0,
        }),
      };
    }

    const timezone = await loadTenantTimezone(tx, input.tenantId);

    const profile = await tx.userXpProfile.findUnique({
      where: { tenantId_userId: { tenantId: input.tenantId, userId: input.userId } },
      select: {
        id: true,
        totalXp: true,
        seasonXp: true,
        seasonKey: true,
        currentStreak: true,
        longestStreak: true,
        lastActivityAt: true,
      },
    });

    // ── Ofensiva e bônus ────────────────────────────────────────────────────
    /**
     * Trocar repetidas não é participar do evento: se contasse, trocar uma vez por
     * dia manteria a ofensiva viva sem a pessoa aparecer (F180 · ADR-635).
     */
    const countsAsActivity = !NON_ACTIVITY_SOURCES.has(input.source);
    const streak = countsAsActivity
      ? applyStreak({
          currentStreak: profile?.currentStreak ?? 0,
          longestStreak: profile?.longestStreak ?? 0,
          lastActivityAt: profile?.lastActivityAt ?? null,
          now,
          timeZone: timezone,
        })
      : {
          currentStreak: profile?.currentStreak ?? 0,
          longestStreak: profile?.longestStreak ?? 0,
          isNewDay: false,
        };

    // O bônus só entra em dia NOVO: várias ações no mesmo dia não multiplicam XP.
    const bonus = streak.isNewDay ? streakBonusXp(streak.currentStreak) : 0;
    const credited = amount + bonus;

    const totalBefore = profile?.totalXp ?? 0;
    const progressBefore = resolveXpProgress(totalBefore);
    const totalAfter = totalBefore + credited;
    const progressAfter = resolveXpProgress(totalAfter);

    // ── 1. Livro-razão (append-only) ────────────────────────────────────────
    await tx.xpTransaction.create({
      data: {
        id: randomUUID(),
        tenantId: input.tenantId,
        userId: input.userId,
        eventId: input.eventId ?? null,
        amount: credited,
        source: input.source,
        reason: buildReason(input, amount, bonus, streak.currentStreak),
        activityId: input.activityId ?? null,
        submissionId: input.submissionId ?? null,
        reviewId: input.reviewId ?? null,
        registrationId: input.registrationId ?? null,
        balanceAfter: totalAfter,
        idempotencyKey: input.idempotencyKey,
        createdById: input.createdById ?? null,
        createdAt: now,
      },
    });

    // ── 2. Perfil: incremento atômico + campos derivados ────────────────────
    const season = seasonKey(now, timezone);
    const seasonRolled = profile?.seasonKey !== season;

    const derived = {
      seasonKey: season,
      currentStreak: streak.currentStreak,
      longestStreak: streak.longestStreak,
      lastActivityAt: countsAsActivity ? now : (profile?.lastActivityAt ?? null),
      level: progressAfter.level,
      prestigeLevel: progressAfter.prestigeLevel,
    };

    /**
     * `increment` é resolvido pelo BANCO: dois créditos simultâneos não se
     * perdem (um read-modify-write perderia um deles). Nível e prestígio são
     * gravados a partir do total JÁ SOMADO e reconferidos logo abaixo.
     */
    const savedProfile = profile
      ? await tx.userXpProfile.update({
          where: { id: profile.id },
          data: {
            totalXp: { increment: credited },
            // Virada de temporada zera o acumulado do trimestre.
            seasonXp: seasonRolled ? credited : { increment: credited },
            ...derived,
          },
          select: { id: true, totalXp: true, level: true, prestigeLevel: true },
        })
      : await tx.userXpProfile.create({
          data: {
            id: randomUUID(),
            tenantId: input.tenantId,
            userId: input.userId,
            totalXp: credited,
            seasonXp: credited,
            ...derived,
          },
          select: { id: true, totalXp: true, level: true, prestigeLevel: true },
        });

    /**
     * Segundo ajuste: se OUTRA transação creditou entre a leitura e a escrita,
     * o incremento somou os dois e o nível persistido precisa refletir o total
     * real. Aqui o perfil converge para a função pura do saldo.
     */
    const finalProgress = resolveXpProgress(savedProfile.totalXp);
    if (
      finalProgress.level !== savedProfile.level ||
      finalProgress.prestigeLevel !== savedProfile.prestigeLevel
    ) {
      await tx.userXpProfile.update({
        where: { id: savedProfile.id },
        data: { level: finalProgress.level, prestigeLevel: finalProgress.prestigeLevel },
      });
    }

    // ── 3. Cartas ───────────────────────────────────────────────────────────
    const cardContext: CardGrantContext = {
      input,
      random,
      now,
      eventId: input.eventId ?? null,
      totalBefore,
      totalAfter,
      levelAfter: finalProgress.level,
      prestigeAfter: finalProgress.prestigeLevel,
      streakBefore: profile?.currentStreak ?? 0,
      streakAfter: streak.currentStreak,
      leveledUp: finalProgress.level > progressBefore.level,
      prestiged: finalProgress.prestigeLevel > progressBefore.prestigeLevel,
      bonuses: [],
    };
    const cards = [...(await grantCardsForEvent(tx, cardContext)), ...(cardContext.bonuses ?? [])];

    // ── 4. Missões ──────────────────────────────────────────────────────────
    const missions = await advanceMissions(tx, {
      tenantId: input.tenantId,
      userId: input.userId,
      source: input.source,
      eventId: input.eventId ?? null,
      activityType: input.activityType ?? null,
      trackId: input.trackId ?? null,
      minutes: input.minutes ?? null,
      now,
      timezone,
    });

    return {
      ok: true as const,
      duplicate: false,
      xpAwarded: credited,
      totalXp: savedProfile.totalXp,
      levelBefore: progressBefore.level,
      levelAfter: finalProgress.level,
      prestigeBefore: progressBefore.prestigeLevel,
      prestigeAfter: finalProgress.prestigeLevel,
      leveledUp: finalProgress.level > progressBefore.level,
      prestiged: finalProgress.prestigeLevel > progressBefore.prestigeLevel,
      currentStreak: streak.currentStreak,
      longestStreak: streak.longestStreak,
      cards,
      missions,
    };
}

// ───────────────────────────────────────────────────────────────────────────────
//  Resgate automático (FASE 179 · ADR-630)
// ───────────────────────────────────────────────────────────────────────────────
const AUTO_CLAIM_MAX_DEPTH = 3;

/**
 * Resgata, DEPOIS do commit, as missões de resgate automático que este fato
 * concluiu. Depois, e não dentro: `claimMission` abre as próprias transações (e
 * credita por este mesmo motor) — dentro da transação do fato, ela não enxergaria
 * o progresso que ainda não foi gravado.
 *
 * Usa o MESMO `claimMission` do botão, então XP, carta e marcação seguem o mesmo
 * caminho e a mesma idempotência. Falha aqui não desfaz o fato (invariante 8): a
 * missão fica concluída, e o botão de resgatar continua lá.
 */
async function autoClaimCompletedMissions(input: RewardEventInput, missions: MissionUpdate[]): Promise<void> {
  const depth = input.autoClaimDepth ?? 0;
  const pending = missions.filter((mission) => mission.completed && mission.autoClaim);
  if (pending.length === 0 || depth >= AUTO_CLAIM_MAX_DEPTH) return;

  try {
    /** Import dinâmico: `task-service` importa este módulo (ciclo). */
    const { claimMission } = await import('@/lib/gamification/task-service');
    for (const mission of pending) {
      const claimed = await claimMission({
        tenantId: input.tenantId,
        userId: input.userId,
        taskDefinitionId: mission.taskDefinitionId,
        now: input.occurredAt,
        autoClaimDepth: depth + 1,
      });
      if (!claimed.ok) {
        logger.warn(`[gamification] resgate automático não concluído (${claimed.code}): ${claimed.message}`);
      }
    }
  } catch (error) {
    logger.error(`[gamification] falha no resgate automático: ${errorMessage(error)}`);
  }
}

// ───────────────────────────────────────────────────────────────────────────────
//  Valor
// ───────────────────────────────────────────────────────────────────────────────
function resolveAmount(input: RewardEventInput): number {
  const explicit = input.amount;

  if (input.source === 'BONUS' || input.source === 'ADMIN_ADJUSTMENT' || input.source === 'CARD_TRADE') {
    if (explicit === undefined) {
      throw new RewardError('INVALID_AMOUNT', `A origem ${input.source} exige \`amount\` explícito.`);
    }
    if (explicit === 0) {
      // Ajuste de zero é engano de quem chamou, não fato do mundo.
      throw new RewardError('INVALID_AMOUNT', 'Ajuste de XP não pode ser zero.');
    }
  }

  const amount = explicit ?? XP_SOURCES[input.source] ?? 0;

  if (!Number.isInteger(amount)) {
    throw new RewardError('INVALID_AMOUNT', 'O XP deve ser um número inteiro.');
  }

  if (Math.abs(amount) > MAX_XP_PER_EVENT) {
    // Erro de unidade (segundos em vez de minutos) não pode passar silencioso.
    throw new RewardError(
      'INVALID_AMOUNT',
      `Valor de XP fora do limite de ${MAX_XP_PER_EVENT} por evento.`,
    );
  }

  return amount;
}

function buildReason(
  input: RewardEventInput,
  amount: number,
  bonus: number,
  streak: number,
): string {
  const parts: string[] = [input.reason?.trim() || `Crédito por ${input.source}`];

  if (amount !== 0) parts.push(`${amount} XP`);
  if (bonus > 0) parts.push(concordarPt(`+${bonus} XP de ofensiva (${streak} dia(s))`));

  return parts.join(' · ').slice(0, 300);
}

async function loadTenantTimezone(tx: TxClient, tenantId: string): Promise<string> {
  const tenant = await tx.tenant.findUnique({
    where: { id: tenantId },
    select: { timezone: true },
  });

  return tenant?.timezone ?? 'UTC';
}

// ───────────────────────────────────────────────────────────────────────────────
//  Cartas
// ───────────────────────────────────────────────────────────────────────────────
interface CardGrantContext {
  input: RewardEventInput;
  random: () => number;
  now: Date;
  eventId: string | null;
  totalBefore: number;
  totalAfter: number;
  levelAfter: number;
  prestigeAfter: number;
  streakBefore: number;
  streakAfter: number;
  leveledUp: boolean;
  prestiged: boolean;
  /**
   * Cartas-bônus de coleção concedidas nesta transação (FASE 180 · ADR-634). Ficam
   * fora do retorno de `mintCard` — a carta do fato é uma, o bônus é consequência — e
   * quem chamou as junta às cartas do resultado.
   */
  bonuses?: GrantedCard[];
}

/**
 * Distribui NO MÁXIMO UMA carta por evento.
 *
 * Mais de uma carta por fato transformaria conquista em avalanche e diluiria o
 * valor da rara. A ordem privilegia o gatilho ESPECÍFICO do fato; os gatilhos de
 * marco (nível, ofensiva, limiar de XP) só entram se o específico não produziu
 * nada.
 */
async function grantCardsForEvent(
  tx: TxClient,
  context: CardGrantContext,
): Promise<GrantedCard[]> {
  for (const trigger of collectTriggersForEvent(context)) {
    const granted = await tryGrantCard(tx, context, trigger);
    if (granted) return [granted];
  }

  return [];
}

function collectTriggersForEvent(context: CardGrantContext): CardTrigger[] {
  const triggers: CardTrigger[] = [];

  const specific = cardTriggerForSource(context.input.source);
  if (specific) triggers.push(specific);

  if (context.leveledUp || context.prestiged) triggers.push('LEVEL_UP');
  if (context.streakAfter > context.streakBefore) triggers.push('STREAK');

  // Limiar é o último recurso: é o gatilho menos específico dos três.
  triggers.push('XP_THRESHOLD');

  return [...new Set(triggers)];
}

async function tryGrantCard(
  tx: TxClient,
  context: CardGrantContext,
  trigger: CardTrigger,
): Promise<GrantedCard | null> {
  const candidates = await loadCandidates(tx, {
    tenantId: context.input.tenantId,
    trigger,
    eventId: context.eventId,
  });

  const eligible = candidates.filter((template) =>
    matchesTriggerCondition(template.triggerCondition, trigger, context),
  );

  if (eligible.length === 0) return null;

  const underLimit = await withinPerUserLimit(tx, context, eligible);
  if (underLimit.length === 0) return null;

  return mintFromPool(tx, context, underLimit, trigger, null, { applyChance: true });
}

/**
 * Concede cartas de um gatilho SEM creditar XP.
 *
 * Usado por caminhos que não são um fato de XP: brinde manual do organizador,
 * recompensa de missão já resgatada e "presença em todo o evento". Ficaria
 * estranho criar um lançamento de XP de valor zero só para reusar o motor — e o
 * livro-razão ficaria poluído com linhas que não movimentam saldo.
 *
 * `templateId` força uma carta específica (brinde escolhido a dedo); sem ele, o
 * sorteio normal acontece entre as candidatas do gatilho.
 */
export async function grantCardForTrigger(input: {
  tenantId: string;
  userId: string;
  trigger: CardTrigger;
  templateId?: string;
  eventId?: string | null;
  sourceRef?: string | null;
  actorId?: string | null;
  now?: Date;
  random?: () => number;
}): Promise<RewardResult<{ cards: GrantedCard[] }>> {
  try {
    const now = input.now ?? new Date();
    const random = input.random ?? secureRandom;

    const granted = await withTenant(input.tenantId, async (tx) => {
      const profile = await tx.userXpProfile.findUnique({
        where: { tenantId_userId: { tenantId: input.tenantId, userId: input.userId } },
        select: { totalXp: true },
      });

      const context: CardGrantContext = {
        input: {
          tenantId: input.tenantId,
          userId: input.userId,
          source: 'BONUS',
          idempotencyKey: `card-only:${input.tenantId}:${input.userId}:${randomUUID()}`,
          eventId: input.eventId ?? null,
          createdById: input.actorId ?? null,
        },
        random,
        now,
        eventId: input.eventId ?? null,
        totalBefore: profile?.totalXp ?? 0,
        totalAfter: profile?.totalXp ?? 0,
        levelAfter: resolveXpProgress(profile?.totalXp ?? 0).level,
        prestigeAfter: resolveXpProgress(profile?.totalXp ?? 0).prestigeLevel,
        streakBefore: 0,
        streakAfter: 0,
        leveledUp: false,
        prestiged: false,
        bonuses: [],
      };

      const candidates = await loadCandidates(tx, {
        tenantId: input.tenantId,
        trigger: input.trigger,
        eventId: input.eventId ?? null,
        templateId: input.templateId,
      });

      const underLimit = await withinPerUserLimit(tx, context, candidates);
      if (underLimit.length === 0) {
        return { ok: true as const, cards: [] };
      }

      /**
       * A chance de cair vale para o SORTEIO; a carta escolhida a dedo (brinde do
       * organizador, prêmio de missão) é entregue — a escolha já foi feita.
       */
      const minted = await mintFromPool(tx, context, underLimit, input.trigger, input.sourceRef ?? null, {
        applyChance: !input.templateId,
      });
      return { ok: true as const, cards: [...(minted ? [minted] : []), ...(context.bonuses ?? [])] };
    });

    /**
     * Celebração por e-mail (D5), DEPOIS do commit e sem poder falhar — a carta já é
     * da pessoa. O aviso é por gatilho + evento, então reavaliar a mesma conquista não
     * manda uma segunda mensagem (a concessão já é idempotente; o aviso também é).
     *
     * `isNew` filtra a DUPLICATA: sortear de novo a carta que já está no álbum aumenta
     * a quantidade e não é conquista — anunciar "você conquistou" seria mentira.
     */
    /** A carta-bônus de coleção também é conquista nova e também é avisada (F180). */
    for (const card of granted.ok ? granted.cards.filter((entry) => entry.isNew) : []) {
      await notifyCardGranted({
        tenantId: input.tenantId,
        userId: input.userId,
        cardName: card.name,
        rarity: card.rarity,
        triggerLabel: cardTriggerLabel(card.trigger),
        eventId: input.eventId ?? null,
        actorId: input.actorId ?? null,
      });
    }

    return granted;
  } catch (error) {
    logger.error(`[gamification] falha ao conceder carta: ${errorMessage(error)}`);
    return {
      ok: false as const,
      code: 'INTERNAL' as const,
      message: 'Não foi possível conceder a carta.',
    };
  }
}

interface LoadCandidatesInput {
  tenantId: string;
  trigger: CardTrigger;
  eventId: string | null;
  templateId?: string;
}

async function loadCandidates(tx: TxClient, input: LoadCandidatesInput) {
  return tx.cardTemplate.findMany({
    where: {
      tenantId: input.tenantId,
      trigger: input.trigger,
      isActive: true,
      deletedAt: null,
      ...(input.templateId ? { id: input.templateId } : {}),
      /**
       * Carta de OUTRO evento não pode cair aqui; carta sem evento
       * (`eventId = null`) é do tenant inteiro e vale em qualquer evento.
       */
      ...(input.eventId ? { OR: [{ eventId: input.eventId }, { eventId: null }] } : {}),
    },
    select: {
      id: true,
      slug: true,
      name: true,
      rarity: true,
      levelRequired: true,
      dropWeight: true,
      maxSupply: true,
      mintedCount: true,
      availableUntil: true,
      isActive: true,
      triggerCondition: true,
      eventId: true,
    },
  });
}

/** A candidata como sai de `loadCandidates`: a regra de distribuição vem junto. */
type PoolCandidate = CardCandidate & { triggerCondition: unknown; eventId?: string | null };

/**
 * Tira do sorteio as cartas que a pessoa já tem no limite — só para não gastar as
 * três tentativas de `mintFromPool` com elas. A garantia é a conferência em
 * `mintCard`, depois da trava.
 */
async function withinPerUserLimit<T extends PoolCandidate>(
  tx: TxClient,
  context: CardGrantContext,
  candidates: readonly T[],
): Promise<T[]> {
  const limited = candidates.filter((candidate) => parseCardDropRules(candidate.triggerCondition).perUserLimit !== null);
  if (limited.length === 0) return [...candidates];

  const held = await tx.userCard.groupBy({
    by: ['cardTemplateId'],
    where: {
      tenantId: context.input.tenantId,
      userId: context.input.userId,
      cardTemplateId: { in: limited.map((candidate) => candidate.id) },
    },
    _sum: { quantity: true },
  });
  const copies = new Map(held.map((row) => [row.cardTemplateId, row._sum.quantity ?? 0]));

  return candidates.filter((candidate) =>
    isUnderPerUserLimit(parseCardDropRules(candidate.triggerCondition), copies.get(candidate.id) ?? 0),
  );
}

/**
 * Sorteia e registra UMA carta do conjunto informado.
 *
 * Até três tentativas: a carta sorteada pode esgotar a tiragem entre a leitura e
 * a reserva (outra pessoa pegou a última unidade). Nesse caso tentamos outra
 * carta em vez de perder a recompensa inteira.
 */
async function mintFromPool(
  tx: TxClient,
  context: CardGrantContext,
  candidates: readonly PoolCandidate[],
  trigger: CardTrigger,
  sourceRefOverride: string | null = null,
  options: { applyChance: boolean } = { applyChance: false },
): Promise<GrantedCard | null> {
  const pool = [...candidates];

  for (let attempt = 0; attempt < 3 && pool.length > 0; attempt += 1) {
    const picked = pickCard(pool, {
      random: context.random,
      userLevel: context.levelAfter,
      now: context.now,
    });
    if (!picked) return null;

    /**
     * A chance é da carta SORTEADA (FASE 178 · ADR-627): a raridade escolhe qual
     * carta, a chance diz se ela cai desta vez. Errar a chance não passa a vez para
     * outra carta do mesmo gatilho — seria a chance de 25% virar 100% com duas cartas.
     *
     * A sorte só é tirada quando a carta TEM chance menor que 100%: tirar um número a
     * mais deslocaria a sequência do sorteio da variante foil de toda carta antiga —
     * a carta gravada antes da fase tem de cair exatamente como caía.
     */
    const dropRules = parseCardDropRules(picked.triggerCondition);
    if (options.applyChance && dropRules.chancePercent < 100 && !passesDropChance(dropRules, context.random())) {
      return null;
    }

    const isFoil = shouldBeFoil(picked.rarity, context.random());
    const minted = await mintCard(tx, context, picked, isFoil, trigger, sourceRefOverride);

    if (minted) return minted;

    // Tiragem esgotada na corrida: sai do páreo e tenta outra.
    const index = pool.findIndex((entry) => entry.id === picked.id);
    if (index >= 0) pool.splice(index, 1);
  }

  return null;
}

/**
 * Condições extras do gatilho, lidas de `CardTemplate.triggerCondition`.
 *
 * Os gatilhos de LIMIAR só disparam quando o limite é CRUZADO por este evento
 * (`antes < limite ≤ depois`). Sem isso, toda ação posterior ao limite tentaria
 * sortear a carta de novo — e o participante farmaria cópias infinitas da mesma
 * carta apenas continuando a usar a plataforma.
 */
function matchesTriggerCondition(
  raw: unknown,
  trigger: CardTrigger,
  context: CardGrantContext,
): boolean {
  const condition = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;

  if (trigger === 'LEVEL_UP') {
    const level = toNumber(condition.level);
    if (!context.leveledUp && !context.prestiged) return false;
    if (level === null) return true;
    return context.levelAfter >= level;
  }

  if (trigger === 'XP_THRESHOLD') {
    const threshold = toNumber(condition.threshold);
    // Sem limiar, o gatilho não tem significado: não vale liberar uma carta rara
    // a cada ação.
    if (threshold === null) return false;
    return context.totalBefore < threshold && context.totalAfter >= threshold;
  }

  if (trigger === 'STREAK') {
    const streak = toNumber(condition.streak);
    if (streak === null) return false;
    return context.streakBefore < streak && context.streakAfter >= streak;
  }

  return true;
}

function toNumber(value: unknown): number | null {
  const numeric = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

/**
 * Reserva a tiragem e registra a carta.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE SQL CRU EM VEZ DE `upsert`
 * ─────────────────────────────────────────────────────────────────────────────
 *  A operação é "reservar escassez + registrar carta" e precisa ser à prova de
 *  corrida SEM NUNCA abortar a transação:
 *
 *   • `UPDATE ... WHERE (maxSupply = 0 OR mintedCount < maxSupply)` decide a
 *     escassez NO BANCO. Devolver 0 linhas É a resposta "tiragem esgotada".
 *
 *   • `INSERT ... ON CONFLICT (chave única) DO UPDATE SET quantity = quantity + 1`
 *     transforma duplicata em pilha de cópias de forma atômica. O `upsert` do
 *     Prisma pode cair em find-then-create; nesse caso uma corrida levantaria
 *     P2002 e derrubaria a transação INTEIRA — junto com o crédito de XP.
 */
async function mintCard(
  tx: TxClient,
  context: CardGrantContext,
  candidate: PoolCandidate,
  isFoil: boolean,
  trigger: CardTrigger,
  sourceRefOverride: string | null = null,
): Promise<GrantedCard | null> {
  const reserved = await tx.$executeRaw`
    UPDATE "card_templates"
       SET "mintedCount" = "mintedCount" + 1
     WHERE "id" = ${candidate.id}::uuid
       AND "isActive" = true
       AND ("maxSupply" = 0 OR "mintedCount" < "maxSupply")
  `;

  if (reserved === 0) return null;

  /**
   * ─────────────────────────────────────────────────────────────────────────────
   *  O LIMITE POR PESSOA É DECIDIDO DEPOIS DA TRAVA (FASE 178 · ADR-627)
   * ─────────────────────────────────────────────────────────────────────────────
   *  O `UPDATE` acima travou a linha da carta até o fim da transação. Duas leituras
   *  simultâneas do mesmo crachá esperam uma pela outra AQUI, e a segunda, já com a
   *  trava, conta as cópias que a primeira gravou (cada comando do READ COMMITTED vê
   *  o que já foi confirmado). Contar ANTES da reserva — como faz `withinPerUserLimit`,
   *  que só poupa tentativas — deixaria as duas passarem com "0 cópias".
   *
   *  Estourado o limite, a reserva é devolvida: a tiragem conta cartas entregues.
   */
  const limit = parseCardDropRules(candidate.triggerCondition).perUserLimit;
  if (limit !== null) {
    const held = await tx.$queryRaw<{ copies: number }[]>`
      SELECT COALESCE(SUM("quantity"), 0)::int AS "copies"
        FROM "user_cards"
       WHERE "tenantId" = ${context.input.tenantId}::uuid
         AND "userId" = ${context.input.userId}::uuid
         AND "cardTemplateId" = ${candidate.id}::uuid
    `;
    if (!isUnderPerUserLimit({ chancePercent: 100, perUserLimit: limit }, Number(held[0]?.copies ?? 0))) {
      await tx.$executeRaw`
        UPDATE "card_templates" SET "mintedCount" = "mintedCount" - 1 WHERE "id" = ${candidate.id}::uuid
      `;
      return null;
    }
  }

  const rows = await tx.$queryRaw<{ quantity: number; isNew: boolean }[]>`
    INSERT INTO "user_cards" (
      "id", "tenantId", "userId", "cardTemplateId", "eventId",
      "level", "quantity", "isPinned", "isFoil", "toReveal",
      "source", "sourceRef", "grantedById", "grantedAt", "createdAt", "updatedAt"
    )
    VALUES (
      ${randomUUID()}::uuid,
      ${context.input.tenantId}::uuid,
      ${context.input.userId}::uuid,
      ${candidate.id}::uuid,
      ${context.eventId}::uuid,
      1, 1, false, ${isFoil}, 1,
      ${trigger}::"CardTrigger",
      ${sourceRefOverride ?? buildSourceRef(context.input)},
      ${context.input.createdById ?? null}::uuid,
      ${context.now}, ${context.now}, ${context.now}
    )
    ON CONFLICT ("tenantId", "userId", "cardTemplateId", "isFoil")
    DO UPDATE SET
      "quantity" = "user_cards"."quantity" + 1,
      -- A repetida também é revelada: ganhar de novo é um momento (Cartas · Fase 3).
      "toReveal" = "user_cards"."toReveal" + 1,
      "updatedAt" = ${context.now}
    RETURNING "quantity", ("quantity" = 1) AS "isNew"
  `;

  const row = rows[0];
  if (!row) return null;

  // Contador denormalizado: nº de cartas DISTINTAS no álbum.
  if (row.isNew) {
    await tx.userXpProfile.updateMany({
      where: { tenantId: context.input.tenantId, userId: context.input.userId },
      data: { cardsCollected: { increment: 1 } },
    });
  }

  /**
   * Toda carta de um evento — nova OU repetida — confere a coleção dele (F180 ·
   * ADR-634). Só a nova a FECHA; a repetida entrega o bônus a quem completou o
   * conjunto ANTES de a carta-bônus existir, que de outro modo não o receberia nunca.
   */
  if (candidate.eventId && trigger !== COLLECTION_BONUS_TRIGGER) {
    await grantCollectionBonus(tx, context, candidate.eventId);
  }

  return {
    templateId: candidate.id,
    slug: candidate.slug,
    name: candidate.name,
    rarity: candidate.rarity,
    isFoil,
    isNew: row.isNew,
    quantity: Number(row.quantity),
    trigger,
  };
}

// ───────────────────────────────────────────────────────────────────────────────
//  Coleção do evento (FASE 180 · ADR-634)
// ───────────────────────────────────────────────────────────────────────────────
/**
 * Concede a carta-bônus quando a carta recém-registrada fecha a coleção do evento.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE UMA TRAVA POR PESSOA × EVENTO
 * ─────────────────────────────────────────────────────────────────────────────
 *  Faltando duas cartas, a pessoa pode ganhar as duas AO MESMO TEMPO (o crachá lido
 *  na portaria enquanto o resgate de uma missão entrega a outra). Cada transação
 *  enxerga só a sua carta — a da outra ainda não foi confirmada — e as duas concluem
 *  "falta uma": o bônus não cairia nunca. A trava de transação (`pg_advisory_xact_lock`,
 *  liberada no commit — compatível com o PgBouncer em modo transação, ao contrário da
 *  trava de sessão que a ADR-183 recusou) faz a segunda esperar a primeira confirmar;
 *  a contagem dela, feita DEPOIS da trava, vê as duas cartas.
 *
 *  O bônus é uma por pessoa sempre, qualquer que seja a regra gravada na carta: a
 *  conferência de `mintCard`, depois da trava da carta, recebe `perUser: 1`.
 */
async function grantCollectionBonus(tx: TxClient, context: CardGrantContext, eventId: string): Promise<void> {
  const { tenantId, userId } = context.input;

  const bonuses = await tx.cardTemplate.findMany({
    where: { tenantId, eventId, trigger: COLLECTION_BONUS_TRIGGER, isActive: true, deletedAt: null },
    select: {
      id: true,
      slug: true,
      name: true,
      rarity: true,
      levelRequired: true,
      dropWeight: true,
      maxSupply: true,
      mintedCount: true,
      availableUntil: true,
      isActive: true,
      triggerCondition: true,
    },
  });
  if (bonuses.length === 0) return;

  await tx.$executeRaw`
    SELECT pg_advisory_xact_lock(hashtextextended(${`colecao:${tenantId}:${userId}:${eventId}`}::text, 0))
  `;

  const members = await tx.cardTemplate.findMany({
    where: { tenantId, eventId, isActive: true, deletedAt: null, trigger: { not: COLLECTION_BONUS_TRIGGER } },
    select: { id: true, name: true, isSecret: true },
  });
  const owned = await tx.userCard.findMany({
    where: { tenantId, userId, cardTemplateId: { in: [...members.map((m) => m.id), ...bonuses.map((b) => b.id)] }, quantity: { gt: 0 } },
    select: { cardTemplateId: true },
  });
  const ownedIds = new Set(owned.map((card) => card.cardTemplateId));

  if (!collectionProgress(members, ownedIds).complete) return;

  for (const bonus of bonuses) {
    if (ownedIds.has(bonus.id)) continue;
    const onePerPerson = {
      ...bonus,
      triggerCondition: { ...((bonus.triggerCondition as Record<string, unknown> | null) ?? {}), perUser: 1 },
    };
    const minted = await mintCard(tx, context, onePerPerson, false, COLLECTION_BONUS_TRIGGER, collectionSourceRef(eventId));
    if (minted) (context.bonuses ??= []).push(minted);
  }
}

function buildSourceRef(input: RewardEventInput): string | null {
  const ref =
    input.activityId ?? input.submissionId ?? input.reviewId ?? input.registrationId ?? null;

  return ref ? ref.slice(0, 120) : null;
}

// ───────────────────────────────────────────────────────────────────────────────
//  Missões
// ───────────────────────────────────────────────────────────────────────────────
interface MissionContext {
  tenantId: string;
  userId: string;
  source: XpSourceKind;
  eventId: string | null;
  activityType: string | null;
  trackId: string | null;
  minutes: number | null;
  now: Date;
  timezone: string;
}

/**
 * Avança as missões afetadas pelo fato.
 *
 * O progresso usa a chave `(tenantId, userId, taskDefinitionId, periodKey)`.
 * Como a chave de período NUNCA é nula (missões de uso único usam o sentinela
 * `once`), o índice único funciona de verdade — ver o cabeçalho de
 * `task-rules.ts`.
 */
async function advanceMissions(tx: TxClient, context: MissionContext): Promise<MissionUpdate[]> {
  const definitions = await tx.taskDefinition.findMany({
    where: {
      tenantId: context.tenantId,
      trigger: context.source,
      isActive: true,
      deletedAt: null,
      ...(context.eventId ? { OR: [{ eventId: context.eventId }, { eventId: null }] } : {}),
    },
    select: {
      id: true,
      slug: true,
      name: true,
      kind: true,
      repeatEveryHours: true,
      startsAt: true,
      endsAt: true,
      target: true,
      xpReward: true,
      metadata: true,
      prerequisite: { select: { id: true, name: true, isActive: true, deletedAt: true } },
    },
  });

  /**
   * Lido ANTES do laço (F180 · ADR-636): o fato que conclui a anterior não conta
   * para a próxima — ela começa do zero, no fato seguinte.
   */
  const completedPrerequisites = await loadCompletedPrerequisites(tx, {
    tenantId: context.tenantId,
    userId: context.userId,
    prerequisiteIds: definitions.flatMap((definition) => (definition.prerequisite ? [definition.prerequisite.id] : [])),
  });

  const updates: MissionUpdate[] = [];

  for (const definition of definitions) {
    if (!isMissionUnlocked(definition.prerequisite, completedPrerequisites)) continue;

    const schedule = {
      kind: definition.kind,
      repeatEveryHours: definition.repeatEveryHours,
      startsAt: definition.startsAt,
      endsAt: definition.endsAt,
    };

    if (!isTaskWindowOpen(schedule, context.now)) continue;

    const { target } = parseTaskTarget(definition.target);
    if (!matchesTargetFilters(target, context)) continue;

    const periodKey = taskPeriodKey(schedule, context.now, context.timezone);

    const existing = await tx.userTaskProgress.findUnique({
      where: {
        tenantId_userId_taskDefinitionId_periodKey: {
          tenantId: context.tenantId,
          userId: context.userId,
          taskDefinitionId: definition.id,
          periodKey,
        },
      },
      select: { id: true, progress: true, target: true, status: true },
    });

    const before: ProgressState = existing
      ? { progress: existing.progress, target: existing.target, status: existing.status }
      : { progress: 0, target: target.count, status: 'NOT_STARTED' };

    const after = advanceProgress(before, 1);
    if (after.progress === before.progress && after.status === before.status) {
      continue; // nada mudou (já concluída, resgatada ou expirada)
    }

    if (existing) {
      await tx.userTaskProgress.update({
        where: { id: existing.id },
        data: {
          progress: after.progress,
          status: after.status,
          ...(after.status === 'COMPLETED' && before.status !== 'COMPLETED'
            ? { completedAt: context.now }
            : {}),
        },
      });
    } else {
      await tx.userTaskProgress.create({
        data: {
          id: randomUUID(),
          tenantId: context.tenantId,
          userId: context.userId,
          taskDefinitionId: definition.id,
          status: after.status,
          progress: after.progress,
          target: after.target,
          periodKey,
          startedAt: context.now,
          ...(after.status === 'COMPLETED' ? { completedAt: context.now } : {}),
        },
      });
    }

    updates.push({
      taskDefinitionId: definition.id,
      slug: definition.slug,
      name: definition.name,
      progress: after.progress,
      target: after.target,
      status: after.status,
      completed: after.status === 'COMPLETED',
      xpReward: definition.xpReward,
      autoClaim: parseMissionOptions(definition.metadata).autoClaim,
    });
  }

  return updates;
}

/** Os filtros do alvo batem com o fato ocorrido? */
function matchesTargetFilters(target: TaskTarget, context: MissionContext): boolean {
  if (target.activityType && target.activityType !== context.activityType) return false;
  if (target.trackId && target.trackId !== context.trackId) return false;
  if (target.minutes && (context.minutes ?? 0) < target.minutes) return false;
  return true;
}

// ───────────────────────────────────────────────────────────────────────────────
//  Chaves de idempotência
// ───────────────────────────────────────────────────────────────────────────────
/**
 * Chaves padronizadas, derivadas do FATO.
 *
 * Todas começam pelo id do tenant porque `idempotencyKey` é único GLOBALMENTE:
 * sem o tenant, o check-in da mesma pessoa em duas instituições colidiria e a
 * segunda receberia "já creditado" por engano.
 */
export const rewardKeys = {
  checkin: (tenantId: string, registrationId: string) => `checkin:${tenantId}:${registrationId}`,
  attendance: (tenantId: string, registrationId: string) =>
    `attendance:${tenantId}:${registrationId}`,
  miniCourse: (tenantId: string, registrationId: string) =>
    `minicourse:${tenantId}:${registrationId}`,
  submissionSubmitted: (tenantId: string, submissionId: string) =>
    `submission:${tenantId}:${submissionId}:submitted`,
  submissionAccepted: (tenantId: string, submissionId: string) =>
    `submission:${tenantId}:${submissionId}:accepted`,
  reviewCompleted: (tenantId: string, reviewId: string) => `review:${tenantId}:${reviewId}`,
  taskClaimed: (tenantId: string, progressId: string) => `task:${tenantId}:${progressId}`,
  /**
   * Inscrição confirmada: a chave é o ALVO (pessoa + evento/atividade), não a linha.
   *
   * Por que não a inscrição: cancelar e se inscrever de novo cria uma linha nova, e a
   * chave por linha pagaria 30 XP a cada volta — farm trivial, sem nenhum fato novo.
   * Com o alvo, cada destino paga UMA vez para sempre, e a promoção da lista de espera
   * e a confirmação do balcão continuam creditando pelo MESMO caminho (a pessoa pediu
   * a vaga uma vez, e a vaga se confirmou depois).
   */
  registrationConfirmed: (tenantId: string, userId: string, targetId: string) =>
    `registration:${tenantId}:${userId}:${targetId}`,
  /** Certificado emitido: um por documento (a pessoa pode ter vários). */
  certificateIssued: (tenantId: string, certificateId: string) =>
    `certificate:${tenantId}:${certificateId}`,
  /**
   * Sorteio: a chave é (rodada, posição) porque quem ganha é a POSIÇÃO.
   *
   * Desfazer a entrega do prêmio (FASE 22) não devolve a posição, e sortear de novo a
   * mesma rodada é recusado — então a posição é um fato estável.
   *
   * A geração só passa de zero quando a posição perdeu o prêmio por ausência e o
   * recebeu de volta (FASE 196): é um crédito novo, depois de um estorno.
   */
  raffleWon: (tenantId: string, roundId: string, position: number, generation = 0) =>
    `raffle:${tenantId}:${roundId}:${position}${generation > 0 ? `:retry:${generation}` : ''}`,
  /** Ajuste manual: cada chamada é um fato novo e ganha chave própria. */
  manual: (tenantId: string, userId: string) => `manual:${tenantId}:${userId}:${randomUUID()}`,
} as const;
