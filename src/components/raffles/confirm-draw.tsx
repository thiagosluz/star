'use client';

import { useRef } from 'react';
import { useFormStatus } from 'react-dom';
import { Dices, Loader2 } from 'lucide-react';

/**
 * ─── APURAR É DEFINITIVO, ENTÃO HÁ UM SEGUNDO CLIQUE (FASE 195 · ADR-696) ────────────
 * A apuração grava o hash e revela a semente: não existe "sortear de novo". O primeiro
 * botão só abre o resumo do que vai acontecer; quem apura é o segundo.
 *
 * É um `<details>`, não um diálogo de JavaScript: o resumo abre sem script, e o botão
 * de confirmar é um `submit` comum do formulário que o envolve (o `formAction` decide
 * qual ação roda, como nos outros botões da tela).
 */
function ConfirmButton({
  label,
  testId,
  formAction,
}: {
  label: string;
  testId: string;
  formAction?: (formData: FormData) => void;
}) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      formAction={formAction}
      disabled={pending}
      data-testid={testId}
      className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
    >
      {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Dices className="size-4" aria-hidden />}
      {pending ? 'Sorteando…' : label}
    </button>
  );
}

export function ConfirmDraw({
  label,
  text,
  testId,
  formAction,
  compact = false,
}: {
  /** O texto do primeiro botão ("Sortear agora", "Sortear a rodada 2"). */
  label: string;
  /** O resumo do que a apuração vai fazer — com o "não dá para sortear de novo". */
  text: string;
  /** O botão que APURA leva este id; o que abre o resumo leva `<id>-open`. */
  testId: string;
  formAction?: (formData: FormData) => void;
  compact?: boolean;
}) {
  const ref = useRef<HTMLDetailsElement>(null);

  return (
    <details ref={ref} className="group/confirm w-full" data-testid={`${testId}-confirm`}>
      <summary
        data-testid={`${testId}-open`}
        className={`inline-flex cursor-pointer list-none items-center gap-2 rounded-md bg-primary font-medium text-primary-foreground transition hover:opacity-90 group-open/confirm:opacity-60 [&::-webkit-details-marker]:hidden ${
          compact ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-sm'
        }`}
      >
        <Dices className={compact ? 'size-3.5' : 'size-4'} aria-hidden />
        {label}
      </summary>

      <div
        role="group"
        aria-label="Confirmar a apuração"
        className="mt-3 space-y-3 rounded-lg border border-warning/60 bg-warning-soft p-3 text-sm"
      >
        <p className="text-warning-strong">{text}</p>
        <div className="flex flex-wrap items-center gap-3">
          <ConfirmButton label="Confirmar e sortear" testId={testId} formAction={formAction} />
          <button
            type="button"
            onClick={() => ref.current?.removeAttribute('open')}
            className="text-sm text-muted-foreground underline underline-offset-4"
          >
            Voltar
          </button>
        </div>
      </div>
    </details>
  );
}
