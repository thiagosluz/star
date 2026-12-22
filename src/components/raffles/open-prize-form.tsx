'use client';

import { ConfirmDraw } from '@/components/raffles/confirm-draw';
import type { RaffleItem, RaffleRoundItem } from '@/components/raffles/raffle-history-types';
import { drawConfirmationText } from '@/domain/raffles/raffle-screen-rules';
import { concordarPt } from '@/domain/shared/text-rules';

/**
 * O prêmio que ficou sem ninguém (FASE 196): todos os sorteados da rodada estão ausentes.
 *
 * Um clique e uma confirmação — o prêmio, o patrocinador e as regras são os mesmos, e
 * pedir que a pessoa os digite de novo é o que fazia o palco parar.
 */
export function OpenPrizeForm({
  raffle,
  round,
  tenantSlug,
  eventId,
  formAction,
}: {
  raffle: RaffleItem;
  round: RaffleRoundItem;
  tenantSlug: string;
  eventId: string;
  formAction: (payload: FormData) => void;
}) {
  const pending = raffle.rounds.find((entry) => entry.state === 'PREPARED');

  return (
    <div
      className="space-y-2 rounded border border-warning/40 bg-warning-soft p-2 text-xs"
      data-testid={`open-prize-${round.roundNumber}`}
    >
      <p>
        <strong className="font-medium">{round.prizeTitle ?? `Rodada ${round.roundNumber}`}</strong>
        {concordarPt(`: ${round.openPrizes} prêmio(s) sem ninguém para receber.`)}
      </p>

      {pending ? (
        <p className="text-muted-foreground">
          Apure a rodada {pending.roundNumber} antes de sortear outra pessoa: o telão anuncia uma por vez.
        </p>
      ) : (
        <form action={formAction}>
          <input type="hidden" name="tenantSlug" value={tenantSlug} />
          <input type="hidden" name="eventId" value={eventId} />
          <input type="hidden" name="raffleId" value={raffle.id} />
          <input type="hidden" name="roundId" value={round.id} />
          <ConfirmDraw
            compact
            label="Sortear outra pessoa"
            testId={`replace-round-${round.roundNumber}`}
            text={`${drawConfirmationText({
              winners: round.openPrizes,
              alternates: 0,
              eligible: null,
              prizeTitle: round.prizeTitle,
            })} Quem já saiu neste sorteio não concorre.`}
          />
        </form>
      )}
    </div>
  );
}
