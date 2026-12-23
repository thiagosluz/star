/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  APLICAÇÃO — Perfil de XP, extrato e ranking
 *
 *  Toda leitura passa por `withTenant`, portanto roda com a role de runtime sob
 *  RLS: um ranking nunca mistura instituições, mesmo que a consulta esqueça o
 *  filtro (a policy é a última linha de defesa, não a única).
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { listClaimableMissions } from '@/lib/gamification/claimable-missions';
import { cache } from 'react';

import { readTenant } from '@/lib/db/read-batch';
import { withTenant } from '@/lib/db/tenant-client';
import { errorMessage } from '@/lib/db/prisma-errors';
import {
  XP_SOURCE_LABELS,
  resolveXpProgress,
  type XpProgress,
} from '@/domain/gamification/xp-rules';
import type { XpSourceKind } from '@/domain/gamification/types';
import { leaderboardIdentity, rankEventXp } from '@/domain/gamification/leaderboard-rules';
import { awardForEvent, rewardKeys, type RewardOutcome } from '@/lib/gamification/reward-engine';
import { logger } from '@/lib/observability/logger';

export type XpErrorCode = 'NOT_FOUND' | 'INTERNAL';

export type XpResult<T> =
  | ({ ok: true } & T)
  | { ok: false; code: XpErrorCode; message: string };

// ───────────────────────────────────────────────────────────────────────────────
//  Perfil
// ───────────────────────────────────────────────────────────────────────────────
export interface XpProfileView {
  userId: string;
  progress: XpProgress;
  seasonXp: number;
  seasonKey: string | null;
  currentStreak: number;
  longestStreak: number;
  lastActivityAt: Date | null;
  cardsCollected: number;
  tasksCompleted: number;
  equippedFrame: string | null;
  equippedTitle: string | null;
  equippedBadge: string | null;
  /** Posição no ranking da instituição (1 = primeiro). `null` sem XP. */
  rank: number | null;
  /** Total de participantes com XP na instituição. */
  rankedCount: number;
  /** Missões concluídas e ainda não resgatadas. */
  claimableTasks: number;
}

/** Perfil de gamificação, com tudo o que a tela precisa em uma ida ao banco. */
export async function getXpProfile(
  tenantId: string,
  userId: string,
): Promise<XpResult<{ profile: XpProfileView }>> {
  try {
    const data = await readTenant(tenantId, async (tx) => {
      const profile = await tx.userXpProfile.findUnique({
        where: { tenantId_userId: { tenantId, userId } },
        select: {
          totalXp: true,
          seasonXp: true,
          seasonKey: true,
          level: true,
          prestigeLevel: true,
          currentStreak: true,
          longestStreak: true,
          lastActivityAt: true,
          cardsCollected: true,
          tasksCompleted: true,
          equippedFrame: true,
          equippedTitle: true,
          equippedBadge: true,
        },
      });

      /**
       * Posição no ranking calculada por contagem, e não por `findMany` de todos
       * os perfis: com milhares de participantes, trazer a lista inteira para
       * descobrir um número seria desperdício.
       */
      const totalXp = profile?.totalXp ?? 0;
      const [ahead, rankedCount, claimableTasks] = await Promise.all([
        totalXp > 0
          ? tx.userXpProfile.count({ where: { tenantId, totalXp: { gt: totalXp } } })
          : Promise.resolve(0),
        tx.userXpProfile.count({ where: { tenantId, totalXp: { gt: 0 } } }),
        /** A mesma régua do sino e de Conquistas (F179 · ADR-629): não toda linha `COMPLETED`. */
        listClaimableMissions(tx, { tenantId, userId }).then((rows) => rows.length),
      ]);

      return { profile, totalXp, ahead, rankedCount, claimableTasks };
    });

    const progress = resolveXpProgress(data.totalXp);

    return {
      ok: true as const,
      profile: {
        userId,
        progress,
        seasonXp: data.profile?.seasonXp ?? 0,
        seasonKey: data.profile?.seasonKey ?? null,
        currentStreak: data.profile?.currentStreak ?? 0,
        longestStreak: data.profile?.longestStreak ?? 0,
        lastActivityAt: data.profile?.lastActivityAt ?? null,
        cardsCollected: data.profile?.cardsCollected ?? 0,
        tasksCompleted: data.profile?.tasksCompleted ?? 0,
        equippedFrame: data.profile?.equippedFrame ?? null,
        equippedTitle: data.profile?.equippedTitle ?? null,
        equippedBadge: data.profile?.equippedBadge ?? null,
        rank: data.totalXp > 0 ? data.ahead + 1 : null,
        rankedCount: data.rankedCount,
        claimableTasks: data.claimableTasks,
      },
    };
  } catch (error) {
    logger.error(`[gamification] falha ao ler perfil de XP: ${errorMessage(error)}`);
    return { ok: false as const, code: 'INTERNAL', message: 'Não foi possível carregar seu perfil.' };
  }
}

