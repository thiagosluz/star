'use client';

import { useActionState, useState } from 'react';
import { useFormStatus } from 'react-dom';
import {
  AlertCircle,
  Award,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';

import { awardTopReviewersAction } from '@/app/actions/gamification-actions';
import type { GamificationActionState } from '@/app/actions/gamification-actions';
import { MAX_REVIEWER_AWARDS, resolveReviewerAwardCount } from '@/domain/raffles/stage-rules';
import { tenantPath } from '@/domain/tenancy/resolution';
import { AppLink } from '@/components/ui';
import { concordarPt } from '@/domain/shared/text-rules';
import { factForCardTrigger } from '@/domain/gamification/gamification-facts';

// ─── O nome do gatilho vem do catálogo único de fatos (F178), o mesmo que o
// formulário de carta lista. Escrito à mão aqui, ele divergiu ("Revisor destaque"
// × "Destaque entre os revisores") e a tela mandava escolher uma opção que o
// formulário não tem (F189).
const GATILHO = factForCardTrigger('REVIEWER_TOP')?.label ?? 'Destaque entre os revisores';

export interface ReviewerRankingRow {
  reviewerId: string;
  reviewerName: string;
  completedReviews: number;
}

function SubmitButton({ disabled, label }: { disabled: boolean; label: string }) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending || disabled}
      data-testid="award-top-reviewers"
      className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
    >
      {pending ? (
        <Loader2 className="size-4 animate-spin" aria-hidden />
      ) : (
        <Award className="size-4" aria-hidden />
      )}
      {pending ? 'Concedendo…' : label}
    </button>
  );
}

