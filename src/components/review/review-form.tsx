'use client';

import { useActionState, useEffect, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { useRouter } from 'next/navigation';
import { AlertCircle, ArrowLeft, CheckCircle2, Send, ShieldCheck } from 'lucide-react';

import type { ActionState } from '@/app/actions/review-actions';
import type { RubricCriterion } from '@/domain/review/review-rules';
import { formatRecommendationLabel, formatScorePtBr } from '@/domain/review/review-ux-rules';
import { tenantPath } from '@/domain/tenancy/resolution';
import { AppLink } from '@/components/ui';
import { useUnsavedChanges } from '@/hooks/use-unsaved-changes';

const RECOMMENDATIONS = [
  { value: 'ACCEPT', label: 'Aceitar' },
  { value: 'MINOR_REVISION', label: 'Aceitar com revisões menores' },
  { value: 'MAJOR_REVISION', label: 'Revisões maiores' },
  { value: 'REJECT', label: 'Rejeitar' },
] as const;

const inputClass =
  'w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none transition focus:ring-2 focus:ring-ring/40';

export interface SubmittedReviewSummary {
  weightedScore: number | null;
  recommendation: string | null;
  scores: Record<string, number>;
  feedbackToAuthor: string | null;
  confidentialComments: string | null;
}

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
    >
      <Send className="size-4" aria-hidden />
      {pending ? 'Enviando…' : 'Enviar parecer'}
    </button>
  );
}

/**
 * Formulário de parecer (evoluído na FASE 140 · ADR-538).
 *
 * - Trata `state?.ok` imediatamente com feedback claro, rolagem ao topo e
 *   `router.refresh()` para sincronizar o cabeçalho (`Parecer enviado`);
 * - Exibe o resumo completo do parecer enviado (nota ponderada, recomendação,
 *   notas por critério e comentários) quando `alreadySubmitted` ou `state?.ok`.
 */