/**
 * Contagem leve de missões concluídas aguardando resgate para o marcador do
 * menu lateral e da barra mobile (FASE 147 · ADR-546).
 *
 * Deduplicada por requisição via `React.cache` com argumentos primitivos e
 * falha-aberta em `0` (invariante nº 8: gamificação nunca derruba o shell).
 */
export const readClaimableTasksCount = cache(
  async (tenantId: string, userId: string): Promise<number> => {
    try {
      return await readTenant(tenantId, (tx) =>
        tx.userTaskProgress.count({
          where: { tenantId, userId, status: 'COMPLETED' },
        }),
      );
    } catch (error) {
      logger.error(`[gamification] falha ao contar recompensas resgatáveis: ${errorMessage(error)}`);
      return 0;
    }
  },
);

// ───────────────────────────────────────────────────────────────────────────────
//  Extrato
// ───────────────────────────────────────────────────────────────────────────────
export interface XpEntry {
  id: string;
  amount: number;
  source: XpSourceKind;
  sourceLabel: string;
  reason: string | null;
  balanceAfter: number | null;
  createdAt: Date;
}

/**
 * O prêmio de sorteio grava a CARTA com lançamento de valor zero (a chave do fato mora no
 * livro-razão). No extrato isso virava "+0" repetido: o lançamento continua no banco e não
 * aparece, porque não mudou o saldo de ninguém (FASE 202 · ADR-734).
 */
const VISIBLE_XP_ENTRIES = { amount: { not: 0 } } as const;

/**
 * Extrato de XP.
 *
 * O extrato existe porque gamificação sem transparência vira desconfiança: se o
 * participante não consegue ver DE ONDE veio cada ponto, ele presume erro.
 */
export async function listXpHistory(
  tenantId: string,
  userId: string,
  limit = 25,
  /** Para o extrato completo (FASE 194): pula as páginas anteriores. */
  skip = 0,
): Promise<XpResult<{ entries: XpEntry[] }>> {
  try {
    const rows = await withTenant(tenantId, (tx) =>
      tx.xpTransaction.findMany({
        where: { tenantId, userId, ...VISIBLE_XP_ENTRIES },
        /** `id` desempata: dois lançamentos no mesmo instante não trocam de página entre cliques. */
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: Math.max(0, skip),
        take: Math.min(Math.max(1, limit), 100),
        select: {
          id: true,
          amount: true,
          source: true,
          reason: true,
          balanceAfter: true,
          createdAt: true,
        },
      }),
    );

    return {
      ok: true as const,
      entries: rows.map((row) => ({
        id: row.id,
        amount: row.amount,
        source: row.source,
        sourceLabel: XP_SOURCE_LABELS[row.source] ?? row.source,
        reason: row.reason,
        balanceAfter: row.balanceAfter,
        createdAt: row.createdAt,
      })),
    };
  } catch (error) {
    logger.error(`[gamification] falha ao ler extrato: ${errorMessage(error)}`);
    return { ok: false as const, code: 'INTERNAL', message: 'Não foi possível carregar o extrato.' };
  }
}

/**
 * Quantos lançamentos a pessoa tem (FASE 194): a tela de conquistas mostra os últimos
 * e precisa dizer que há mais — o que a tela esconde, ela anuncia.
 */
export async function countXpHistory(tenantId: string, userId: string): Promise<number> {
  try {
    return await withTenant(tenantId, (tx) =>
      tx.xpTransaction.count({ where: { tenantId, userId, ...VISIBLE_XP_ENTRIES } }),
    );
  } catch (error) {
    logger.error(`[gamification] falha ao contar o extrato: ${errorMessage(error)}`);
    return 0;
  }
}

// ───────────────────────────────────────────────────────────────────────────────
//  Ranking
// ───────────────────────────────────────────────────────────────────────────────
export interface LeaderboardEntry {
  position: number;
  userId: string;
  name: string;
  publicHandle: string | null;
  image: string | null;
  totalXp: number;
  level: number;
  prestigeLevel: number;
  title: string;
  cardsCollected: number;
  isCurrentUser: boolean;
}

