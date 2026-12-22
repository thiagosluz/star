'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { guardEventAction } from '@/lib/auth/guard-action';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { concordarPt } from '@/domain/shared/text-rules';
import { tenantPath } from '@/domain/tenancy/resolution';
import { invalidatePublicEventCacheBySlug } from '@/lib/cache/public-read-cache';
import { drawReplacement, markWinnerAbsent, undoWinnerAbsence } from '@/lib/raffles/raffle-absence-service';
import type { RaffleActionState } from '@/app/actions/raffle-actions';

/**
 * Sorteado ausente (FASE 196). Mesma permissão da entrega do prêmio: quem está no balcão
 * do sorteio é quem vê que a pessoa não veio buscar.
 */
const baseSchema = z.object({
  tenantSlug: z.string().trim().min(1).max(63),
  eventId: z.string().uuid(),
  raffleId: z.string().uuid(),
});

const INVALID: RaffleActionState = {
  ok: false,
  code: 'INVALID_INPUT',
  message: 'Dados inválidos. Recarregue a página e tente de novo.',
};

/** O telão e o resultado publicado mostram a ausência: marcar é publicar para eles. */
async function refresh(input: { tenantSlug: string; eventId: string }): Promise<void> {
  revalidatePath(tenantPath(input.tenantSlug, `/administracao/eventos/${input.eventId}/sorteios`));
  await invalidatePublicEventCacheBySlug({ tenantSlug: input.tenantSlug });
  revalidatePath(tenantPath(input.tenantSlug, '/eventos'), 'layout');
}

export async function markWinnerAbsentAction(
  _prev: RaffleActionState | null,
  formData: FormData,
): Promise<RaffleActionState> {
  const parsed = baseSchema
    .extend({ positionId: z.string().uuid() })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return INVALID;

  const auth = await guardEventAction({
    tenantSlug: parsed.data.tenantSlug,
    permission: PERMISSIONS.EVENT_MANAGE,
    eventId: parsed.data.eventId,
    refs: { raffle: parsed.data.raffleId, raffleWinner: parsed.data.positionId },
  });
  if (!auth.ok) return auth.state;

  const result = await markWinnerAbsent({
    tenantId: auth.tenantId,
    raffleId: parsed.data.raffleId,
    positionId: parsed.data.positionId,
    actorId: auth.userId,
  });

  await refresh(parsed.data);

  if (!result.ok) return { ok: false, code: result.code, message: result.message };

  return {
    ok: true,
    message: result.promotedName
      ? `${result.userName} está como ausente. ${result.promotedName} assume o prêmio.`
      : `${result.userName} está como ausente. Não há suplente para chamar: sorteie outra pessoa.`,
    data: { positionId: result.positionId, openPrizes: result.openPrizes },
  };
}

export async function undoWinnerAbsenceAction(
  _prev: RaffleActionState | null,
  formData: FormData,
): Promise<RaffleActionState> {
  const parsed = baseSchema
    .extend({ positionId: z.string().uuid() })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return INVALID;

  const auth = await guardEventAction({
    tenantSlug: parsed.data.tenantSlug,
    permission: PERMISSIONS.EVENT_MANAGE,
    eventId: parsed.data.eventId,
    refs: { raffle: parsed.data.raffleId, raffleWinner: parsed.data.positionId },
  });
  if (!auth.ok) return auth.state;

  const result = await undoWinnerAbsence({
    tenantId: auth.tenantId,
    raffleId: parsed.data.raffleId,
    positionId: parsed.data.positionId,
    actorId: auth.userId,
  });

  await refresh(parsed.data);

  return result.ok
    ? {
        ok: true,
        message: `A ausência de ${result.userName} foi desfeita.`,
        data: { positionId: result.positionId },
      }
    : { ok: false, code: result.code, message: result.message };
}

export async function drawReplacementAction(
  _prev: RaffleActionState | null,
  formData: FormData,
): Promise<RaffleActionState> {
  const parsed = baseSchema
    .extend({ roundId: z.string().uuid() })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return INVALID;

  const auth = await guardEventAction({
    tenantSlug: parsed.data.tenantSlug,
    permission: PERMISSIONS.EVENT_MANAGE,
    eventId: parsed.data.eventId,
    refs: { raffle: parsed.data.raffleId, raffleRound: parsed.data.roundId },
  });
  if (!auth.ok) return auth.state;

  const drawn = await drawReplacement({
    tenantId: auth.tenantId,
    raffleId: parsed.data.raffleId,
    roundId: parsed.data.roundId,
    actorId: auth.userId,
  });

  await refresh(parsed.data);

  if (!drawn.ok) return { ok: false, code: drawn.code, message: drawn.message };

  const names = drawn.winners.map((winner) => winner.userName).join(', ');

  return {
    ok: true,
    message: concordarPt(
      `Rodada ${drawn.roundNumber}, sorteada entre ${drawn.eligibleCount} elegível(is): ${names}.`,
    ),
    data: { raffleId: drawn.raffleId, roundId: drawn.roundId, roundNumber: drawn.roundNumber },
  };
}
