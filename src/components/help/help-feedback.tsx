'use client';

import { useActionState } from 'react';
import { CheckCircle2, ThumbsDown, ThumbsUp } from 'lucide-react';

import {
  sendHelpFeedbackAction,
  sendHelpReasonAction,
  type HelpFeedbackState,
  type HelpReasonState,
} from '@/app/actions/help-actions';
import { HELP_NOT_HELPFUL_REASONS } from '@/domain/help/help-rules';
import { PUBLIC_FORM_LIMIT_MESSAGE } from '@/domain/platform/public-form-limit-rules';
import { buttonClasses } from '@/components/ui';

const INITIAL: HelpFeedbackState = { status: 'idle', vote: null };
const INITIAL_REASON: HelpReasonState = { status: 'idle' };

/**
 * A pergunta do fim do artigo. Com `useActionState` o formulário funciona antes da
 * hidratação (e sem JavaScript): o envio é um POST comum e a resposta volta no estado.
 */
export function HelpFeedback({ slug }: { slug: string }) {
  const [state, action, pending] = useActionState(sendHelpFeedbackAction, INITIAL);

  if (state.status === 'recorded') {
    return (
      <div className="rounded-lg border border-border bg-surface-low p-4 text-sm" role="status" data-testid="help-feedback-thanks">
        <p className="inline-flex items-center gap-2 font-medium text-foreground">
          <CheckCircle2 className="size-4 text-success-strong" aria-hidden />
          Obrigado pela resposta.
        </p>
        <p className="mt-1 text-muted-foreground">
          {state.vote === 'nao'
            ? 'Vamos usar isso para melhorar este guia. Se a dúvida continuar, procure quem administra a sua instituição.'
            : 'Ela mostra quais guias estão funcionando.'}
        </p>
        {state.vote === 'nao' ? <HelpReasonForm slug={slug} /> : null}
      </div>
    );
  }

  return (
    <form action={action} className="rounded-lg border border-border bg-surface-low p-4" data-testid="help-feedback">
      <input type="hidden" name="artigo" value={slug} />
      <fieldset className="flex flex-wrap items-center gap-3" disabled={pending}>
        <legend className="mb-3 w-full font-medium text-foreground sm:mb-0 sm:w-auto sm:pr-2">Isto ajudou?</legend>
        <button type="submit" name="voto" value="sim" className={buttonClasses({ variant: 'outline', size: 'sm' })} data-testid="help-feedback-yes">
          <ThumbsUp className="size-3.5" aria-hidden />
          Sim
        </button>
        <button type="submit" name="voto" value="nao" className={buttonClasses({ variant: 'outline', size: 'sm' })} data-testid="help-feedback-no">
          <ThumbsDown className="size-3.5" aria-hidden />
          Não
        </button>
      </fieldset>
      <p className="mt-3 text-xs text-muted-foreground">
        Guardamos só a contagem de respostas deste guia — não registramos quem respondeu.
      </p>
      {state.status === 'limited' ? (
        <p className="mt-2 text-sm text-destructive" role="alert">{PUBLIC_FORM_LIMIT_MESSAGE}</p>
      ) : state.status === 'failed' ? (
        <p className="mt-2 text-sm text-destructive" role="alert">Não conseguimos registrar agora. Tente de novo em instantes.</p>
      ) : null}
    </form>
  );
}

/**
 * O motivo do "Não" (complemento da F189): opcional, três respostas fechadas e nada de
 * texto livre — o que se guarda continua sendo só contagem (ADR-684). O voto já foi
 * contado; ignorar esta pergunta não desfaz nada.
 */
function HelpReasonForm({ slug }: { slug: string }) {
  const [state, action, pending] = useActionState(sendHelpReasonAction, INITIAL_REASON);

  if (state.status === 'recorded') {
    return (
      <p className="mt-3 text-muted-foreground" role="status" data-testid="help-reason-thanks">
        Anotado. Isso mostra o que corrigir neste guia.
      </p>
    );
  }

  return (
    <form action={action} className="mt-3 border-t border-border pt-3" data-testid="help-reason">
      <input type="hidden" name="artigo" value={slug} />
      <fieldset className="flex flex-wrap items-center gap-2" disabled={pending}>
        <legend className="mb-2 w-full text-foreground">O que faltou? (opcional)</legend>
        {HELP_NOT_HELPFUL_REASONS.map((reason) => (
          <button
            key={reason.key}
            type="submit"
            name="motivo"
            value={reason.key}
            className={buttonClasses({ variant: 'outline', size: 'sm' })}
            data-testid={`help-reason-${reason.key}`}
          >
            {reason.label}
          </button>
        ))}
      </fieldset>
      {state.status === 'limited' ? (
        <p className="mt-2 text-destructive" role="alert">{PUBLIC_FORM_LIMIT_MESSAGE}</p>
      ) : state.status === 'failed' ? (
        <p className="mt-2 text-destructive" role="alert">Não conseguimos registrar agora. Tente de novo em instantes.</p>
      ) : null}
    </form>
  );
}