/**
 * Ranking da instituição.
 *
 * Expõe nome, identificador público, nível e XP — nada de e-mail ou dado de
 * contato. O ranking é visível a membros da instituição justamente porque é
 * feito de informação que a pessoa já publica no próprio perfil; usar dado
 * privado aqui seria vazamento com aparência de funcionalidade.
 *
 * ─── A PESSOA OCULTADA PERMANECE, SEM IDENTIDADE (FASE 62 · dívida E80) ────────
 *
 *  A moderação da plataforma (FASE 56) oculta o perfil da PESSOA, e a FASE 60 fez
 *  essa decisão valer em toda superfície que a cita. O ranking ficou de fora porque
 *  não consultava a fonte única. Aqui ele passa a consultar: a identidade de cada
 *  linha sai de `leaderboardIdentity`, no domínio, e o campo
 *  `publicProfileHiddenAt` é pedido no `select` de propósito (o `tsc` acusa quem o
 *  remover, e o `undefined` que escapasse do tipo vira "oculto", não "visível").
 *
 *  A régua é MASCARAR, e não remover: posição e contagem são o conteúdo de um
 *  ranking, e a lista não pode encolher — o "top N" do cabeçalho é contado sobre
 *  todos os perfis com XP por `getXpProfile`, e as duas contagens divergiriam. A
 *  decisão inteira, com as alternativas descartadas, está em
 *  `src/domain/gamification/leaderboard-rules.ts`.
 */
export async function getLeaderboard(
  tenantId: string,
  options: { limit?: number; currentUserId?: string } = {},
): Promise<XpResult<{ entries: LeaderboardEntry[] }>> {
  try {
    const limit = Math.min(Math.max(1, options.limit ?? 10), 100);

    const rows = await withTenant(tenantId, (tx) =>
      tx.userXpProfile.findMany({
        where: { tenantId, totalXp: { gt: 0 } },
        orderBy: [{ totalXp: 'desc' }, { userId: 'asc' }],
        take: limit,
        select: {
          userId: true,
          totalXp: true,
          level: true,
          prestigeLevel: true,
          cardsCollected: true,
          user: {
            select: {
              name: true,
              publicHandle: true,
              image: true,
              /** O efeito da moderação (F56 · E62) — ver o bloco acima. */
              publicProfileHiddenAt: true,
            },
          },
        },
      }),
    );

    return {
      ok: true as const,
      entries: rows.map((row, index) => {
        const person = row.user;

        /**
         * Sem `?? null` no campo da ocultação: transformar `undefined` em `null`
         * seria tratar um `select` esquecido como "pessoa visível" — o oposto da
         * régua fail-closed que a F60 fixou.
         */
        const identity = leaderboardIdentity({
          name: person.name,
          publicHandle: person.publicHandle,
          image: person.image,
          publicProfileHiddenAt: person.publicProfileHiddenAt,
        });

        return {
          position: index + 1,
          userId: row.userId,
          name: identity.name,
          publicHandle: identity.publicHandle,
          image: identity.image,
          totalXp: row.totalXp,
          level: row.level,
          prestigeLevel: row.prestigeLevel,
          title: resolveXpProgress(row.totalXp).title,
          cardsCollected: row.cardsCollected,
          isCurrentUser: row.userId === options.currentUserId,
        };
      }),
    };
  } catch (error) {
    logger.error(`[gamification] falha ao ler ranking: ${errorMessage(error)}`);
    return { ok: false as const, code: 'INTERNAL', message: 'Não foi possível carregar o ranking.' };
  }
}

/**
 * Ranking de UM evento (FASE 179 · ADR-633) — saldo de XP do evento por pessoa,
 * com a mesma régua de identidade do ranking da instituição. Ver `rankEventXp`.
 */
