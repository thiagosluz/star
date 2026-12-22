/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  APLICAÇÃO — Sorteado ausente: marcar, desfazer e sortear outra pessoa (FASE 196)
 *
 *  As três escritas travam o SORTEIO (`FOR UPDATE`), a mesma trava da apuração e da
 *  entrega: "entregue" e "ausente" marcados no mesmo instante, em dois balcões, são
 *  decididos em ordem — e o CHECK do banco garante que nunca convivam.
 *
 *  Nenhuma delas toca no resultado apurado nem no hash dele (ADR-700).
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { withTenant, type TxClient } from '@/lib/db/tenant-client';
import { errorMessage } from '@/lib/db/prisma-errors';
import { recordAudit } from '@/lib/admin/audit';
import { canMarkAbsent, canUndoAbsence, openPrizes, prizeHolders } from '@/domain/raffles/absence-rules';
import { drawRound, prepareRound, type DrawOutcome } from '@/lib/raffles/raffle-service';
import type { RaffleResult } from '@/lib/raffles/raffle-read-service';
import { syncRaffleRewards } from '@/lib/gamification/raffle-reward-sync';
import { logger } from '@/lib/observability/logger';

interface AbsenceInput {
  tenantId: string;
  raffleId: string;
  /** Id da POSIÇÃO sorteada, como na entrega do prêmio. */
  positionId: string;
  actorId: string;
}

export interface AbsenceOutcome {
  raffleId: string;
  positionId: string;
  userName: string;
  /** Quem passou a estar com o prêmio por causa desta marcação. */
  promotedName: string | null;
  /** Prêmios da rodada sem ninguém para receber. */
  openPrizes: number;
}

/** Trava o sorteio e carrega a rodada da posição pedida. */
async function lockPosition(tx: TxClient, input: AbsenceInput) {
  await tx.$executeRaw`
    SELECT id FROM "raffles"
     WHERE id = ${input.raffleId}::uuid
       AND "tenantId" = ${input.tenantId}::uuid
     FOR UPDATE
  `;

  const target = await tx.raffleWinner.findFirst({
    where: {
      id: input.positionId,
      raffleId: input.raffleId,
      tenantId: input.tenantId,
      raffle: { deletedAt: null, status: 'DRAWN' },
    },
    select: { id: true, position: true, roundNumber: true, absentAt: true, user: { select: { name: true } } },
  });

  if (!target) return null;

  const [positions, round] = await Promise.all([
    tx.raffleWinner.findMany({
      where: { raffleId: input.raffleId, roundNumber: target.roundNumber },
      orderBy: { position: 'asc' },
      select: {
        position: true,
        kind: true,
        absentAt: true,
        deliveredAt: true,
        user: { select: { name: true } },
      },
    }),
    tx.raffleRound.findFirstOrThrow({
      where: { raffleId: input.raffleId, roundNumber: target.roundNumber },
      select: { id: true, replacedBy: { select: { id: true } } },
    }),
  ]);

  return { target, positions, round };
}

const POSITION_NOT_FOUND = {
  ok: false as const,
  code: 'NOT_FOUND' as const,
  message: 'Posição sorteada não encontrada neste sorteio.',
};

/**
 * Marca que a pessoa sorteada não está presente. O próximo suplente, se houver, assume.
 *
 * Só quem está com o prêmio pode ser marcado: dar como ausente um suplente que ninguém
 * chamou o tiraria da fila sem que o nome dele tivesse sido dito.
 */
