'use client';

import { useActionState, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { Ban, CheckCircle2, Globe, Loader2, MonitorPlay } from 'lucide-react';

import type { BigscreenActionState } from '@/app/actions/bigscreen-actions';
import type { RaffleActionState } from '@/app/actions/raffle-actions';
import { ConfirmDraw } from '@/components/raffles/confirm-draw';
import { OpenPrizeForm } from '@/components/raffles/open-prize-form';
import {
  RAFFLE_STATUS_LABELS,
  type AbsenceActions,
  type RaffleActionFn,
  type RaffleItem,
} from '@/components/raffles/raffle-history-types';
import { RaffleRoundsSection } from '@/components/raffles/raffle-rounds-section';
import { RaffleWinnerItem } from '@/components/raffles/raffle-winner-item';
import { StageBlock, type StageLinkRaffle } from '@/components/raffles/stage-link-panel';
import { bigscreenStateLabel, drawConfirmationText } from '@/domain/raffles/raffle-screen-rules';
import { concordarPt } from '@/domain/shared/text-rules';

function CancelButton() {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      data-testid="cancel-raffle"
      className="inline-flex items-center gap-1.5 rounded-md border border-destructive/50 px-2 py-1 text-xs text-destructive transition hover:bg-destructive/10 disabled:opacity-60"
    >
      {pending ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Ban className="size-3.5" aria-hidden />}
      Cancelar sorteio
    </button>
  );
}