export function ReviewForm({
  tenantSlug,
  submissionId,
  rubric,
  action,
  alreadySubmitted,
  submittedReview = null,
}: {
  tenantSlug: string;
  submissionId: string;
  rubric: readonly RubricCriterion[];
  action: (prev: ActionState | null, formData: FormData) => Promise<ActionState>;
  alreadySubmitted: boolean;
  submittedReview?: SubmittedReviewSummary | null;
}) {
  const router = useRouter();
  const [state, formAction] = useActionState<ActionState | null, FormData>(action, null);
  const [scores, setScores] = useState<Record<string, number>>({});
  // Campos controlados: o React 19 reseta inputs não controlados após action mesmo em erro
  const [recommendation, setRecommendation] = useState('');
  const [feedbackToAuthor, setFeedbackToAuthor] = useState('');
  const [confidentialComments, setConfidentialComments] = useState('');

  useEffect(() => {
    if (state?.ok) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      router.refresh();
    }
  }, [state?.ok, router]);

  const isDirty =
    Object.keys(scores).length > 0 ||
    recommendation !== '' ||
    feedbackToAuthor.trim().length > 0 ||
    confidentialComments.trim().length > 0;

  useUnsavedChanges(isDirty && !state?.ok && !alreadySubmitted);

  if (alreadySubmitted || state?.ok) {
    const serverWeighted =
      state?.ok && state.data && typeof (state.data as { weightedScore?: unknown }).weightedScore === 'number'
        ? (state.data as { weightedScore: number }).weightedScore
        : null;

    const summary: SubmittedReviewSummary = submittedReview ?? {
      weightedScore: serverWeighted,
      recommendation: recommendation || null,
      scores,
      feedbackToAuthor: feedbackToAuthor.trim() || null,
      confidentialComments: confidentialComments.trim() || null,
    };

    return (
      <div
        role="status"
        className="space-y-4 rounded-lg border border-success/40 bg-card p-5"
        data-testid="review-already-submitted"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="flex items-center gap-2 text-sm font-semibold text-success-strong">
              <CheckCircle2 className="size-4 shrink-0" aria-hidden />
              {state?.ok ? state.message : 'Você já enviou o parecer desta submissão.'}
            </p>
            <p className="text-xs text-muted-foreground">
              Seu parecer foi registrado e já está disponível para decisão do comitê científico.
            </p>
          </div>

          <AppLink
            href={tenantPath(tenantSlug, '/revisoes')}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted"
          >
            <ArrowLeft className="size-3.5" aria-hidden />
            Voltar para Minhas revisões
          </AppLink>
        </div>

        {summary.weightedScore !== null || summary.recommendation ? (
          <div className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-surface-low/60 px-3.5 py-2.5 text-xs">
            {summary.weightedScore !== null ? (
              <span>
                Nota ponderada:{' '}
                <strong className="text-sm tabular-nums text-foreground">
                  {formatScorePtBr(summary.weightedScore)} / 100
                </strong>
              </span>
            ) : null}
            {summary.recommendation ? (
              <span>
                Recomendação:{' '}
                <strong className="text-foreground">
                  {formatRecommendationLabel(summary.recommendation)}
                </strong>
              </span>
            ) : null}
          </div>
        ) : null}

        {Object.keys(summary.scores).length > 0 ? (
          <dl className="grid gap-1.5 text-xs sm:grid-cols-2">
            {rubric.map((criterion) => (
              <div
                key={criterion.key}
                className="flex items-center justify-between gap-2 rounded border border-border/70 px-2.5 py-1.5"
              >
                <dt className="text-muted-foreground">{criterion.label}</dt>
                <dd className="font-medium tabular-nums text-foreground">
                  {summary.scores[criterion.key] ?? '—'} / {criterion.maxScore}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}

        {summary.feedbackToAuthor ? (
          <div className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground">Comentários para o autor</p>
            <p className="whitespace-pre-line text-sm text-foreground">
              {summary.feedbackToAuthor}
            </p>
          </div>
        ) : null}

        {summary.confidentialComments ? (
          <div className="space-y-1 rounded border border-warning/30 bg-warning-soft p-3">
            <p className="flex items-center gap-1.5 text-xs font-medium text-warning-strong">
              <ShieldCheck className="size-3.5" aria-hidden />
              Comentários confidenciais ao comitê
            </p>
            <p className="whitespace-pre-line text-sm text-warning-strong">
              {summary.confidentialComments}
            </p>
          </div>
        ) : null}
      </div>
    );
  }

  /** Prévia da nota ponderada — mesma fórmula do servidor, apenas informativa. */
  const totalWeight = rubric.reduce((sum, criterion) => sum + criterion.weight, 0);
  const preview = rubric.every((criterion) => Number.isFinite(scores[criterion.key]))
    ? rubric.reduce((sum, criterion) => {
        const value = Math.min(scores[criterion.key] ?? 0, criterion.maxScore);
        return sum + (value / criterion.maxScore) * criterion.weight * (100 / totalWeight);
      }, 0)
    : null;

  return (
    <form action={formAction} className="space-y-6" data-testid="review-form">
      <input type="hidden" name="tenantSlug" value={tenantSlug} />
      <input type="hidden" name="submissionId" value={submissionId} />

      {state && !state.ok ? (
        <div
          role="alert"
          className="space-y-1 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          data-testid="review-error"
        >
          <p className="flex items-center gap-2 font-medium">
            <AlertCircle className="size-4" aria-hidden />
            {state.message}
          </p>
          {state.details?.length ? (
            <ul className="ml-6 list-disc text-xs">
              {state.details.map((detail) => (
                <li key={detail}>{detail}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {/* ── Notas por critério ────────────────────────────────────────────── */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-medium">Avaliação por critério</h3>
          <span
            className="text-xs text-muted-foreground tabular-nums"
            data-testid="review-progress"
          >
            {rubric.filter((criterion) => Number.isFinite(scores[criterion.key])).length} de{' '}
            {rubric.length} critérios avaliados
          </span>
        </div>

        {rubric.map((criterion) => {
          const isEvaluated = Number.isFinite(scores[criterion.key]);
          return (
            <div key={criterion.key} className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-3">
                <label htmlFor={`score_${criterion.key}`} className="text-sm">
                  {criterion.label}
                  <span className="ml-1 text-xs text-muted-foreground">
                    (peso {criterion.weight})
                  </span>
                </label>
                <span
                  className={`text-xs tabular-nums ${
                    isEvaluated ? 'font-medium text-success-strong' : 'text-warning-strong'
                  }`}
                >
                  <span data-testid={`score-value-${criterion.key}`}>
                    {scores[criterion.key] ?? '—'}
                  </span>{' '}
                  / {criterion.maxScore}
                  {!isEvaluated ? ' · arraste para pontuar' : ''}
                </span>
              </div>

              {criterion.description ? (
                <p className="text-xs text-muted-foreground">{criterion.description}</p>
              ) : null}

              <input
                id={`score_${criterion.key}`}
                name={`score_${criterion.key}`}
                type="range"
                min={0}
                max={criterion.maxScore}
                step={0.5}
                required
                value={scores[criterion.key] ?? Math.round(criterion.maxScore / 2)}
                onPointerDown={() => {
                  if (!Number.isFinite(scores[criterion.key])) {
                    setScores((previous) => ({
                      ...previous,
                      [criterion.key]: Math.round(criterion.maxScore / 2),
                    }));
                  }
                }}
                onChange={(event) =>
                  setScores((previous) => ({
                    ...previous,
                    [criterion.key]: Number(event.target.value),
                  }))
                }
                className="w-full"
              />
            </div>
          );
        })}

        {preview !== null ? (
          <p className="text-sm text-muted-foreground">
            Nota ponderada estimada:{' '}
            <span className="font-semibold tabular-nums text-foreground">
              {formatScorePtBr(preview)}
            </span>{' '}
            / 100
            <span className="ml-2 text-xs">
              (o servidor recalcula no envio)
            </span>
          </p>
        ) : null}
      </section>

      {/* ── Recomendação ──────────────────────────────────────────────────── */}
      <section className="space-y-2">
        <label htmlFor="recommendation" className="text-sm font-medium">
          Recomendação
        </label>
        <select
          id="recommendation"
          name="recommendation"
          required
          className={inputClass}
          value={recommendation}
          onChange={(event) => setRecommendation(event.target.value)}
        >
          <option value="" disabled>
            Selecione…
          </option>
          {RECOMMENDATIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </section>

      {/* ── Comentários ───────────────────────────────────────────────────── */}
      <section className="space-y-2">
        <label htmlFor="feedbackToAuthor" className="text-sm font-medium">
          Comentários para o autor
        </label>
        <textarea
          id="feedbackToAuthor"
          name="feedbackToAuthor"
          rows={5}
          maxLength={8000}
          className={inputClass}
          value={feedbackToAuthor}
          onChange={(event) => setFeedbackToAuthor(event.target.value)}
          placeholder="Pontos fortes, fragilidades e sugestões de melhoria. Estes comentários são devolvidos ao autor."
        />
      </section>

      <section className="space-y-2">
        <label htmlFor="confidentialComments" className="text-sm font-medium">
          Comentários confidenciais ao comitê{' '}
          <span className="font-normal text-muted-foreground">(opcional)</span>
        </label>
        <textarea
          id="confidentialComments"
          name="confidentialComments"
          rows={3}
          maxLength={8000}
          className={inputClass}
          value={confidentialComments}
          onChange={(event) => setConfidentialComments(event.target.value)}
          placeholder="Observações que não devem ser vistas pelo autor."
        />
        <p className="text-xs text-muted-foreground">
          Estes comentários não são exibidos ao autor em nenhuma hipótese.
        </p>
      </section>

      <SubmitButton />
    </form>
  );
}
