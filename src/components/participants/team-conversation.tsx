'use client';

import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import { CheckCircle2, ChevronRight, RotateCcw, Send } from 'lucide-react';

import type { ParticipantActionState } from '@/app/actions/participant-actions';
import type { ConversationState } from '@/domain/communication/message-thread-rules';
import { Badge, type BadgeTone } from '@/components/ui';

export interface TeamConversationView {
  id: string;
  subject: string;
  eventTitle: string | null;
  massSend: boolean;
  state: ConversationState;
  /** O que o selo não diz: quando, por quem, até quando ("em 05/12 por Ana"). */
  stateDetail: string;
  /** A data da última mensagem — aparece no resumo da conversa recolhida. */
  lastMessageLabel: string;
  awaitsTeam: boolean;
  canReply: boolean;
  messages: {
    id: string;
    fromTeam: boolean;
    authorLabel: string;
    sentAtLabel: string;
    body: string;
    /** "lida pela pessoa", "e-mail entregue"… — só o que se sabe. */
    meta: string | null;
    isNew: boolean;
  }[];
}

type Action = (prev: ParticipantActionState | null, formData: FormData) => Promise<ParticipantActionState>;

const STATE_TONE: Readonly<Record<ConversationState, BadgeTone>> = {
  OPEN: 'info',
  RESOLVED: 'success',
  IDLE: 'neutral',
  NO_REPLIES: 'neutral',
};

