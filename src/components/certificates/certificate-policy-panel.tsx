'use client';

import { useActionState, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { AlertCircle, CheckCircle2, Loader2, Lock, ShieldCheck } from 'lucide-react';

import type { CertificateActionState } from '@/app/actions/certificate-actions';
import {
  CERTIFICATE_POLICY_LIMITS,
  policyPercent,
  type CertificatePolicy,
  type CertificatePolicyMode,
} from '@/domain/certificates/certificate-policy-rules';
import { formatWorkload } from '@/domain/certificates/certificate-rules';
import { Button, Field, Input, Select, fieldAria } from '@/components/ui';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  A REGRA DE PRESENÇA DO EVENTO — leitura para a equipe, edição para quem manda
 *  (FASE 86 · fatia 5)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O QUE ESTA SEÇÃO RESPONDE
 *  ─────────────────────────────────────────────────────────────────────────────
 *  "Por que esta pessoa recebeu (ou não) o certificado?" — com a régua EM VIGOR
 *  na frente de quem lê, e não escondida em um JSON. A leitura é de quem tem
 *  `certificate:issue` (a permissão da página); a edição é de quem tem
 *  `event:manage`, a mesma permissão que já governa os modelos do evento. Quem só
 *  lê vê a regra e o motivo de não poder mexer — controle escondido sem
 *  explicação vira chamado.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  `useActionState` SEM PERDER O FORMULÁRIO NATIVO
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O `<form action={formAction}>` continua sendo um formulário de verdade: com o
 *  JavaScript desligado o POST chega à Server Action e a tela é revalidada. Com
 *  JavaScript, a resposta aparece ao lado do botão sem recarregar. Os dois campos
 *  têm `label` ligado por `htmlFor`, `hint` com os limites e `aria-describedby`
 *  (via `fieldAria`), então o leitor de tela anuncia o intervalo aceito.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O QUE A TELA NÃO DEIXA ESCOLHER (e por que está escrito)
 *  ─────────────────────────────────────────────────────────────────────────────
 *  `requireCheckOut` e `aggregateBy` NÃO são campos: nesta versão o check-out é
 *  obrigatório e a soma é por atividade. Mostrar um checkbox que o servidor
 *  recusaria seria prometer uma escolha que não existe; a linha "fixo nesta
 *  versão" é a informação honesta.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export function CertificatePolicyPanel({
  tenantSlug,
  eventId,
  policy,
  problems,
  canManage,
  action,
}: {
  tenantSlug: string;
  eventId: string;
  policy: CertificatePolicy;
  /** Configuração gravada recusada pelo leitor — a tela mostra, não esconde. */
  problems: readonly string[];
  /** `event:manage` (instituição ou evento) — decide se o formulário existe. */
  canManage: boolean;
  action: (
    prev: CertificateActionState | null,
    formData: FormData,
  ) => Promise<CertificateActionState>;
}) {
  const [state, formAction] = useActionState<CertificateActionState | null, FormData>(action, null);
  const initialMode: CertificatePolicyMode =
    state?.values?.mode === 'ALL_REGISTERED' || state?.values?.mode === 'FREQUENCY'
      ? state.values.mode
      : policy.mode;
  const [selectedMode, setSelectedMode] = useState<CertificatePolicyMode>(initialMode);
  const [syncedPolicyMode, setSyncedPolicyMode] = useState<CertificatePolicyMode>(policy.mode);

  if (policy.mode !== syncedPolicyMode) {
    setSyncedPolicyMode(policy.mode);
    setSelectedMode(policy.mode);
  }

  /**
   * Chave derivada da política salva no servidor: ao concluir o `<form action>`,
   * o React 19 chama `form.reset()`, o que devolveria os radios/selects ao valor
   * da montagem inicial (fazendo o radio visualmente voltar para a opção anterior
   * mesmo após salvar). Remontar o `<form>` com a chave da nova política mantém
   * todos os campos sincronizados com o valor recém-salvo sem perder o feedback
   * do `useActionState` (que vive fora do `<form>`).
   */
  const policyFormKey = `${policy.mode}:${policy.minRatio}:${policy.minMinutes}:${policy.requireCheckOut}:${policy.aggregateBy}:${policy.defaultWorkloadMinutes}`;

  const defaultWorkloadHours = Number((policy.defaultWorkloadMinutes / 60).toFixed(2));

  return (
    <section
      className="space-y-4 rounded-xl border border-border bg-card p-5"
      aria-labelledby="certificate-policy-title"
      data-testid="certificate-policy"
    >
      <header className="space-y-1">
        <h2 id="certificate-policy-title" className="flex items-center gap-2 text-base font-semibold">
          <ShieldCheck className="size-4 text-primary" aria-hidden />
          Regra de presença do evento
        </h2>
        <p className="text-xs text-muted-foreground">
          É esta a régua que a prévia e a emissão aplicam para decidir quem recebe
          certificado. Mudar aqui não altera documento já emitido: cada certificado guarda a
          política do dia em que nasceu.
        </p>
      </header>

      {/*
        A política EM VIGOR vem do leitor tolerante do domínio. Se a configuração
        gravada estiver torta, o que aparece é o PADRÃO — e a lista de problemas
        abaixo diz exatamente o que foi recusado.
      */}
      <dl
        className="grid gap-3 rounded-lg border border-border bg-background/40 p-3 text-sm sm:grid-cols-2"
        data-testid="certificate-policy-current"
        data-mode={policy.mode}
        data-min-ratio={String(policy.minRatio)}
        data-min-minutes={String(policy.minMinutes)}
        data-require-checkout={String(policy.requireCheckOut)}
        data-aggregate-by={policy.aggregateBy}
        data-default-workload-minutes={String(policy.defaultWorkloadMinutes)}
      >
        {policy.mode === 'ALL_REGISTERED' ? (
          <>
            <div>
              <dt className="text-xs uppercase tracking-wide text-muted-foreground">Modo de emissão</dt>
              <dd className="font-medium">Todos os inscritos confirmados</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-muted-foreground">Carga horária padrão</dt>
              <dd className="font-medium">{formatWorkload(policy.defaultWorkloadMinutes)}</dd>
            </div>
          </>
        ) : (
          <>
            <div>
              <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                Percentual mínimo
              </dt>
              <dd className="font-medium">
                {policyPercent(policy.minRatio)} %{' '}
                {policy.aggregateBy === 'EVENT' ? 'da carga total do evento' : 'da carga da atividade'}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-muted-foreground">Piso em minutos</dt>
              <dd className="font-medium">{policy.minMinutes} min</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-muted-foreground">Check-out</dt>
              <dd className="font-medium">
                {policy.requireCheckOut ? 'Obrigatório' : 'Apenas check-in'}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-muted-foreground">Soma da presença</dt>
              <dd className="font-medium">
                {policy.aggregateBy === 'EVENT' ? 'Total no evento' : 'Por atividade'}
              </dd>
            </div>
          </>
        )}
      </dl>

      {problems.length > 0 ? (
        <div
          className="space-y-2 rounded-lg border border-destructive/40 bg-destructive-soft p-4"
          data-testid="certificate-policy-problems"
        >
          <p className="flex items-center gap-2 text-sm font-medium text-foreground">
            <AlertCircle className="size-4 shrink-0 text-destructive" aria-hidden />
            A política gravada está inválida — o padrão está em vigor
          </p>
          <ul className="ml-5 list-disc space-y-1 text-sm text-foreground">
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {canManage ? (
        <form
          key={policyFormKey}
          action={formAction}
          className="space-y-4"
          data-testid="certificate-policy-form"
        >
          <input type="hidden" name="tenantSlug" value={tenantSlug} />
          <input type="hidden" name="eventId" value={eventId} />

          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Critério de emissão para participantes
            </legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <label
                className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors ${
                  selectedMode === 'FREQUENCY'
                    ? 'border-brand bg-brand/5'
                    : 'border-border bg-background/40 hover:bg-muted/40'
                }`}
              >
                <input
                  type="radio"
                  name="mode"
                  value="FREQUENCY"
                  checked={selectedMode === 'FREQUENCY'}
                  onChange={() => setSelectedMode('FREQUENCY')}
                  className="mt-1 accent-brand"
                  data-testid="certificate-policy-mode-frequency"
                />
                <span className="space-y-0.5">
                  <span className="block text-sm font-medium text-foreground">
                    Por frequência mínima
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    Exige presença registrada atingindo o percentual e o piso configurados.
                  </span>
                </span>
              </label>

              <label
                className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors ${
                  selectedMode === 'ALL_REGISTERED'
                    ? 'border-brand bg-brand/5'
                    : 'border-border bg-background/40 hover:bg-muted/40'
                }`}
              >
                <input
                  type="radio"
                  name="mode"
                  value="ALL_REGISTERED"
                  checked={selectedMode === 'ALL_REGISTERED'}
                  onChange={() => setSelectedMode('ALL_REGISTERED')}
                  className="mt-1 accent-brand"
                  data-testid="certificate-policy-mode-all-registered"
                />
                <span className="space-y-0.5">
                  <span className="block text-sm font-medium text-foreground">
                    Todos os inscritos confirmados
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    Dispensa conferência de frequência e emite para todo inscrito confirmado.
                  </span>
                </span>
              </label>
            </div>
          </fieldset>

          {selectedMode === 'FREQUENCY' ? (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  name="minRatioPercent"
                  label="Percentual mínimo da carga (%)"
                  required
                  hint={`De ${policyPercent(CERTIFICATE_POLICY_LIMITS.minRatio.min)} a ${policyPercent(
                    CERTIFICATE_POLICY_LIMITS.minRatio.max,
                  )}. Abaixo disso a presença não conta — 0 % é recusado porque emitiria para quem não participou.`}
                >
                  <Input
                    {...fieldAria('minRatioPercent')}
                    type="number"
                    inputMode="numeric"
                    min={policyPercent(CERTIFICATE_POLICY_LIMITS.minRatio.min)}
                    max={policyPercent(CERTIFICATE_POLICY_LIMITS.minRatio.max)}
                    step={1}
                    defaultValue={state?.values?.minRatioPercent ?? policyPercent(policy.minRatio)}
                    required
                    data-testid="certificate-policy-min-ratio"
                  />
                </Field>

                <Field
                  name="minMinutes"
                  label="Piso em minutos"
                  required
                  hint={`De ${CERTIFICATE_POLICY_LIMITS.minMinutes.min} a ${CERTIFICATE_POLICY_LIMITS.minMinutes.max}. O mínimo nunca fica abaixo disto, mesmo quando a atividade não declara carga.`}
                >
                  <Input
                    {...fieldAria('minMinutes')}
                    type="number"
                    inputMode="numeric"
                    min={CERTIFICATE_POLICY_LIMITS.minMinutes.min}
                    max={CERTIFICATE_POLICY_LIMITS.minMinutes.max}
                    step={1}
                    defaultValue={state?.values?.minMinutes ?? policy.minMinutes}
                    required
                    data-testid="certificate-policy-min-minutes"
                  />
                </Field>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  name="requireCheckOut"
                  label="Check-out na atividade"
                  hint="Com apenas check-in, quem registrou entrada recebe a carga declarada da atividade mesmo sem marcar saída."
                >
                  <Select
                    {...fieldAria('requireCheckOut')}
                    defaultValue={
                      state?.values?.requireCheckOut ?? String(policy.requireCheckOut)
                    }
                    data-testid="certificate-policy-require-checkout"
                  >
                    <option value="true">Obrigatório (mede entrada e saída)</option>
                    <option value="false">Apenas check-in (dispensa saída)</option>
                  </Select>
                </Field>

                <Field
                  name="aggregateBy"
                  label="Soma da presença"
                  hint="Por atividade avalia cada sala separadamente; total no evento soma todas as horas do participante."
                >
                  <Select
                    {...fieldAria('aggregateBy')}
                    defaultValue={state?.values?.aggregateBy ?? policy.aggregateBy}
                    data-testid="certificate-policy-aggregate-by"
                  >
                    <option value="ACTIVITY">Por atividade</option>
                    <option value="EVENT">Total no evento</option>
                  </Select>
                </Field>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-border bg-background/40 p-4">
              <Field
                name="defaultWorkloadHours"
                label="Carga horária padrão (horas)"
                required
                hint="Aplicada aos inscritos confirmados que não tiverem presença medida em atividades (de 0,25 h a 100 h)."
              >
                <Input
                  {...fieldAria('defaultWorkloadHours')}
                  type="number"
                  inputMode="decimal"
                  min={0.25}
                  max={100}
                  step={0.25}
                  defaultValue={state?.values?.defaultWorkloadHours ?? defaultWorkloadHours}
                  required
                  data-testid="certificate-policy-default-workload"
                />
              </Field>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <SaveButton />

            {state && !state.ok ? (
              <div
                role="alert"
                data-testid="certificate-policy-feedback"
                className="text-xs text-destructive"
              >
                <p className="flex items-start gap-1.5 font-medium">
                  <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                  {state.message}
                </p>
                {state.details && state.details.length > 0 ? (
                  <ul className="ml-5 mt-1 list-disc space-y-0.5" data-testid="certificate-policy-details">
                    {state.details.map((detail) => (
                      <li key={detail}>{detail}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}

            {state?.ok ? (
              <p
                role="status"
                data-testid="certificate-policy-feedback"
                className="flex items-start gap-1.5 text-xs text-success-strong"
              >
                <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                {state.message}
              </p>
            ) : null}
          </div>
        </form>
      ) : (
        <p
          className="flex items-start gap-2 rounded-lg border border-border bg-background/40 p-3 text-xs text-muted-foreground"
          data-testid="certificate-policy-readonly"
        >
          <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          Você pode consultar a regra, mas não alterá-la: editar a política exige a permissão
          <code className="mx-1 rounded-xs bg-muted px-1 py-0.5">event:manage</code>
          neste evento.
        </p>
      )}
    </section>
  );
}

function SaveButton() {
  const { pending } = useFormStatus();

  return (
    <Button
      type="submit"
      size="sm"
      disabled={pending}
      data-testid="certificate-policy-save"
    >
      {pending ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
      {pending ? 'Salvando regra…' : 'Salvar regra de presença'}
    </Button>
  );
}