export function ReviewerAwardPanel({
  tenantSlug,
  eventId,
  ranking,
  minReviews,
  cardNames,
  reason,
  canAward,
  canManageCatalog = true,
  opensCommittee = true,
}: {
  tenantSlug: string;
  eventId: string;
  ranking: readonly ReviewerRankingRow[];
  minReviews: number;
  cardNames: readonly string[];
  reason: string | null;
  canAward: boolean;
  /** O catálogo de cartas e o comitê são da instituição (F199). */
  canManageCatalog?: boolean;
  opensCommittee?: boolean;
}) {
  const [state, action] = useActionState<GamificationActionState | null, FormData>(
    awardTopReviewersAction,
    null,
  );

  const [top, setTop] = useState(1);

  const decision = resolveReviewerAwardCount({ requested: top, rankedCount: ranking.length });
  const willAward = decision.ok ? decision.top : 0;
  const capped = decision.ok && decision.capped;
  const hasCards = cardNames.length > 0;

  return (
    <section className="space-y-6" data-testid="reviewer-award">
      {/* ── Faixa de resumo ─────────────────────────────────────────────── */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Users className="size-3.5 text-primary" aria-hidden />
            Revisores elegíveis
          </p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
            {ranking.length}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            com ao menos {minReviews} {minReviews === 1 ? 'parecer concluído' : 'pareceres concluídos'}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <ClipboardCheck className="size-3.5 text-primary" aria-hidden />
            Piso mínimo aplicado
          </p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
            {minReviews}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {minReviews === 1 ? 'parecer concluído' : 'pareceres concluídos'} no evento
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Sparkles className="size-3.5 text-primary" aria-hidden />
            Carta de reconhecimento
          </p>
          <p className="mt-1 text-sm font-semibold text-foreground">
            {hasCards ? cardNames.join(', ') : 'Nenhuma carta ativa'}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {hasCards
              ? `Gatilho “${GATILHO}” configurado`
              : `Crie uma carta com gatilho “${GATILHO}”`}
          </p>
        </div>
      </div>

      {!hasCards ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/40 bg-warning-soft/60 px-4 py-3 text-xs text-warning-strong">
          <p className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              Nenhuma carta com o gatilho <strong>{GATILHO}</strong> está ativa para este evento.
              Cadastre ou ative uma carta no catálogo de cartas para liberar a premiação.
            </span>
          </p>
          {canManageCatalog ? (
            <AppLink
              href={tenantPath(tenantSlug, '/administracao/cartas')}
              className="rounded-md border border-warning/40 bg-card px-3 py-1.5 font-medium text-foreground transition hover:bg-muted"
            >
              Configurar cartas →
            </AppLink>
          ) : null}
        </div>
      ) : null}

      {/* ── Ranking + Ação de concessão dentro do cartão padrão ─────────── */}
      <div className="space-y-6 rounded-xl border border-border bg-card p-6 shadow-sm">
        <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-4">
          <div className="space-y-0.5">
            <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
              <Trophy className="size-4 text-primary" aria-hidden />
              Ranking de pareceres concluídos
            </h2>
            <p className="text-xs text-muted-foreground">
              Os primeiros colocados destacados em verde receberão a carta ao confirmar o
              reconhecimento abaixo.
            </p>
          </div>
          {ranking.length > 10 ? (
            <span className="text-xs text-muted-foreground">
              Exibindo top 10 de {ranking.length}
            </span>
          ) : null}
        </header>

        {ranking.length === 0 ? (
          <div
            className="space-y-3 rounded-lg border border-dashed border-border bg-surface-low/50 p-6 text-center"
            data-testid="reviewer-ranking-empty"
          >
            <p className="text-sm font-medium text-foreground">
              Nenhum parecer concluído neste evento ainda.
            </p>
            <p className="mx-auto max-w-md text-xs text-muted-foreground">
              Assim que os avaliadores concluírem pareceres das submissões deste evento, o ranking
              aparecerá automaticamente aqui.
            </p>
            <div>
              {opensCommittee ? (
                <AppLink
                  href={tenantPath(tenantSlug, '/comite')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted"
                >
                  Acompanhar pareceres no Comitê científico →
                </AppLink>
              ) : null}
            </div>
          </div>
        ) : (
          <ol className="space-y-2" data-testid="reviewer-ranking">
            {ranking.slice(0, 10).map((row, index) => {
              const selectedForAward = hasCards && decision.ok && index < willAward;
              return (
                <li
                  key={row.reviewerId}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-sm transition ${
                    selectedForAward
                      ? 'border-success/40 bg-success-soft/40'
                      : 'border-border bg-background/60'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`inline-flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums ${
                        index === 0
                          ? 'bg-primary text-primary-foreground'
                          : 'border border-border bg-card text-muted-foreground'
                      }`}
                    >
                      {index + 1}º
                    </span>
                    <span className="truncate font-medium text-foreground">{row.reviewerName}</span>
                    {selectedForAward ? (
                      <span className="rounded border border-success/40 bg-success-soft px-2 py-0.5 text-xs font-medium text-success-strong">
                        Receberá carta
                      </span>
                    ) : null}
                  </span>
                  <span className="code-data text-xs text-muted-foreground">
                    {row.completedReviews}{' '}
                    {row.completedReviews === 1 ? 'parecer' : 'pareceres'}
                  </span>
                </li>
              );
            })}
          </ol>
        )}

        {reason ? <p className="text-xs text-muted-foreground">{reason}</p> : null}

        {canAward ? (
          <form action={action} className="space-y-3 border-t border-border pt-5">
            <input type="hidden" name="tenantSlug" value={tenantSlug} />
            <input type="hidden" name="eventId" value={eventId} />

            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-xs font-medium text-foreground">
                <span>Quantos revisores reconhecer</span>
                <input
                  type="number"
                  name="top"
                  min={1}
                  max={MAX_REVIEWER_AWARDS}
                  value={top}
                  onChange={(event) => setTop(Number(event.target.value))}
                  data-testid="reviewer-award-top"
                  aria-label="Quantos revisores reconhecer"
                  className="w-20 rounded-md border border-border bg-background px-2.5 py-1.5 text-sm tabular-nums"
                />
              </label>

              <span className="text-xs text-muted-foreground">
                {decision.ok
                  ? willAward === 1
                    ? 'Será premiado o 1º colocado do ranking.'
                    : `Serão premiados ${willAward} revisores (do 1º ao ${willAward}º).`
                  : decision.message}
              </span>
            </div>

            {capped ? (
              <p className="text-xs text-warning-strong" data-testid="reviewer-award-capped">
                {concordarPt(`O ranking tem ${ranking.length} revisor(es): o pedido foi ajustado para ${willAward}.`)}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-3">
              <SubmitButton
                disabled={ranking.length === 0 || !hasCards || !decision.ok}
                label={
                  willAward > 1 ? `Reconhecer os ${willAward} primeiros` : 'Reconhecer destaque'
                }
              />

              {state ? (
                <p
                  role={state.ok ? 'status' : 'alert'}
                  data-testid="reviewer-award-feedback"
                  className={`flex items-center gap-1.5 text-xs font-medium ${
                    state.ok ? 'text-success-strong' : 'text-destructive'
                  }`}
                >
                  {state.ok ? (
                    <CheckCircle2 className="size-4 shrink-0" aria-hidden />
                  ) : (
                    <AlertCircle className="size-4 shrink-0" aria-hidden />
                  )}
                  {state.message}
                </p>
              ) : null}
            </div>
          </form>
        ) : (
          <p className="border-t border-border pt-4 text-xs text-muted-foreground">
            Você não tem permissão para conceder cartas nesta instituição.
          </p>
        )}
      </div>
    </section>
  );
}