/** Card completo de um sorteio no histórico administrativo (titulares, suplentes, rodadas e ações). */
export function RaffleRow({
  raffle,
  tenantSlug,
  eventId,
  sponsors,
  drawAction,
  prepareAction,
  drawRoundAction,
  cancelAction,
  deliverAction,
  reverseAction,
  visibilityAction,
  updateRoundAction,
  absenceActions,
  stage,
  bigscreenAction,
}: {
  raffle: RaffleItem;
  tenantSlug: string;
  eventId: string;
  sponsors: readonly { id: string; name: string }[];
  drawAction: RaffleActionFn;
  prepareAction: RaffleActionFn;
  drawRoundAction: RaffleActionFn;
  cancelAction: RaffleActionFn;
  deliverAction: RaffleActionFn;
  reverseAction: RaffleActionFn;
  visibilityAction: RaffleActionFn;
  updateRoundAction?: RaffleActionFn;
  absenceActions: AbsenceActions;
  /** O telão deste sorteio, quando ele tem um (cancelado não tem) — FASE 195. */
  stage?: StageLinkRaffle;
  bigscreenAction?: (prev: BigscreenActionState | null, formData: FormData) => Promise<BigscreenActionState>;
}) {
  const [drawState, drawFormAction] = useActionState<RaffleActionState | null, FormData>(drawAction, null);
  const [cancelState, cancelFormAction] = useActionState<RaffleActionState | null, FormData>(
    cancelAction,
    null,
  );
  const [deliverState, deliverFormAction] = useActionState<RaffleActionState | null, FormData>(
    deliverAction,
    null,
  );
  const [reverseState, reverseFormAction] = useActionState<RaffleActionState | null, FormData>(
    reverseAction,
    null,
  );
  const [visibilityState, visibilityFormAction] = useActionState<RaffleActionState | null, FormData>(
    visibilityAction,
    null,
  );
  const [absentState, absentFormAction] = useActionState<RaffleActionState | null, FormData>(
    absenceActions.mark,
    null,
  );
  const [presentState, presentFormAction] = useActionState<RaffleActionState | null, FormData>(
    absenceActions.undo,
    null,
  );
  const [replaceState, replaceFormAction] = useActionState<RaffleActionState | null, FormData>(
    absenceActions.replace,
    null,
  );
  const [showCancel, setShowCancel] = useState(false);

  const winners = raffle.winners.filter((winner) => winner.kind === 'WINNER');
  const alternates = raffle.winners.filter((winner) => winner.kind === 'ALTERNATE');
  const delivered = raffle.winners.filter((winner) => winner.deliveredAtLabel).length;
  const redrawnRounds = new Set(raffle.rounds.map((round) => round.replacesRoundNumber));
  const absent = raffle.winners.filter((winner) => winner.situation === 'ABSENT').length;

  const multiRound = raffle.rounds.length > 1;
  const roundPrize = (roundNumber: number): string | null =>
    raffle.rounds.find((round) => round.roundNumber === roundNumber)?.prizeTitle ?? null;

  return (
    <li
      className="space-y-3 rounded-lg border border-border bg-card p-4"
      data-testid={`raffle-${raffle.id}`}
      data-status={raffle.status}
    >
      {/**
       * O selo de situação fica AO LADO do título: numa coluna à direita, ele sobrava
       * solto no celular, com um vazio à esquerda (FASE 195).
       */}
      <div className="min-w-0 space-y-0.5">
        <p className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">{raffle.title}</span>
          <span
            className={`rounded-full border px-2 py-0.5 text-xs font-medium ${
              raffle.status === 'DRAWN'
                ? 'border-success/40 text-success-strong'
                : raffle.status === 'CANCELED'
                  ? 'border-destructive/50 text-destructive'
                  : 'border-border text-muted-foreground'
            }`}
          >
            {RAFFLE_STATUS_LABELS[raffle.status] ?? raffle.status}
          </span>
        </p>
        <p className="text-xs text-muted-foreground">
          {raffle.scopeLabel}
          {raffle.activityTitle ? ` · ${raffle.activityTitle}` : ''}
          {raffle.referenceDay ? ` · ${raffle.referenceDay}` : ''}
          {raffle.minAttendanceMinutes > 0 ? ` · mínimo de ${raffle.minAttendanceMinutes} min` : ''}
          {raffle.weightByMinutes ? ' · chance proporcional ao tempo' : ''}
          {raffle.allowPriorEventWinners ? ' · permite quem já ganhou' : ''}
        </p>
        <p className="text-xs text-muted-foreground">
          {raffle.status === 'DRAWN'
            ? concordarPt(`${winners.length} vencedor(es)${alternates.length > 0 ? ` + ${alternates.length} suplente(s)` : ''} entre ${raffle.eligibleCount} elegível(is) · ${delivered} entrega(s) registrada(s)${absent > 0 ? ` · ${absent} ausente(s)` : ''}`)
            : concordarPt(`Vai sortear ${raffle.winnersCount} vencedor(es)${raffle.alternatesCount > 0 ? ` + ${raffle.alternatesCount} suplente(s)` : ''}`)}
          {raffle.drawnAtLabel ? ` · apurado em ${raffle.drawnAtLabel}` : ''}
          {raffle.createdByName ? ` · por ${raffle.createdByName}` : ''}
        </p>
      </div>

      {raffle.winners.length > 0 ? (
        <div className="space-y-2">
          <ol className="space-y-1" data-testid={`winners-${raffle.id}`}>
            {winners.map((winner) => (
              <RaffleWinnerItem
                key={winner.id}
                winner={winner}
                raffleId={raffle.id}
                raffleStatus={raffle.status}
                tenantSlug={tenantSlug}
                eventId={eventId}
                roundPrizeLabel={roundPrize(winner.roundNumber)}
                showRoundBadge={multiRound}
                deliverFormAction={deliverFormAction}
                reverseFormAction={reverseFormAction}
                absentFormAction={absentFormAction}
                presentFormAction={presentFormAction}
                prizeRedrawn={redrawnRounds.has(winner.roundNumber)}
              />
            ))}
          </ol>

          {alternates.length > 0 ? (
            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">
                Suplentes: assumem, em ordem, quando alguém não está presente
              </p>
              <ol className="space-y-1" data-testid={`alternates-${raffle.id}`}>
                {alternates.map((winner) => (
                  <RaffleWinnerItem
                    key={winner.id}
                    winner={winner}
                    raffleId={raffle.id}
                    raffleStatus={raffle.status}
                    tenantSlug={tenantSlug}
                    eventId={eventId}
                    roundPrizeLabel={roundPrize(winner.roundNumber)}
                    showRoundBadge={multiRound}
                    deliverFormAction={deliverFormAction}
                    reverseFormAction={reverseFormAction}
                    absentFormAction={absentFormAction}
                    presentFormAction={presentFormAction}
                    prizeRedrawn={redrawnRounds.has(winner.roundNumber)}
                  />
                ))}
              </ol>
            </div>
          ) : null}

          {raffle.rounds
            .filter((round) => round.openPrizes > 0)
            .map((round) => (
              <OpenPrizeForm
                key={round.id}
                raffle={raffle}
                round={round}
                tenantSlug={tenantSlug}
                eventId={eventId}
                formAction={replaceFormAction}
              />
            ))}

          {[absentState, presentState, replaceState].map((state, index) =>
            state ? (
              <p
                key={['ausente', 'apareceu', 'outra'][index]}
                role={state.ok ? 'status' : 'alert'}
                data-testid={`${['absent', 'present', 'replace'][index]}-feedback-${raffle.id}`}
                className={`text-xs ${state.ok ? 'text-success-strong' : 'text-destructive'}`}
              >
                {state.message}
              </p>
            ) : null,
          )}
        </div>
      ) : null}

      {raffle.status === 'DRAWN' ? (
        <form action={visibilityFormAction} data-testid={`visibility-${raffle.id}`} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="tenantSlug" value={tenantSlug} />
          <input type="hidden" name="eventId" value={eventId} />
          <input type="hidden" name="raffleId" value={raffle.id} />
          <input type="hidden" name="isPublic" value={raffle.isPublic ? 'false' : 'true'} />
          <button
            type="submit"
            data-testid={`toggle-public-${raffle.id}`}
            className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs hover:bg-muted"
          >
            <Globe className="size-3" aria-hidden />
            {raffle.isPublic ? 'Despublicar resultado' : 'Publicar resultado'}
          </button>
          <span className="text-xs text-muted-foreground">
            {raffle.isPublic ? 'O resultado está na página do evento.' : 'O resultado não aparece na página do evento.'}
          </span>
        </form>
      ) : null}

      <RaffleRoundsSection
        raffle={raffle}
        tenantSlug={tenantSlug}
        eventId={eventId}
        sponsors={sponsors}
        prepareAction={prepareAction}
        drawRoundAction={drawRoundAction}
        updateRoundAction={updateRoundAction ?? (async () => ({ ok: false, message: 'Ação não disponível' }))}
      />

      {/**
       * ── O TELÃO MORA NO CARTÃO DO SORTEIO (FASE 195 · ADR-698) ─────────────────────
       * Antes, o mesmo sorteio aparecia duas vezes: o telão numa seção, o resultado em
       * outra. Aberto enquanto o sorteio espera a apuração — é quando se projeta.
       */}
      {stage && bigscreenAction ? (
        <details className="group/telao" open={raffle.status === 'DRAFT'} data-testid={`stage-details-${raffle.id}`}>
          <summary className="cursor-pointer text-xs font-medium">
            <MonitorPlay className="mr-1.5 inline size-3.5 align-[-2px]" aria-hidden />
            Telão e auditoria
            <span className="font-normal text-muted-foreground"> · {bigscreenStateLabel(stage.bigscreenVisible)}</span>
          </summary>
          <div className="mt-2">
            <StageBlock raffle={stage} tenantSlug={tenantSlug} eventId={eventId} bigscreenAction={bigscreenAction} />
          </div>
        </details>
      ) : null}

      {/**
       * ── A PROVA FICA RECOLHIDA (FASE 195 · ADR-699) ────────────────────────────────
       * Compromisso, semente e hash existem para QUEM CONFERE — e a auditoria pública já
       * os mostra com a explicação. No cartão do organizador eles ficam um clique abaixo.
       */}
      {raffle.seedCommitment || raffle.resultHash ? (
        <details className="text-xs text-muted-foreground" data-testid={`technical-${raffle.id}`}>
          <summary className="cursor-pointer">Detalhes técnicos da apuração</summary>
          <div className="mt-2 space-y-1">
            {raffle.seedCommitment ? (
              <p className="break-all code-data" data-testid={`seed-proof-${raffle.id}`}>
                compromisso da semente: {raffle.seedCommitment}
                {raffle.seedRevealed ? ` · revelada: ${raffle.seedRevealed}` : ' · ainda selada'}
              </p>
            ) : null}
            {raffle.resultHash ? (
              <p className="break-all code-data">SHA-256: {raffle.resultHash}</p>
            ) : null}
            {raffle.resultHash && !raffle.seedCommitment ? (
              <p>
                Sem compromisso de semente (cofre não configurado): o hash confere a integridade, mas o
                resultado não é reproduzível por terceiros.
              </p>
            ) : null}
          </div>
        </details>
      ) : null}

      {raffle.status === 'DRAFT' ? (
        <div className="flex flex-wrap items-start gap-3">
          <form action={drawFormAction} className="min-w-0 flex-1">
            <input type="hidden" name="tenantSlug" value={tenantSlug} />
            <input type="hidden" name="eventId" value={eventId} />
            <input type="hidden" name="raffleId" value={raffle.id} />
            <ConfirmDraw
              compact
              label="Sortear agora"
              testId="draw-existing"
              text={drawConfirmationText({
                winners: raffle.winnersCount,
                alternates: raffle.alternatesCount,
                eligible: null,
                prizeTitle: raffle.rounds.find((round) => round.state === 'PREPARED')?.prizeTitle ?? null,
              })}
            />
          </form>

          {showCancel ? (
            <form action={cancelFormAction} className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="tenantSlug" value={tenantSlug} />
              <input type="hidden" name="eventId" value={eventId} />
              <input type="hidden" name="raffleId" value={raffle.id} />
              <input
                name="reason"
                required
                minLength={8}
                placeholder="Motivo do cancelamento"
                aria-label="Motivo do cancelamento"
                className="rounded-md border border-border bg-background px-2 py-1 text-xs"
              />
              <CancelButton />
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setShowCancel(true)}
              className="text-xs text-muted-foreground underline underline-offset-4"
            >
              Cancelar este sorteio
            </button>
          )}
        </div>
      ) : null}

      {drawState ? (
        <p
          role={drawState.ok ? 'status' : 'alert'}
          data-testid={`draw-feedback-${raffle.id}`}
          className={`flex items-center gap-1.5 text-xs ${drawState.ok ? 'text-success-strong' : 'text-destructive'}`}
        >
          {drawState.ok ? <CheckCircle2 className="size-3.5" aria-hidden /> : null}
          {drawState.message}
        </p>
      ) : null}

      {deliverState ? (
        <p
          role={deliverState.ok ? 'status' : 'alert'}
          data-testid={`delivery-feedback-${raffle.id}`}
          className={`text-xs ${deliverState.ok ? 'text-success-strong' : 'text-destructive'}`}
        >
          {deliverState.message}
        </p>
      ) : null}

      {reverseState ? (
        <p
          role={reverseState.ok ? 'status' : 'alert'}
          data-testid={`reversal-feedback-${raffle.id}`}
          className={`text-xs ${reverseState.ok ? 'text-success-strong' : 'text-destructive'}`}
        >
          {reverseState.message}
        </p>
      ) : null}

      {visibilityState ? (
        <p
          role={visibilityState.ok ? 'status' : 'alert'}
          data-testid={`visibility-feedback-${raffle.id}`}
          className={`text-xs ${visibilityState.ok ? 'text-success-strong' : 'text-destructive'}`}
        >
          {visibilityState.message}
        </p>
      ) : null}

      {cancelState ? (
        <p
          role={cancelState.ok ? 'status' : 'alert'}
          className={`text-xs ${cancelState.ok ? 'text-success-strong' : 'text-destructive'}`}
        >
          {cancelState.message}
        </p>
      ) : null}
    </li>
  );
}
