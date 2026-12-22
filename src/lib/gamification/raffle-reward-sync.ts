/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  A RECOMPENSA DO SORTEIO ACOMPANHA QUEM ESTÁ COM O PRÊMIO (FASE 196 · ADR-702)
 *
 *  Uma função só, chamada depois da apuração, da ausência e do desfazer: ela compara
 *  quem está com o prêmio com o que cada posição já recebeu, e corrige a diferença. Ser
 *  RECONCILIAÇÃO (e não "conceda" num lugar e "retire" em outro) é o que a torna segura
 *  de repetir: chamada duas vezes, a segunda não encontra o que fazer.
 *
 *  O que ela retira é EXATAMENTE o que esta posição concedeu, guardado em `rewardGrant`.
 *  O que a pessoa já usou não volta: missão resgatada e carta já trocada ficam como estão,
 *  porque desfazê-las mexeria em conquistas que vieram depois.
 *
 *  Falha em silêncio (invariante 8): recompensa nunca desfaz um sorteio.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { withTenant, type TxClient } from '@/lib/db/tenant-client';
import { errorMessage } from '@/lib/db/prisma-errors';
import { prizeHolders } from '@/domain/raffles/absence-rules';
import { rewardRaffleWonById } from '@/lib/gamification/hooks';
import { logger } from '@/lib/observability/logger';

/** O que uma posição sorteada concedeu — o formato de `raffle_winners.rewardGrant`. */
interface RewardGrant {
  /** Quantas vezes esta posição já foi recompensada: entra na chave de idempotência. */
  generation: number;
  reverted: boolean;
  cards: { templateId: string; isFoil: boolean }[];
  missions: string[];
}

export async function syncRaffleRewards(input: { tenantId: string; roundId: string }): Promise<void> {
  try {
    const positions = await withTenant(input.tenantId, async (tx) => {
      const round = await tx.raffleRound.findFirst({
        where: { id: input.roundId, tenantId: input.tenantId },
        select: { raffleId: true, roundNumber: true },
      });

      if (!round) return [];

      return tx.raffleWinner.findMany({
        where: { raffleId: round.raffleId, roundNumber: round.roundNumber },
        orderBy: { position: 'asc' },
        select: {
          id: true,
          userId: true,
          position: true,
          kind: true,
          absentAt: true,
          deliveredAt: true,
          rewardGrant: true,
        },
      });
    });

    const holders = new Set(prizeHolders(positions).map((entry) => entry.id));

    for (const entry of positions) {
      const grant = entry.rewardGrant as unknown as RewardGrant | null;

      if (holders.has(entry.id)) {
        if (grant && !grant.reverted) continue;

        const generation = grant ? grant.generation + 1 : 0;
        const outcome = await rewardRaffleWonById({
          tenantId: input.tenantId,
          userId: entry.userId,
          roundId: input.roundId,
          position: entry.position,
          generation,
        });

        if (!outcome || outcome.duplicate) continue;

        const granted: RewardGrant = {
          generation,
          reverted: false,
          cards: outcome.cards.map((card) => ({ templateId: card.templateId, isFoil: card.isFoil })),
          missions: outcome.missions.map((mission) => mission.taskDefinitionId),
        };

        await withTenant(input.tenantId, (tx) =>
          tx.raffleWinner.update({ where: { id: entry.id }, data: { rewardGrant: { ...granted } } }),
        );
      } else if (grant && !grant.reverted) {
        await withTenant(input.tenantId, (tx) =>
          revertGrant(tx, { tenantId: input.tenantId, positionId: entry.id, userId: entry.userId }),
        );
      }
    }
  } catch (error) {
    logger.error(`[gamification] falha ao acompanhar o prêmio do sorteio: ${errorMessage(error)}`);
  }
}

async function revertGrant(
  tx: TxClient,
  input: { tenantId: string; positionId: string; userId: string },
): Promise<void> {
  /** Relido COM a trava: duas passadas simultâneas não podem retirar a carta duas vezes. */
  const [row] = await tx.$queryRaw<{ rewardGrant: RewardGrant | null }[]>`
    SELECT "rewardGrant" FROM "raffle_winners"
     WHERE "id" = ${input.positionId}::uuid
     FOR UPDATE
  `;

  const grant = row?.rewardGrant;
  if (!grant || grant.reverted) return;

  for (const card of grant.cards) await takeBackCard(tx, input, card);

  for (const taskDefinitionId of grant.missions) {
    const progress = await tx.userTaskProgress.findFirst({
      where: {
        tenantId: input.tenantId,
        userId: input.userId,
        taskDefinitionId,
        status: { in: ['IN_PROGRESS', 'COMPLETED'] },
        progress: { gt: 0 },
      },
      orderBy: { updatedAt: 'desc' },
      select: { id: true, progress: true },
    });

    if (!progress) continue;

    /** Condicional à situação: um resgate no mesmo instante vence, e a missão fica. */
    await tx.userTaskProgress.updateMany({
      where: { id: progress.id, progress: progress.progress, status: { in: ['IN_PROGRESS', 'COMPLETED'] } },
      data: {
        progress: progress.progress - 1,
        status: progress.progress === 1 ? 'NOT_STARTED' : 'IN_PROGRESS',
        completedAt: null,
      },
    });
  }

  await tx.raffleWinner.update({
    where: { id: input.positionId },
    data: { rewardGrant: { ...grant, reverted: true } },
  });
}

async function takeBackCard(
  tx: TxClient,
  input: { tenantId: string; userId: string },
  card: { templateId: string; isFoil: boolean },
): Promise<void> {
  const [held] = await tx.$queryRaw<{ id: string; quantity: number; level: number }[]>`
    SELECT "id", "quantity", "level" FROM "user_cards"
     WHERE "tenantId" = ${input.tenantId}::uuid
       AND "userId" = ${input.userId}::uuid
       AND "cardTemplateId" = ${card.templateId}::uuid
       AND "isFoil" = ${card.isFoil}
     FOR UPDATE
  `;

  if (!held) return;

  if (held.quantity > 1) {
    await tx.$executeRaw`
      UPDATE "user_cards"
         SET "quantity" = "quantity" - 1,
             "toReveal" = LEAST("toReveal", "quantity" - 1),
             "updatedAt" = now()
       WHERE "id" = ${held.id}::uuid
    `;
  } else if (held.level === 1) {
    await tx.userCard.delete({ where: { id: held.id } });
    await tx.userXpProfile.updateMany({
      where: { tenantId: input.tenantId, userId: input.userId, cardsCollected: { gt: 0 } },
      data: { cardsCollected: { decrement: 1 } },
    });
  } else {
    /** Carta única já evoluída com repetidas: a cópia do sorteio foi usada na troca. */
    return;
  }

  /** A tiragem conta cartas entregues: a que voltou pode sair de novo. */
  await tx.$executeRaw`
    UPDATE "card_templates" SET "mintedCount" = GREATEST("mintedCount" - 1, 0)
     WHERE "id" = ${card.templateId}::uuid
  `;
}