export async function markWinnerAbsent(
  input: AbsenceInput & { now?: Date },
): Promise<RaffleResult<AbsenceOutcome>> {
  try {
    const result = await withTenant(input.tenantId, async (tx) => {
      const context = await lockPosition(tx, input);
      if (!context) return POSITION_NOT_FOUND;

      const { target, positions, round } = context;
      const decision = canMarkAbsent(positions, target.position);
      if (!decision.ok) return decision;

      const absentAt = input.now ?? new Date();

      await tx.raffleWinner.update({
        where: { id: target.id },
        data: { absentAt, absentById: input.actorId },
      });

      const before = new Set(prizeHolders(positions).map((entry) => entry.position));
      const after = positions.map((entry) =>
        entry.position === target.position ? { ...entry, absentAt } : entry,
      );
      const promoted = prizeHolders(after).find((entry) => !before.has(entry.position)) ?? null;

      await recordAudit(
        {
          tenantId: input.tenantId,
          userId: input.actorId,
          action: 'UPDATE',
          entityType: 'rafflePrize',
          entityId: target.id,
          changes: {
            ausenteEm: { from: null, to: absentAt.toISOString() },
            premioPassouPara: { from: null, to: promoted ? `${promoted.position}º` : null },
          },
        },
        tx,
      );

      return {
        ok: true as const,
        roundId: round.id,
        raffleId: input.raffleId,
        positionId: target.id,
        userName: target.user?.name ?? 'Participante',
        promotedName: promoted ? (promoted.user?.name ?? 'Participante') : null,
        openPrizes: openPrizes(after, []),
      };
    });

    if (result.ok) await syncRaffleRewards({ tenantId: input.tenantId, roundId: result.roundId });

    return result;
  } catch (error) {
    logger.error(`[raffles] falha ao marcar ausência: ${errorMessage(error)}`);
    return { ok: false as const, code: 'INTERNAL', message: 'Não foi possível marcar a ausência.' };
  }
}

/** A pessoa apareceu: o prêmio volta para ela, se ainda não seguiu adiante. */
export async function undoWinnerAbsence(
  input: AbsenceInput,
): Promise<RaffleResult<{ raffleId: string; positionId: string; userName: string }>> {
  try {
    const result = await withTenant(input.tenantId, async (tx) => {
      const context = await lockPosition(tx, input);
      if (!context) return POSITION_NOT_FOUND;

      const { target, positions, round } = context;
      const decision = canUndoAbsence(positions, target.position, round.replacedBy.length > 0);
      if (!decision.ok) return decision;

      await tx.raffleWinner.update({
        where: { id: target.id },
        data: { absentAt: null, absentById: null },
      });

      await recordAudit(
        {
          tenantId: input.tenantId,
          userId: input.actorId,
          action: 'UPDATE',
          entityType: 'rafflePrize',
          entityId: target.id,
          changes: { ausenciaDesfeita: { from: target.absentAt?.toISOString() ?? null, to: null } },
        },
        tx,
      );

      return {
        ok: true as const,
        roundId: round.id,
        raffleId: input.raffleId,
        positionId: target.id,
        userName: target.user?.name ?? 'Participante',
      };
    });

    if (result.ok) await syncRaffleRewards({ tenantId: input.tenantId, roundId: result.roundId });

    return result;
  } catch (error) {
    logger.error(`[raffles] falha ao desfazer ausência: ${errorMessage(error)}`);
    return { ok: false as const, code: 'INTERNAL', message: 'Não foi possível desfazer a ausência.' };
  }
}

/**
 * Sorteia outra pessoa para o prêmio que ficou sem ninguém.
 *
 * É uma RODADA de verdade — compromisso, semente e lista próprios —, com o prêmio e o
 * patrocinador copiados da rodada original. Preparar e apurar são dois passos: se o
 * segundo falhar, a rodada fica preparada e a tela oferece "Sortear a rodada N".
 */
export async function drawReplacement(input: {
  tenantId: string;
  raffleId: string;
  /** A rodada que ficou sem ninguém para receber. */
  roundId: string;
  actorId: string;
}): Promise<RaffleResult<DrawOutcome>> {
  const prepared = await prepareRound({
    tenantId: input.tenantId,
    raffleId: input.raffleId,
    actorId: input.actorId,
    replacesRoundId: input.roundId,
  });

  if (!prepared.ok) return prepared;

  return drawRound({
    tenantId: input.tenantId,
    raffleId: input.raffleId,
    roundId: prepared.roundId,
    actorId: input.actorId,
  });
}
