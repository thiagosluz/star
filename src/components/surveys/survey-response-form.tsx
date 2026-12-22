'use client';

import { useState, useTransition, type FormEvent } from 'react';
import {
  AlertCircle,
  Award,
  CheckCircle2,
  Loader2,
  Send,
  ShieldCheck,
  Sparkles,
  Star,
} from 'lucide-react';

import type { SurveyActionState } from '@/app/actions/survey-actions';
import type { SurveyQuestion } from '@/domain/surveys/survey-rules';
import { tenantPath } from '@/domain/tenancy/resolution';
import { AppLink, Badge, Button, Field, fieldAria, Textarea } from '@/components/ui';
import { concordarPt } from '@/domain/shared/text-rules';

/**
 * Formulário de resposta da Pesquisa de Satisfação Pós-Evento (FASE 153).
 *
 * Mobile-first, rápido (< 1 min): NPS 0–10 clicável, estrelas 1–5, perguntas
 * configuradas pela organização e campos abertos de acertos/melhorias.
 */
export function SurveyResponseForm({
  tenantSlug,
  eventSlug,
  anonymousResponses,
  xpReward,
  questions,
  action,
}: {
  tenantSlug: string;
  eventSlug: string;
  anonymousResponses: boolean;
  xpReward: number;
  questions: SurveyQuestion[];
  action: (prev: SurveyActionState | null, formData: FormData) => Promise<SurveyActionState>;
}) {
  const [state, setState] = useState<SurveyActionState | null>(null);
  const [isPending, startTransition] = useTransition();

  const [npsScore, setNpsScore] = useState<number | null>(null);
  const [overallRating, setOverallRating] = useState<number | null>(null);
  const [answers, setAnswers] = useState<Record<string, number | string | string[]>>({});
  const [highlightsText, setHighlightsText] = useState('');
  const [improvementsText, setImprovementsText] = useState('');

  const certificatesHref = tenantPath(tenantSlug, '/certificados');

  function toggleMultiOption(questionId: string, option: string) {
    setAnswers((prev) => {
      const current = Array.isArray(prev[questionId]) ? (prev[questionId] as string[]) : [];
      const exists = current.includes(option);
      return {
        ...prev,
        [questionId]: exists ? current.filter((item) => item !== option) : [...current, option],
      };
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (npsScore === null || overallRating === null) {
      setState({
        ok: false,
        code: 'INVALID_INPUT',
        message: 'Selecione a nota de 0 a 10 e a avaliação geral em estrelas antes de enviar.',
      });
      return;
    }

    const formData = new FormData();
    formData.set('tenantSlug', tenantSlug);
    formData.set('eventSlug', eventSlug);
    formData.set('npsScore', String(npsScore));
    formData.set('overallRating', String(overallRating));
    formData.set('answersJson', JSON.stringify(answers));
    formData.set('highlightsText', highlightsText);
    formData.set('improvementsText', improvementsText);

    startTransition(async () => {
      const res = await action(state, formData);
      setState(res);
    });
  }

  if (state?.ok) {
    return (
      <div
        className="space-y-4 rounded-xl border border-success/40 bg-card p-6 text-center"
        role="status"
        data-testid="survey-submit-success"
      >
        <CheckCircle2 className="mx-auto size-10 text-success-strong" aria-hidden />
        <h2 className="text-lg font-semibold text-foreground">Feedback enviado com sucesso!</h2>
        <p className="text-sm text-muted-foreground">{state.message}</p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <AppLink
            href={certificatesHref}
            data-testid="survey-go-certificates"
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:opacity-90"
          >
            <Award className="size-4" aria-hidden />
            Ir para meus certificados
          </AppLink>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6" data-testid="survey-response-form">
      <div className="flex flex-wrap items-center gap-2">
        {anonymousResponses ? (
          <Badge tone="success" size="sm">
            <ShieldCheck className="mr-1 size-3" aria-hidden />
            Resposta anônima para a organização
          </Badge>
        ) : null}
        {xpReward > 0 ? (
          <Badge tone="primary" size="sm">
            <Sparkles className="mr-1 size-3" aria-hidden />
            +{xpReward} XP ao concluir
          </Badge>
        ) : null}
      </div>

      {/* ── 1. NPS 0 a 10 ──────────────────────────────────────────────────── */}
      <section className="space-y-3 rounded-xl border border-border bg-card p-5">
        <div>
          <p className="text-sm font-semibold text-foreground">
            1. De 0 a 10, o quanto você recomendaria este evento a um amigo ou colega? *
          </p>
          <p className="text-xs text-muted-foreground">0 = Não recomendaria · 10 = Com certeza</p>
        </div>
        <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-11">
          {Array.from({ length: 11 }, (_, score) => {
            const active = npsScore === score;
            return (
              <button
                key={score}
                type="button"
                data-testid={`survey-nps-${score}`}
                aria-pressed={active}
                onClick={() => setNpsScore(score)}
                className={`rounded-lg border py-2.5 text-sm font-semibold tabular-nums transition ${
                  active
                    ? 'border-brand bg-primary text-primary-foreground shadow-xs'
                    : 'border-border bg-background text-foreground hover:bg-muted'
                }`}
              >
                {score}
              </button>
            );
          })}
        </div>
      </section>

      {/* ── 2. Avaliação geral em estrelas ──────────────────────────────────── */}
      <section className="space-y-3 rounded-xl border border-border bg-card p-5">
        <p className="text-sm font-semibold text-foreground">
          2. Como você avalia sua experiência geral no evento? *
        </p>
        <div className="flex flex-wrap gap-2">
          {[1, 2, 3, 4, 5].map((star) => {
            const active = overallRating !== null && star <= overallRating;
            return (
              <button
                key={star}
                type="button"
                data-testid={`survey-overall-${star}`}
                aria-label={concordarPt(`${star} estrela(s)`)}
                aria-pressed={overallRating === star}
                onClick={() => setOverallRating(star)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-sm font-medium transition ${
                  active
                    ? 'border-brand bg-primary-soft/50 text-foreground'
                    : 'border-border bg-background text-muted-foreground hover:bg-muted'
                }`}
              >
                <Star
                  className={`size-4 ${active ? 'fill-current text-warning-strong' : ''}`}
                  aria-hidden
                />
                {star}
              </button>
            );
          })}
        </div>
      </section>

      {/* ── 3. Perguntas configuradas pela organização ──────────────────────── */}
      {questions.length > 0 ? (
        <section className="space-y-5 rounded-xl border border-border bg-card p-5">
          <h2 className="text-sm font-semibold text-foreground">Avaliação por critério</h2>

          {questions.map((question) => {
            const currentVal = answers[question.id];
            return (
              <div key={question.id} className="space-y-2 border-t border-border pt-4 first:border-t-0 first:pt-0">
                <p className="text-sm font-medium text-foreground">
                  {question.label}
                  {question.required ? ' *' : ''}
                </p>

                {question.type === 'RATING_5' ? (
                  <div className="flex flex-wrap gap-1.5">
                    {[1, 2, 3, 4, 5].map((n) => {
                      const selected = currentVal === n;
                      return (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setAnswers((prev) => ({ ...prev, [question.id]: n }))}
                          className={`rounded-md border px-3 py-1.5 text-xs font-medium transition ${
                            selected
                              ? 'border-brand bg-primary text-primary-foreground'
                              : 'border-border bg-background text-foreground hover:bg-muted'
                          }`}
                        >
                          {n} ★
                        </button>
                      );
                    })}
                  </div>
                ) : null}

                {question.type === 'SINGLE_CHOICE' ? (
                  <div className="space-y-1.5">
                    {question.options.map((opt) => (
                      <label
                        key={opt}
                        className="flex cursor-pointer items-center gap-2 text-xs text-foreground"
                      >
                        <input
                          type="radio"
                          name={`ans-${question.id}`}
                          checked={currentVal === opt}
                          onChange={() => setAnswers((prev) => ({ ...prev, [question.id]: opt }))}
                          className="accent-brand"
                        />
                        {opt}
                      </label>
                    ))}
                  </div>
                ) : null}

                {question.type === 'MULTI_CHOICE' ? (
                  <div className="space-y-1.5">
                    {question.options.map((opt) => (
                      <label
                        key={opt}
                        className="flex cursor-pointer items-center gap-2 text-xs text-foreground"
                      >
                        <input
                          type="checkbox"
                          checked={Array.isArray(currentVal) && currentVal.includes(opt)}
                          onChange={() => toggleMultiOption(question.id, opt)}
                          className="accent-brand"
                        />
                        {opt}
                      </label>
                    ))}
                  </div>
                ) : null}

                {question.type === 'TEXT' ? (
                  <Textarea
                    aria-label={question.label}
                    rows={2}
                    value={typeof currentVal === 'string' ? currentVal : ''}
                    onChange={(e) =>
                      setAnswers((prev) => ({ ...prev, [question.id]: e.target.value }))
                    }
                    placeholder="Escreva sua resposta…"
                  />
                ) : null}
              </div>
            );
          })}
        </section>
      ) : null}

      {/* ── 4. Onde acertamos × O que melhorar ──────────────────────────────── */}
      <section className="space-y-4 rounded-xl border border-border bg-card p-5">
        <Field
          name="highlightsText"
          label="O que você mais gostou no evento? (Onde acertamos)"
          hint="Opcional — ajuda a equipe a manter o que funcionou bem."
        >
          <Textarea {...fieldAria('highlightsText', { hint: true })}
            rows={3}
            value={highlightsText}
            onChange={(e) => setHighlightsText(e.target.value)}
            placeholder="Ex.: qualidade dos palestrantes, organização do credenciamento, networking…"
            data-testid="survey-highlights"
          />
        </Field>

        <Field
          name="improvementsText"
          label="O que podemos melhorar na próxima edição?"
          hint="Opcional — sua crítica sincera é muito bem-vinda."
        >
          <Textarea {...fieldAria('improvementsText', { hint: true })}
            rows={3}
            value={improvementsText}
            onChange={(e) => setImprovementsText(e.target.value)}
            placeholder="Ex.: tempo para perguntas, acústica da sala, intervalos…"
            data-testid="survey-improvements"
          />
        </Field>
      </section>

      {state && !state.ok ? (
        <div
          role="alert"
          data-testid="survey-submit-error"
          className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-card p-3 text-sm text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p className="font-medium">{state.message}</p>
        </div>
      ) : null}

      <Button type="submit" disabled={isPending} data-testid="survey-submit">
        {isPending ? (
          <Loader2 className="size-4 animate-spin" aria-hidden />
        ) : (
          <Send className="size-4" aria-hidden />
        )}
        {isPending ? 'Enviando resposta…' : 'Enviar pesquisa de satisfação'}
      </Button>
    </form>
  );
}
