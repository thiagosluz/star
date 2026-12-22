'use client';

import { useActionState, useEffect, useRef, useState, useTransition } from 'react';
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, Plus, Save } from 'lucide-react';

import type { AdminActionState } from '@/app/actions/admin-actions';
import { AppLink, Checkbox, Input, Select, Textarea, SubmitButton as UiSubmitButton, type SubmitButtonProps } from '@/components/ui';
import { useUnsavedChanges } from '@/hooks/use-unsaved-changes';

/**
 * Moldura do campo do painel: rótulo envolvente + dica.
 *
 * Sem `htmlFor`/`id` de propósito — ver a nota em `Field`.
 */
function AdminFieldShell({
  label,
  hint,
  notice,
  children,
}: {
  label: string;
  hint?: string;
  notice?: string | null;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1.5 text-sm font-medium text-foreground">
      <span>{label}</span>
      {notice ? (
        <span
          className="block text-xs font-normal text-muted-foreground"
          data-testid="field-notice"
        >
          {notice}
        </span>
      ) : null}
      {children}
      {hint ? <span className="block text-xs font-normal text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  Formulário do painel administrativo
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE UM COMPONENTE GENÉRICO, E NÃO UM POR ENTIDADE
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Evento, sala, atividade, trilha, carta e missão têm o MESMO comportamento de
 *  formulário: enviar, mostrar "salvando", exibir o resultado (sucesso OU os
 *  motivos da recusa) e revalidar a página. Seis componentes quase idênticos
 *  divergiriam no primeiro ajuste — e a divergência apareceria como um formulário
 *  que não mostra o erro.
 *
 *  Os CAMPOS vêm como filhos (renderizados no servidor): o componente cuida do
 *  ciclo de envio, não do conteúdo.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
function SubmitButton({
  label,
  name,
  value,
  pendingOverride = false,
  variant = 'primary',
}: {
  label: string;
  name?: string;
  value?: string;
  pendingOverride?: boolean;
  variant?: SubmitButtonProps['variant'];
}) {
  return (
    <UiSubmitButton
      label={label}
      name={name}
      value={value}
      pendingLabel="Salvando…"
      pendingOverride={pendingOverride}
      icon={<Save className="size-4" aria-hidden />}
      data-testid="admin-submit"
      variant={variant}
      className="h-auto rounded-md px-4 py-2 transition hover:opacity-90 disabled:opacity-60"
    />
  );
}

export function AdminForm({
  action,
  submitLabel,
  submitVariant,
  submitName,
  submitValue,
  secondarySubmit,
  testId,
  children,
  compact = false,
  backHref,
  backLabel,
  nextStep,
  warnUnsaved,
  resetOnSuccess = true,
  stickySubmit = false,
}: {
  action: (prev: AdminActionState | null, formData: FormData) => Promise<AdminActionState>;
  submitLabel: string;
  /** `outline` quando a tela já tem a ação principal dela (FASE 201 · ADR-728). */
  submitVariant?: SubmitButtonProps['variant'];
  /** Nome e valor enviados quando o botão primário é acionado (`submitter` no `FormData`). */
  submitName?: string;
  submitValue?: string;
  /** Botão secundário opcional (ex.: "Salvar e adicionar outra") enviado com `submitter`. */
  secondarySubmit?: { label: string; name?: string; value?: string; testId?: string };
  testId: string;
  children: React.ReactNode;
  /** Formulários de edição ficam fechados por padrão (ver `<details>` nas páginas). */
  compact?: boolean;
  /**
   * Destino de retorno exibido no banner de confirmação pós-salvamento nas rotas
   * dedicadas `/novo`, `/nova` e `/editar`.
   */
  backHref?: string;
  backLabel?: string;
  /**
   * Próximo passo primário pós-criação derivado de `state.data[dataKey]` (FASE 145 · ADR-544).
   * Ex.: após criar um evento, oferecer "Configurar evento →" direto para `/administracao/eventos/<id>`.
   */
  nextStep?: { dataKey: string; hrefPrefix: string; label: string };
  /** Ativa proteção contra perda de alterações não salvas (padrão: ativo nas rotas dedicadas com `backHref`). */
  warnUnsaved?: boolean;
  /**
   * Limpa o formulário após `{ ok: true }` (padrão `true` para cadastros). Em formulários
   * de EDIÇÃO com campos controlados (`<Select>`), passe `false` para não resetar os
   * valores após salvar.
   */
  resetOnSuccess?: boolean;
  /**
   * Salvar (e a resposta) presos ao rodapé da janela, para formulário longo. Supõe o
   * formulário dentro de um cartão com `p-6` — a barra encosta nas bordas dele. No celular
   * ela para acima da navegação inferior (56 px) e desce quando ela some, ao editar (F201).
   */
  stickySubmit?: boolean;
}) {
  const [dirty, setDirty] = useState(false);
  const [isTransitionPending, startTransition] = useTransition();
  // Passa `action` direto para `useActionState` preservar os campos `$ACTION_*` no HTML SSR
  // (progressive enhancement sem JavaScript).
  const [state, formAction, actionPending] = useActionState<AdminActionState | null, FormData>(
    action,
    null,
  );
  const [lastSavedState, setLastSavedState] = useState<AdminActionState | null>(null);
  if (state?.ok && state !== lastSavedState) {
    setLastSavedState(state);
    setDirty(false);
  }
  const formRef = useRef<HTMLFormElement | null>(null);
  const feedbackRef = useRef<HTMLDivElement | null>(null);
  const nextStepId =
    state?.ok && nextStep && typeof state.data?.[nextStep.dataKey] === 'string'
      ? (state.data[nextStep.dataKey] as string)
      : null;
  const nextStepHref = nextStep && nextStepId ? `${nextStep.hrefPrefix}${nextStepId}` : null;

  // Desarma também durante submissão/redirecionamento para evitar falso alerta de saída.
  useUnsavedChanges(Boolean(warnUnsaved ?? backHref) && dirty && !(actionPending || isTransitionPending));

  useEffect(() => {
    if (!state) return;

    // Preserva todos os campos preenchidos em erro `{ ok: false }` (evita o reset nativo
    // do React 19 via submit interceptado) e limpa/ressincroniza apenas no sucesso.
    if (state.ok && resetOnSuccess) {
      formRef.current?.reset();
    }

    feedbackRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  }, [state, resetOnSuccess]);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
    const formData = new FormData(event.currentTarget, submitter ?? undefined);
    startTransition(() => {
      formAction(formData);
    });
  }

  /** O salvar e a resposta — soltos no fim do formulário, ou presos ao rodapé da janela. */
  const footer = (
    <>
      {secondarySubmit ? (
        <div className="flex flex-wrap items-center gap-2">
          <SubmitButton
            label={submitLabel}
            name={submitName}
            value={submitValue}
            pendingOverride={actionPending || isTransitionPending}
            variant={submitVariant}
          />
          <UiSubmitButton
            label={secondarySubmit.label}
            name={secondarySubmit.name}
            value={secondarySubmit.value}
            pendingLabel="Salvando…"
            pendingOverride={actionPending || isTransitionPending}
            variant="outline"
            icon={<Plus className="size-4" aria-hidden />}
            data-testid={secondarySubmit.testId ?? 'admin-submit-secondary'}
            className="h-auto rounded-md px-4 py-2 transition hover:opacity-90 disabled:opacity-60"
          />
        </div>
      ) : (
        <SubmitButton
          label={submitLabel}
          name={submitName}
          value={submitValue}
          pendingOverride={actionPending || isTransitionPending}
          variant={submitVariant}
        />
      )}

      {state ? (
        <div
          ref={feedbackRef}
          role={state.ok ? 'status' : 'alert'}
          data-testid={`${testId}-feedback`}
          className={`space-y-2 rounded-lg border border-border bg-card p-3.5 text-sm shadow-xs ${
            state.ok ? 'text-success-strong' : 'text-destructive'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-center gap-1.5 font-medium">
              {state.ok ? (
                <CheckCircle2 className="size-4 shrink-0" aria-hidden />
              ) : (
                <AlertCircle className="size-4 shrink-0" aria-hidden />
              )}
              {state.message}
            </p>

            {state.ok && (nextStepHref || backHref) ? (
              <div className="flex flex-wrap items-center gap-2">
                {nextStepHref && nextStep ? (
                  <AppLink
                    href={nextStepHref}
                    data-testid={`${testId}-next-link`}
                    className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground shadow-xs transition hover:bg-primary/90"
                  >
                    {nextStep.label}
                    <ArrowRight className="size-3.5" aria-hidden />
                  </AppLink>
                ) : null}
                {backHref ? (
                  <AppLink
                    href={backHref}
                    data-testid={`${testId}-back-link`}
                    className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-low px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted"
                  >
                    <ArrowLeft className="size-3.5" aria-hidden />
                    {backLabel ?? 'Ver na listagem'}
                  </AppLink>
                ) : null}
              </div>
            ) : null}
          </div>

          {state.details?.length ? (
            <ul className="ml-5 list-disc text-xs">
              {state.details.map((detail) => (
                <li key={detail}>{detail}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </>
  );

  return (
    <form
      ref={formRef}
      action={formAction}
      onSubmit={handleSubmit}
      onInput={() => setDirty(true)}
      onChange={() => setDirty(true)}
      className={compact ? 'space-y-3' : 'space-y-4'}
      data-testid={testId}
      data-dirty={dirty ? 'true' : undefined}
    >
      {children}

      {stickySubmit ? (
        <div
          data-sticky-submit
          className="sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-10 lg:bottom-0 -mx-6 -mb-6 space-y-3 rounded-b-xl border-t border-border bg-card px-6 py-4"
        >
          {footer}
        </div>
      ) : (
        footer
      )}
    </form>
  );
}

/**
 * Campo de texto do painel — agora sobre os primitivos do SISTEMA (FASE 11B).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE A ASSINATURA FOI MANTIDA, E POR QUE NÃO HÁ `id`
 * ─────────────────────────────────────────────────────────────────────────────
 *  Estes três componentes existiam desde a FASE 7 com marcação e classes próprias
 *  (`rounded-md border bg-background px-3 py-2`), enquanto a FASE 11A criou o
 *  `Field` do sistema. Eram dois "campos" no mesmo produto: alturas diferentes,
 *  foco diferente e nenhum `aria-describedby`.
 *
 *  A unificação poderia reescrever as cinco páginas do painel… ou fazer o
 *  componente antigo USAR os controles do sistema. A segunda opção entrega o mesmo
 *  resultado visual e de acessibilidade sem tocar em telas já testadas.
 *
 *  A diferença para o `Field` do sistema é uma só: **aqui o rótulo é envolvente e
 *  não há `htmlFor`/`id`**. Motivo concreto: o painel tem vários formulários na
 *  MESMA página (criar sala, criar atividade, criar trilha) e eles repetem nomes de
 *  campo como `capacity`. Com `id={name}`, o documento ficaria com ids duplicados e
 *  o `for` poderia apontar para o controle de OUTRO formulário — foi assim que o
 *  E2E da jornada da FASE 7 quebrou (`getByLabel('Capacidade')` dentro do formulário
 *  de sala não encontrava o controle). Rótulo envolvente nomeia o controle sem
 *  depender de identificador único.
 *
 *  Para telas NOVAS, use `Field`/`fieldAria` do sistema (ids únicos por página).
 */
export function Field({
  label,
  name,
  type = 'text',
  defaultValue,
  value,
  onChange,
  required = false,
  placeholder,
  hint,
  notice,
  min,
  max,
  step,
  list,
}: {
  label: string;
  name: string;
  type?: string;
  defaultValue?: string | number | null;
  value?: string | number;
  onChange?: React.ChangeEventHandler<HTMLInputElement>;
  required?: boolean;
  placeholder?: string;
  hint?: string;
  /**
   * A frase que explica POR QUE o campo está na tela (FASE 68).
   *
   * Existe para o campo do endereço da sala online: ele aparece quando a modalidade é
   * Online/Híbrido **ou** quando já existe endereço gravado, e neste segundo caso o
   * organizador precisa entender por que um campo de sala online está num evento
   * presencial — e que o valor ainda vale. Renderizado no SERVIDOR, como o resto do
   * formulário: sem JavaScript envolvido, a decisão de mostrar/esconder o campo é do
   * servidor e não há estado de cliente para divergir dele.
   *
   * Vem ANTES do controle, ao contrário da `hint`: o aviso é sobre a PRESENÇA do
   * campo (a pergunta "por que isto está aqui?" precede a leitura), enquanto a dica é
   * sobre o que digitar nele.
   */
  notice?: string | null;
  min?: number | string;
  max?: number | string;
  step?: number | string;
  /** `id` de um `<datalist>` com sugestões — o campo continua livre (FASE 178). */
  list?: string;
}) {
  return (
    <AdminFieldShell label={label} hint={hint} notice={notice}>
      <Input
        name={name}
        aria-label={label}
        type={type}
        {...(value !== undefined ? { value } : { defaultValue: defaultValue ?? undefined })}
        onChange={onChange}
        required={required}
        placeholder={placeholder}
        min={min}
        max={max}
        step={step}
        list={list}
      />
    </AdminFieldShell>
  );
}

/**
 * Texto de várias linhas. Existe porque `<input>` DESCARTA a quebra de linha: os
 * benefícios da cota ("um por linha") viravam uma linha só ao editar e salvar.
 */
export function TextareaField({
  label,
  name,
  defaultValue,
  placeholder,
  hint,
  rows = 4,
  maxLength,
  onChange,
}: {
  label: string;
  name: string;
  defaultValue?: string | null;
  placeholder?: string;
  hint?: string;
  rows?: number;
  maxLength?: number;
  onChange?: React.ChangeEventHandler<HTMLTextAreaElement>;
}) {
  return (
    <AdminFieldShell label={label} hint={hint}>
      <Textarea
        name={name}
        aria-label={label}
        defaultValue={defaultValue ?? undefined}
        placeholder={placeholder}
        rows={rows}
        maxLength={maxLength}
        onChange={onChange}
      />
    </AdminFieldShell>
  );
}

/** Seleção com opções fixas (enums do domínio). */
export function SelectField({
  label,
  name,
  options,
  defaultValue,
  value,
  onChange,
  hint,
}: {
  label: string;
  name: string;
  options: readonly { value: string; label: string }[];
  defaultValue?: string | null;
  value?: string;
  onChange?: React.ChangeEventHandler<HTMLSelectElement>;
  hint?: string;
}) {
  return (
    <AdminFieldShell label={label} hint={hint}>
      <Select
        name={name}
        aria-label={label}
        {...(value !== undefined ? { value } : { defaultValue: defaultValue ?? undefined })}
        onChange={onChange}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
    </AdminFieldShell>
  );
}

/** Caixa de seleção (booleanos do domínio). */
export function CheckboxField({
  label,
  name,
  defaultChecked = false,
  hint,
  value,
  disabled = false,
}: {
  label: string;
  name: string;
  defaultChecked?: boolean;
  hint?: string;
  /**
   * Valor enviado quando marcado (FASE 44).
   *
   * Sem ele, um grupo de checkboxes com o MESMO nome manda apenas "on" — e o servidor
   * não sabe QUAL item foi escolhido. É o que a escolha de eventos do perfil público
   * precisa: N caixas, um nome só, N identificadores.
   */
  value?: string;
  /**
   * Trava a caixa sem tirá-la da tela (FASE 73).
   *
   * Existe para o resultado FINAL da chamada: a lista publicada continua visível e
   * marcada, mas não é editável enquanto o resultado está travado. Uma caixa
   * DESABILITADA não é enviada pelo formulário — quem precisa do valor no POST põe um
   * campo oculto ao lado (ver `call-result-card.tsx`).
   */
  disabled?: boolean;
}) {
  return (
    <label className="flex items-start gap-2.5 text-sm">
      <Checkbox
        name={name}
        value={value}
        defaultChecked={defaultChecked}
        disabled={disabled}
        className="mt-0.5"
      />
      <span className="min-w-0">
        <span className="font-medium text-foreground">{label}</span>
        {hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}
      </span>
    </label>
  );
}