export async function getEventLeaderboard(
  tenantId: string,
  eventId: string,
  options: { limit?: number; currentUserId?: string } = {},
): Promise<XpResult<{ entries: LeaderboardEntry[]; self: { position: number; xp: number } | null }>> {
  try {
    const limit = Math.min(Math.max(1, options.limit ?? 10), 100);

    const { entries, self } = await withTenant(tenantId, async (tx) => {
      const sums = await tx.xpTransaction.groupBy({
        by: ['userId'],
        where: { tenantId, eventId },
        _sum: { amount: true },
      });
      /**
       * A lista inteira já está na memória (a soma é por pessoa): a posição de quem
       * ficou fora do topo sai dela, com o MESMO desempate da lista (FASE 194).
       */
      const everyone = rankEventXp(
        sums.map((row) => ({ userId: row.userId, xp: row._sum.amount ?? 0 })),
        Number.MAX_SAFE_INTEGER,
      );
      const mine = options.currentUserId
        ? everyone.find((row) => row.userId === options.currentUserId) ?? null
        : null;
      const self = mine ? { position: mine.position, xp: mine.xp } : null;
      const ranked = everyone.slice(0, limit);
      if (ranked.length === 0) return { entries: [], self };

      const people = await tx.userXpProfile.findMany({
        where: { tenantId, userId: { in: ranked.map((row) => row.userId) } },
        select: {
          userId: true,
          level: true,
          prestigeLevel: true,
          totalXp: true,
          cardsCollected: true,
          user: { select: { name: true, publicHandle: true, image: true, publicProfileHiddenAt: true } },
        },
      });
      const byUser = new Map(people.map((person) => [person.userId, person]));

      const entries = ranked.flatMap((row) => {
        const person = byUser.get(row.userId);
        /** Sem perfil não há identidade conferida: fora da lista (fail-closed). */
        if (!person) return [];
        const identity = leaderboardIdentity({
          name: person.user.name,
          publicHandle: person.user.publicHandle,
          image: person.user.image,
          publicProfileHiddenAt: person.user.publicProfileHiddenAt,
        });
        return [
          {
            position: row.position,
            userId: row.userId,
            name: identity.name,
            publicHandle: identity.publicHandle,
            image: identity.image,
            /** No ranking do evento, o número é o XP DO EVENTO. */
            totalXp: row.xp,
            level: person.level,
            prestigeLevel: person.prestigeLevel,
            title: resolveXpProgress(person.totalXp).title,
            cardsCollected: person.cardsCollected,
            isCurrentUser: row.userId === options.currentUserId,
          },
        ];
      });
      return { entries, self };
    });

    return { ok: true as const, entries, self };
  } catch (error) {
    logger.error(`[gamification] falha ao ler ranking do evento: ${errorMessage(error)}`);
    return { ok: false as const, code: 'INTERNAL', message: 'Não foi possível carregar o ranking do evento.' };
  }
}

/** Os eventos em que a pessoa tem XP — as abas do ranking. Mais recentes primeiro. */
export async function listRankingEvents(
  tenantId: string,
  userId: string,
): Promise<{ id: string; title: string }[]> {
  try {
    return await withTenant(tenantId, async (tx) => {
      const groups = await tx.xpTransaction.groupBy({
        by: ['eventId'],
        where: { tenantId, userId, eventId: { not: null } },
      });
      const ids = groups.flatMap((group) => (group.eventId ? [group.eventId] : []));
      if (ids.length === 0) return [];
      return tx.event.findMany({
        where: { tenantId, id: { in: ids }, deletedAt: null },
        orderBy: [{ startsAt: 'desc' }],
        take: 8,
        select: { id: true, title: true },
      });
    });
  } catch (error) {
    logger.error(`[gamification] falha ao listar eventos do ranking: ${errorMessage(error)}`);
    return [];
  }
}

// ───────────────────────────────────────────────────────────────────────────────
//  Ajuste administrativo
// ───────────────────────────────────────────────────────────────────────────────
/**
 * Ajuste manual de XP (crédito ou estorno).
 *
 * `amount` pode ser negativo de propósito: fraude descoberta depois precisa ter
 * consequência, e o nível é derivado do saldo — o estorno derruba o nível
 * automaticamente. Cada chamada é um FATO NOVO e ganha chave própria; ajustes
 * nunca são idempotentes entre si (dois créditos iguais são dois créditos).
 */
export async function adjustXp(input: {
  tenantId: string;
  userId: string;
  amount: number;
  reason: string;
  actorId: string;
}): Promise<XpResult<{ outcome: RewardOutcome }>> {
  const result = await awardForEvent({
    tenantId: input.tenantId,
    userId: input.userId,
    source: 'ADMIN_ADJUSTMENT',
    amount: input.amount,
    reason: input.reason,
    createdById: input.actorId,
    idempotencyKey: rewardKeys.manual(input.tenantId, input.userId),
  });

  if (!result.ok) {
    return { ok: false as const, code: 'INTERNAL', message: result.message };
  }

  return { ok: true as const, outcome: result };
}