const STATE_SHORT: Readonly<Record<ConversationState, string>> = {
  OPEN: 'Aberta',
  RESOLVED: 'Resolvida',
  IDLE: 'Encerrada',
  NO_REPLIES: 'Aviso',
};

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  A CONVERSA NA FICHA — o que a pessoa escreveu, e a resposta da equipe
 *
 *  A ficha mostrava "respondeu · 2 respostas" e nada mais: a equipe sabia que havia
 *  resposta e não tinha como lê-la. Aqui a conversa aparece inteira, em bolhas (a
 *  organização de um lado, a pessoa do outro), com o que é NOVO destacado, o campo de
 *  resposta e o gesto de resolver. Tudo é formulário de Server Action: funciona sem
 *  JavaScript.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export function TeamConversation({
  conversation,
  tenantSlug,
  participantId,
  replyAction,
  resolveAction,
}: {
  conversation: TeamConversationView;
  tenantSlug: string;
  participantId: string;
  replyAction: Action;
  resolveAction: Action;
}) {
  const [replyState, replyFormAction] = useActionState<ParticipantActionState | null, FormData>(replyAction, null);
  const [resolveState, resolveFormAction] = useActionState<ParticipantActionState | null, FormData>(
    resolveAction,
    null,
  );
  const feedback = resolveState ?? replyState;

  /**
   * Conversa que pede algo (aberta ou aguardando a equipe) chega EXPANDIDA; a
   * encerrada chega recolhida numa linha — duas conversas resolvidas, abertas por
   * inteiro, empurravam eventos e certificados para baixo da dobra. O alvo do link
   * (`#conversa-<id>`) mora DENTRO do conteúdo: o navegador abre o `<details>`
   * sozinho quando o alvo está lá dentro (sem JavaScript).
   */
  const expanded = conversation.awaitsTeam || conversation.state === 'OPEN';
  const last = conversation.messages[conversation.messages.length - 1];

  return (
    <li
      className={`rounded-xl border bg-card ${conversation.awaitsTeam ? 'border-primary/50' : 'border-border'}`}
      data-testid={`conversation-${conversation.id}`}
      data-state={conversation.state}
      data-awaits-team={conversation.awaitsTeam ? '1' : '0'}
    >
      <details open={expanded} className="group/conversa">
        <summary className="flex cursor-pointer list-none items-start gap-2 p-4 [&::-webkit-details-marker]:hidden">
          <ChevronRight
            className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform group-open/conversa:rotate-90"
            aria-hidden
          />
          <div className="min-w-0 flex-1 space-y-1">
            <p className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{conversation.subject}</span>
              <Badge tone={STATE_TONE[conversation.state]} size="sm">
                {STATE_SHORT[conversation.state]}
              </Badge>
              {conversation.awaitsTeam ? (
                <Badge tone="warning" size="sm" withDot data-testid={`conversation-awaits-${conversation.id}`}>
                  aguardando sua resposta
                </Badge>
              ) : null}
            </p>
            <p className="text-xs text-muted-foreground" data-testid={`conversation-state-${conversation.id}`}>
              {[conversation.stateDetail, conversation.eventTitle, conversation.massSend ? 'enviado em massa' : null]
                .filter(Boolean)
                .join(' · ')}
            </p>
            {last ? (
              <p className="truncate text-sm text-muted-foreground group-open/conversa:hidden">
                <span className="font-medium text-foreground">{last.authorLabel}:</span> {last.body}
              </p>
            ) : null}
          </div>
          <span className="shrink-0 text-xs text-muted-foreground group-open/conversa:hidden">
            {conversation.lastMessageLabel}
          </span>
        </summary>

        <div id={`conversa-${conversation.id}`} className="scroll-mt-24 space-y-3 px-4 pb-4">
          <ol className="space-y-2" data-testid={`conversation-messages-${conversation.id}`}>
            {conversation.messages.map((message) => (
              <li
                key={message.id}
                className={`flex ${message.fromTeam ? 'justify-end' : 'justify-start'}`}
                data-testid={`conversation-message-${message.id}`}
                data-from={message.fromTeam ? 'team' : 'person'}
              >
                <div
                  className={`max-w-[85%] space-y-1 rounded-lg px-3 py-2 text-sm ${
                    message.fromTeam ? 'bg-primary/10' : 'border border-border bg-muted/40'
                  }`}
                >
                  <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">{message.authorLabel}</span>{' '}
                    <span>· {message.sentAtLabel}</span>
                    {message.isNew ? (
                      <Badge tone="info" size="sm">
                        nova
                      </Badge>
                    ) : null}
                  </p>
                  <p className="whitespace-pre-line">{message.body}</p>
                  {message.meta ? <p className="text-xs text-muted-foreground">{message.meta}</p> : null}
                </div>
              </li>
            ))}
          </ol>

          <div className="flex flex-wrap items-start justify-between gap-3">
            {conversation.canReply ? (
              <details
                open={conversation.awaitsTeam}
                className="min-w-0 flex-1"
                data-testid={`conversation-reply-${conversation.id}`}
              >
                <summary className="cursor-pointer text-sm font-medium text-primary-text hover:underline">Responder</summary>
                <form action={replyFormAction} className="space-y-2 pt-2">
                  <input type="hidden" name="tenantSlug" value={tenantSlug} />
                  <input type="hidden" name="messageId" value={conversation.id} />
                  <input type="hidden" name="participantId" value={participantId} />
                  <label htmlFor={`team-reply-${conversation.id}`} className="sr-only">
                    Resposta para a pessoa
                  </label>
                  <textarea
                    key={replyState?.ok ? replyState.message : 'rascunho'}
                    id={`team-reply-${conversation.id}`}
                    name="body"
                    rows={3}
                    maxLength={2000}
                    required
                    placeholder="Escreva a resposta. Ela aparece na caixa da pessoa e vai por e-mail."
                    data-testid={`conversation-reply-body-${conversation.id}`}
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                  />
                  <ReplyButton testId={`conversation-reply-submit-${conversation.id}`} />
                </form>
              </details>
            ) : (
              <span />
            )}

            {conversation.state === 'NO_REPLIES' ? null : (
              <form action={resolveFormAction}>
                <input type="hidden" name="tenantSlug" value={tenantSlug} />
                <input type="hidden" name="messageId" value={conversation.id} />
                <input type="hidden" name="participantId" value={participantId} />
                <input type="hidden" name="resolved" value={conversation.state === 'RESOLVED' ? 'off' : 'on'} />
                {conversation.state === 'RESOLVED' ? (
                  <ResolveButton testId={`conversation-reopen-${conversation.id}`} reopen />
                ) : (
                  <ResolveButton testId={`conversation-resolve-${conversation.id}`} />
                )}
              </form>
            )}
          </div>

          {feedback?.message ? (
            <p
              role={feedback.ok ? 'status' : 'alert'}
              className={`text-xs ${feedback.ok ? 'text-success-strong' : 'text-destructive'}`}
              data-testid={`conversation-feedback-${conversation.id}`}
            >
              {feedback.message}
            </p>
          ) : null}
        </div>
      </details>
    </li>
  );
}

function ResolveButton({ testId, reopen = false }: { testId: string; reopen?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      data-testid={testId}
      className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs font-medium transition hover:bg-muted disabled:opacity-60"
    >
      {reopen ? <RotateCcw className="size-3.5" aria-hidden /> : <CheckCircle2 className="size-3.5" aria-hidden />}
      {pending ? 'Salvando…' : reopen ? 'Reabrir conversa' : 'Marcar como resolvida'}
    </button>
  );
}

function ReplyButton({ testId }: { testId: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      data-testid={testId}
      className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition hover:bg-primary-hover disabled:opacity-60"
    >
      <Send className="size-3.5" aria-hidden />
      {pending ? 'Enviando…' : 'Enviar resposta'}
    </button>
  );
}
