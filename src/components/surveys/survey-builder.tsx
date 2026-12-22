'use client';

import { useState, useTransition, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  Award,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';

import type { SurveyActionState } from '@/app/actions/survey-actions';
import type { EventSurveyAdminData } from '@/lib/surveys/survey-service';
import {
  MAX_SURVEY_QUESTIONS,
  NPS_ZONE_META,
  SURVEY_CERTIFICATE_GATES,
  SURVEY_CERTIFICATE_GATE_META,
  SURVEY_QUESTION_TYPES,
  SURVEY_QUESTION_TYPE_LABELS,
  SURVEY_STATUSES,
  SURVEY_STATUS_META,
  defaultSurveyQuestions,
  type SurveyCertificateGate,
  type SurveyQuestion,
  type SurveyQuestionType,
  type SurveyStatus,
} from '@/domain/surveys/survey-rules';
import {
  AppLink,
  Badge,
  Button,
  CopyButton,
  Field, fieldAria,
  Input,
  Select,
  Textarea,
} from '@/components/ui';
import { concordarPt } from '@/domain/shared/text-rules';

/**
 * Construtor administrativo da Pesquisa de Satisfação Pós-Evento (FASE 153).
 *
 * Usa envio controlado (`onSubmit` + `FormData` montado do estado React vivo)
 * para evitar o `form.reset()` automático do React 19.
 */
export function SurveyBuilder({
  tenantSlug,
  publicUrl,
  publicPath,
  data,
  action,
}: {
  tenantSlug: string;
  publicUrl: string;
  publicPath: string;
  data: EventSurveyAdminData;
  action: (prev: SurveyActionState | null, formData: FormData) => Promise<SurveyActionState>;
}) {
  const router = useRouter();
  const [state, setState] = useState<SurveyActionState | null>(null);
  const [isSaving, startSaving] = useTransition();

  const [title, setTitle] = useState(data.survey.title);
  const [description, setDescription] = useState(data.survey.description);
  const [status, setStatus] = useState<SurveyStatus>(data.survey.status);
  const [anonymousResponses, setAnonymousResponses] = useState(data.survey.anonymousResponses);
  const [certificateGate, setCertificateGate] = useState<SurveyCertificateGate>(
    data.survey.certificateGate,
  );
  const [xpReward, setXpReward] = useState<number>(data.survey.xpReward);
  const [questions, setQuestions] = useState<SurveyQuestion[]>(data.survey.questions);

  const statusMeta = SURVEY_STATUS_META[status];
  const npsZoneMeta = data.metrics.npsZone ? NPS_ZONE_META[data.metrics.npsZone] : null;

  function handleSaveSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData();
    formData.set('tenantSlug', tenantSlug);
    formData.set('eventId', data.event.id);
    formData.set('title', title);
    formData.set('description', description);
    formData.set('status', status);
    formData.set('anonymousResponses', String(anonymousResponses));
    formData.set('certificateGate', certificateGate);
    formData.set('xpReward', String(xpReward));
    formData.set('questionsJson', JSON.stringify(questions));

    startSaving(async () => {
      const next = await action(state, formData);
      setState(next);
      if (next.ok) router.refresh();
    });
  }

  function addQuestion() {
    if (questions.length >= MAX_SURVEY_QUESTIONS) return;
    setQuestions((prev) => [
      ...prev,
      {
        id: `pergunta-${prev.length + 1}`,
        label: 'Nova pergunta de avaliação',
        type: 'RATING_5',
        required: false,
        options: [],
      },
    ]);
  }

  function updateQuestion(index: number, patch: Partial<SurveyQuestion>) {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== index) return q;
        const next = { ...q, ...patch };
        if (
          (next.type === 'SINGLE_CHOICE' || next.type === 'MULTI_CHOICE') &&
          next.options.length < 2
        ) {
          next.options = ['Opção 1', 'Opção 2'];
        }
        return next;
      }),
    );
  }

  return (
    <form onSubmit={handleSaveSubmit} className="space-y-6" data-testid="survey-builder-form">
      {/* ── KPIs rápidos de adesão e NPS ────────────────────────────────────── */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">Respostas recebidas</p>
          <p
            className="mt-1 text-2xl font-bold text-foreground tabular-nums"
            data-testid="survey-total-responses"
          >
            {data.metrics.totalResponses}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {data.metrics.responseRatePercent !== null
              ? concordarPt(`${data.metrics.responseRatePercent.toLocaleString('pt-BR')}% de ${data.metrics.eligibleCount} inscrito(s)`)
              : concordarPt(`${data.metrics.eligibleCount} inscrito(s) elegível(is)`)}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">NPS do evento</p>
          <p
            className="mt-1 text-2xl font-bold text-foreground tabular-nums"
            data-testid="survey-nps-score"
          >
            {data.metrics.npsScore !== null
              ? `${data.metrics.npsScore > 0 ? '+' : ''}${data.metrics.npsScore}`
              : '—'}
          </p>
          <div className="mt-1">
            {npsZoneMeta ? (
              <Badge tone={npsZoneMeta.tone} size="sm">
                {npsZoneMeta.label}
              </Badge>
            ) : (
              <span className="text-xs text-muted-foreground">Aguardando respostas</span>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">Avaliação geral</p>
          <p className="mt-1 text-2xl font-bold text-foreground tabular-nums">
            {data.metrics.averageOverallRating !== null
              ? `${data.metrics.averageOverallRating.toLocaleString('pt-BR')} / 5`
              : '—'}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">Média em estrelas</p>
        </div>

        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">Promotores × Detratores</p>
          <p className="mt-1 text-lg font-semibold text-foreground tabular-nums">
            {data.metrics.promoters} / {data.metrics.passives} / {data.metrics.detractors}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">Promotores · Neutros · Detratores</p>
        </div>
      </div>

      {/* ── Barra de status, link e salvamento ──────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-center gap-3">
          <Badge tone={statusMeta.tone} size="sm" withDot data-testid="survey-status-badge">
            {statusMeta.label}
          </Badge>
          <Select
            aria-label="Situação da pesquisa"
            value={status}
            onChange={(e) => setStatus(e.target.value as SurveyStatus)}
            className="h-9 w-auto text-xs"
            data-testid="survey-status-select"
          >
            {SURVEY_STATUSES.map((st) => (
              <option key={st} value={st}>
                {SURVEY_STATUS_META[st].label}
              </option>
            ))}
          </Select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <CopyButton value={publicUrl} label="Copiar link" />
          <AppLink
            href={publicPath}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="survey-open-public"
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted"
          >
            <ExternalLink className="size-3.5" aria-hidden />
            Ver formulário
          </AppLink>
          <Button type="submit" size="sm" disabled={isSaving} data-testid="survey-save">
            {isSaving ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : (
              <Save className="size-3.5" aria-hidden />
            )}
            {isSaving ? 'Salvando…' : 'Salvar pesquisa'}
          </Button>
        </div>
      </div>

      {state ? (
        <div
          role={state.ok ? 'status' : 'alert'}
          data-testid="survey-save-feedback"
          className={`flex items-start gap-2 rounded-lg border border-border bg-card p-3 text-sm ${
            state.ok ? 'text-success-strong' : 'text-destructive'
          }`}
        >
          {state.ok ? (
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
          ) : (
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          )}
          <p className="font-medium">{state.message}</p>
        </div>
      ) : null}

      {/* ── Configuração geral, Certificado & Gamificação ──────────────────── */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="space-y-4 rounded-xl border border-border bg-card p-5 lg:col-span-6">
          <h2 className="text-sm font-semibold text-foreground">Identidade e privacidade</h2>

          <Field name="survey-title" label="Título da pesquisa">
            <Input {...fieldAria('survey-title')}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              data-testid="survey-title-input"
            />
          </Field>

          <Field name="survey-description" label="Mensagem de boas-vindas">
            <Textarea {...fieldAria('survey-description')}
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              name="survey-xp"
              label="Recompensa em XP"
              hint="0 desativa. Incentivo imediato pela gamificação."
            >
              <Input {...fieldAria('survey-xp', { hint: true })}
                type="number"
                min={0}
                max={500}
                step={5}
                value={xpReward}
                onChange={(e) => setXpReward(Number(e.target.value) || 0)}
                data-testid="survey-xp-input"
              />
            </Field>

            <div className="flex flex-col justify-center rounded-lg border border-border bg-background/60 p-3">
              <label className="flex cursor-pointer items-start gap-2 text-xs font-medium text-foreground">
                <input
                  type="checkbox"
                  checked={anonymousResponses}
                  onChange={(e) => setAnonymousResponses(e.target.checked)}
                  className="mt-0.5 accent-brand"
                />
                <span>
                  <span className="inline-flex items-center gap-1 font-semibold">
                    <ShieldCheck className="size-3.5 text-success-strong" aria-hidden />
                    Respostas anônimas
                  </span>
                  <span className="mt-0.5 block font-normal text-muted-foreground">
                    Oculta nome e e-mail dos respondentes nos resultados e no CSV.
                  </span>
                </span>
              </label>
            </div>
          </div>
        </section>

        <section className="space-y-3 rounded-xl border border-border bg-card p-5 lg:col-span-6">
          <div className="flex items-center gap-2">
            <Award className="size-4 text-brand" aria-hidden />
            <h2 className="text-sm font-semibold text-foreground">Integração com certificados</h2>
          </div>

          <div className="space-y-2.5">
            {SURVEY_CERTIFICATE_GATES.map((gate) => {
              const meta = SURVEY_CERTIFICATE_GATE_META[gate];
              const selected = certificateGate === gate;
              return (
                <label
                  key={gate}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 transition ${
                    selected
                      ? 'border-brand bg-primary-soft/40'
                      : 'border-border bg-background hover:bg-muted/40'
                  }`}
                >
                  <input
                    type="radio"
                    name="certificateGateRadio"
                    value={gate}
                    checked={selected}
                    onChange={() => setCertificateGate(gate)}
                    data-testid={`survey-gate-${gate.toLowerCase()}`}
                    className="mt-0.5 accent-brand"
                  />
                  <span className="space-y-0.5">
                    <span className="block text-xs font-semibold text-foreground">{meta.label}</span>
                    <span className="block text-xs text-muted-foreground">{meta.description}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </section>
      </div>

      {/* ── Perguntas fixas + Construtor de perguntas extras ────────────────── */}
      <section className="space-y-4 rounded-xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              Perguntas do formulário ({questions.length}/{MAX_SURVEY_QUESTIONS})
            </h2>
            <p className="text-xs text-muted-foreground">
              NPS (0 a 10), Avaliação geral (1 a 5 estrelas), &ldquo;Onde acertamos?&rdquo; e
              &ldquo;O que podemos melhorar?&rdquo; já são incluídos automaticamente.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setQuestions(defaultSurveyQuestions())}
            >
              <RotateCcw className="size-3.5" aria-hidden />
              Restaurar modelo padrão
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={questions.length >= MAX_SURVEY_QUESTIONS}
              onClick={addQuestion}
              data-testid="survey-add-question"
            >
              <Plus className="size-3.5" aria-hidden />
              Adicionar pergunta
            </Button>
          </div>
        </div>

        <div className="rounded-lg border border-dashed border-border bg-background/50 p-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
            <Sparkles className="size-3.5 text-brand" aria-hidden />
            Blocos fixos do painel analítico:
          </span>{' '}
          Nota NPS (0–10) · Avaliação geral (1–5 estrelas) · O que você mais gostou · O que pode
          melhorar.
        </div>

        <div className="space-y-3">
          {questions.map((question, idx) => (
            <div
              key={`${question.id}-${idx}`}
              className="space-y-3 rounded-lg border border-border bg-background p-3.5"
            >
              <div className="grid gap-3 md:grid-cols-12">
                <div className="md:col-span-6">
                  <Field name={`q-label-${idx}`} label={`Pergunta ${idx + 1}`}>
                    <Input {...fieldAria(`q-label-${idx}`)}
                      value={question.label}
                      onChange={(e) => updateQuestion(idx, { label: e.target.value })}
                    />
                  </Field>
                </div>

                <div className="md:col-span-4">
                  <Field name={`q-type-${idx}`} label="Tipo de resposta">
                    <Select {...fieldAria(`q-type-${idx}`)}
                      value={question.type}
                      onChange={(e) =>
                        updateQuestion(idx, { type: e.target.value as SurveyQuestionType })
                      }
                    >
                      {SURVEY_QUESTION_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {SURVEY_QUESTION_TYPE_LABELS[t]}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>

                <div className="flex items-end justify-between gap-2 md:col-span-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 pb-2 text-xs">
                    <input
                      type="checkbox"
                      checked={question.required}
                      onChange={(e) => updateQuestion(idx, { required: e.target.checked })}
                      className="accent-brand"
                    />
                    Obrigatória
                  </label>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    aria-label="Remover pergunta"
                    onClick={() => setQuestions((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    <Trash2 className="size-3.5" aria-hidden />
                  </Button>
                </div>
              </div>

              {question.type === 'SINGLE_CHOICE' || question.type === 'MULTI_CHOICE' ? (
                <Field
                  name={`q-opts-${idx}`}
                  label="Opções (uma por linha)"
                  hint="Mínimo de 2 opções."
                >
                  <Textarea {...fieldAria(`q-opts-${idx}`, { hint: true })}
                    rows={3}
                    value={question.options.join('\n')}
                    onChange={(e) =>
                      updateQuestion(idx, {
                        options: e.target.value
                          .split('\n')
                          .map((line) => line.trim())
                          .filter(Boolean),
                      })
                    }
                  />
                </Field>
              ) : null}
            </div>
          ))}
        </div>
      </section>
    </form>
  );
}
