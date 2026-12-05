'use client';

import { useActionState, useOptimistic } from 'react';
import { useFormStatus } from 'react-dom';
import { Check, MailOpen, Reply, Send } from 'lucide-react';

import type { ParticipantActionState } from '@/app/actions/participant-actions';
import { Badge } from '@/components/ui';

export interface InboxEntry {
  id: string;
  subject: string;
  body: string;
  sentAtLabel: string;
  readAtLabel: string | null;
  eventTitle: string | null;
  sentByName: string | null;
  /**
   * A conversa depois do recado: as respostas da pessoa (E45) e as da organização,
   * em ordem. `fromMe` decide o lado da bolha; `isNew` marca a resposta da
   * organização que a pessoa ainda não tinha visto.
   */
  replies: { id: string; body: string; sentAtLabel: string; authorName: string; fromMe: boolean; isNew: boolean }[];
  /** Recado OU resposta da organização ainda não lidos. */
  unread: boolean;
  /** Só a conversa ABERTA aceita resposta; as outras dizem por quê. */
  canReply: boolean;
  stateLabel: string;
}

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  Caixa de entrada do participante (FASE 32)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE CADA MENSAGEM TEM O PRÓPRIO FORMULÁRIO
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Marcar como lida é um fato por MENSAGEM, e o `messageId` viaja no formulário
 *  daquela mensagem — a action sempre recebe um id só. Um formulário único com
 *  vários botões exigiria estado no cliente para saber qual foi clicado, e o
 *  `updateMany` do serviço já resolve a posse no banco (`userId` da sessão): quem
 *  tentar marcar a mensagem de outra pessoa recebe `0` linhas, que é resposta de
 *  negócio — não erro.
 *
 *  O corpo aparece inteiro (não há "abrir": o recado é curto por construção, com
 *  teto de 2.000 caracteres no domínio).
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export function OwnInbox({
  entries,
  tenantSlug,
  action,
  replyAction,
}: {
  entries: readonly InboxEntry[];
  tenantSlug: string;
  action: (prev: ParticipantActionState | null, formData: FormData) => Promise<ParticipantActionState>;
  /** A ação da RESPOSTA (E45) — separada da de marcar como lida. */
  replyAction: (prev: ParticipantActionState | null, formData: FormData) => Promise<ParticipantActionState>;
}) {
  return (
    <ul className="space-y-3" data-testid="inbox-list">
      {entries.map((entry) => (
        <InboxEntryItem
          key={entry.id}
          entry={entry}
          tenantSlug={tenantSlug}
          action={action}
          replyAction={replyAction}
        />
      ))}
    </ul>
  );
}

type InboxReply = InboxEntry['replies'][number] & { pending?: boolean };

/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  O RECADO REAGE ANTES DA RESPOSTA (FASE 177 · ADR-621)
 * ─────────────────────────────────────────────────────────────────────────────
 *  Marcar como lida e responder aparecem na hora: a resposta entra na conversa
 *  marcada "enviando…" e o recado perde o destaque de não lido. Os dois estados são
 *  `useOptimistic`, alimentados DENTRO da ação do formulário — é ali que o React
 *  aceita o rascunho e de onde o descarta quando a escrita termina. Se o servidor
 *  recusar, a conversa volta a ser a do banco, a mensagem dele aparece e o texto
 *  da pessoa volta para a caixa (ela não perde o que escreveu).
 *
 *  O estado vive no RECADO, e não em cada formulário: a ação de marcar como lida
 *  esconde o próprio formulário no instante do clique, e o aviso de recusa precisa
 *  de um lugar que continue montado.
 */
function InboxEntryItem({
  entry,
  tenantSlug,
  action,
  replyAction,
}: {
  entry: InboxEntry;
  tenantSlug: string;
  action: (prev: ParticipantActionState | null, formData: FormData) => Promise<ParticipantActionState>;
  replyAction: (prev: ParticipantActionState | null, formData: FormData) => Promise<ParticipantActionState>;
}) {
  const [read, markReadOptimistically] = useOptimistic(!entry.unread, () => true);
  const [replies, addReplyOptimistically] = useOptimistic<InboxReply[], InboxReply>(
    entry.replies,
    (current, reply) => [...current, reply],
  );
  const [markState, markFormAction] = useActionState<ParticipantActionState | null, FormData>(
    async (prev, formData) => {
      markReadOptimistically(true);
      return action(prev, formData);
    },
    null,
  );

  return (
    <li
      id={`recado-${entry.id}`}
      data-testid={`inbox-message-${entry.id}`}
      data-read={read ? '1' : undefined}
      className={`scroll-mt-24 space-y-3 rounded-xl border p-4 ${!read ? 'border-primary/40 bg-card' : 'border-border bg-card/60'}`}
    >
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            {!read ? <span className="size-2 shrink-0 rounded-full bg-primary" aria-label="Não lida" /> : null}
            {entry.subject}
          </h2>
          {entry.eventTitle ? (
            <span
              className="inline-block max-w-full truncate rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground"
              data-testid={`inbox-event-${entry.id}`}
            >
              {entry.eventTitle}
            </span>
          ) : null}
        </div>

        <div className="space-y-1 text-right">
          {!read ? (
            <form action={markFormAction}>
              <input type="hidden" name="tenantSlug" value={tenantSlug} />
              <input type="hidden" name="messageId" value={entry.id} />
              <MarkReadButton messageId={entry.id} />
            </form>
          ) : (
            <span className="text-xs text-muted-foreground" data-testid={`inbox-read-${entry.id}`}>
              <MailOpen className="mr-1 inline size-3.5" aria-hidden />
              {entry.readAtLabel !== null ? `lida em ${entry.readAtLabel}` : 'lida agora'}
            </span>
          )}
          {markState && !markState.ok ? (
            <p role="alert" className="text-xs text-destructive" data-testid={`inbox-mark-error-${entry.id}`}>
              {markState.message}
            </p>
          ) : null}
        </div>
      </header>

      {/**
        * ─────────────────────────────────────────────────────────────────────
        *  A CONVERSA EM BOLHAS — quem disse o quê, sem ler o rótulo
        * ─────────────────────────────────────────────────────────────────────
        *  O recado e as respostas eram parágrafos iguais, diferenciados por um nome
        *  pequeno em cinza. Agora o lado da bolha diz quem fala: a organização à
        *  esquerda, "Você" à direita — o padrão de qualquer aplicativo de mensagens.
        */}
      <ol className="space-y-2" data-testid={`inbox-thread-${entry.id}`}>
        <Bubble
          fromMe={false}
          author={entry.sentByName ?? 'Organização'}
          when={entry.sentAtLabel}
          bodyTestId={`inbox-body-${entry.id}`}
        >
          {entry.body}
        </Bubble>
        {replies.map((reply) => (
          <Bubble
            key={reply.id}
            fromMe={reply.fromMe}
            author={reply.fromMe ? 'Você' : reply.authorName}
            when={reply.sentAtLabel}
            isNew={reply.isNew}
            pending={reply.pending}
            itemTestId={reply.pending ? `inbox-reply-pending-${entry.id}` : `inbox-reply-${reply.id}`}
          >
            {reply.body}
          </Bubble>
        ))}
      </ol>

      {entry.canReply ? (
        <details className="group" data-testid={`inbox-reply-toggle-${entry.id}`}>
          <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs font-medium transition hover:bg-muted group-open:hidden">
            <Reply className="size-3.5" aria-hidden />
            Responder
          </summary>
          <ReplyForm
            tenantSlug={tenantSlug}
            messageId={entry.id}
            replyAction={replyAction}
            onOptimisticReply={addReplyOptimistically}
          />
        </details>
      ) : (
        <p className="rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground" data-testid={`inbox-closed-${entry.id}`}>
          {entry.stateLabel}
        </p>
      )}
    </li>
  );
}

function Bubble({
  fromMe,
  author,
  when,
  isNew = false,
  pending = false,
  itemTestId,
  bodyTestId,
  children,
}: {
  fromMe: boolean;
  author: string;
  when: string;
  isNew?: boolean;
  pending?: boolean;
  itemTestId?: string;
  bodyTestId?: string;
  children: React.ReactNode;
}) {
  return (
    <li className={`flex ${fromMe ? 'justify-end' : 'justify-start'}`} data-from={fromMe ? 'me' : 'org'} data-testid={itemTestId}>
      <div
        className={`max-w-[85%] space-y-1 rounded-lg px-3 py-2 text-sm ${
          fromMe ? 'bg-primary/10' : 'border border-border bg-muted/40'
        } ${pending ? 'opacity-70' : ''}`}
        aria-busy={pending || undefined}
      >
        <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">{author}</span>{' '}
          <span>· {when}</span>
          {isNew ? (
            <Badge tone="info" size="sm">
              nova
            </Badge>
          ) : null}
        </p>
        <p className="whitespace-pre-line" data-testid={bodyTestId}>
          {children}
        </p>
      </div>
    </li>
  );
}

function MarkReadButton({ messageId }: { messageId: string }) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      data-testid={`inbox-mark-${messageId}`}
      className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs font-medium transition hover:bg-muted disabled:opacity-60"
    >
      <Check className="size-3.5" aria-hidden />
      {pending ? 'Marcando…' : 'Marcar como lida'}
    </button>
  );
}

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  RESPONDER O RECADO (FASE 56 · dívida E45)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 *  O campo aparece DENTRO de cada recado, e não numa tela de "nova mensagem": a pessoa
 *  responde o que leu, e o `messageId` viaja escondido no formulário — o serviço confere
 *  a posse no banco, então um id de outra pessoa devolve `NOT_FOUND` em vez de gravar.
 *
 *  A caixa é de TEXTO LIVRE e o limite é do domínio (2.000 caracteres, o mesmo do
 *  recado). O `maxLength` aqui é conveniência; quem decide é o servidor.
 */
type ReplyState = ParticipantActionState & {
  /** O texto recusado volta para a caixa; `attempt` remonta a caixa com ele. */
  draft?: string;
  attempt: number;
};

function ReplyForm({
  tenantSlug,
  messageId,
  replyAction,
  onOptimisticReply,
}: {
  tenantSlug: string;
  messageId: string;
  replyAction: (prev: ParticipantActionState | null, formData: FormData) => Promise<ParticipantActionState>;
  onOptimisticReply: (reply: InboxReply) => void;
}) {
  const [state, formAction] = useActionState<ReplyState | null, FormData>(async (prev, formData) => {
    const body = String(formData.get('body') ?? '').trim();
    const attempt = (prev?.attempt ?? 0) + 1;

    if (body) {
      onOptimisticReply({
        id: `enviando-${messageId}-${attempt}`,
        body,
        sentAtLabel: 'enviando…',
        authorName: 'Você',
        fromMe: true,
        isNew: false,
        pending: true,
      });
    }

    const result = await replyAction(prev, formData);

    return result.ok ? { ...result, attempt } : { ...result, attempt, draft: body };
  }, null);

  return (
    <form action={formAction} className="space-y-1.5 pt-1">
      <input type="hidden" name="tenantSlug" value={tenantSlug} />
      <input type="hidden" name="messageId" value={messageId} />

      <label htmlFor={`reply-${messageId}`} className="text-xs font-medium">
        Sua resposta
      </label>
      <textarea
        key={state?.attempt ?? 0}
        id={`reply-${messageId}`}
        name="body"
        rows={3}
        maxLength={2000}
        required
        defaultValue={state?.draft ?? ''}
        placeholder="Escreva a sua resposta para a organização"
        data-testid={`inbox-reply-body-${messageId}`}
        className="w-full rounded-md border border-border bg-transparent px-3 py-2 text-sm"
      />

      <div className="flex flex-wrap items-center gap-2">
        <ReplyButton messageId={messageId} />

        {state?.message ? (
          <p
            role={state.ok ? undefined : 'alert'}
            data-testid={`inbox-reply-result-${messageId}`}
            className={`text-xs ${state.ok ? 'text-success-strong' : 'text-destructive'}`}
          >
            {state.message}
          </p>
        ) : null}
      </div>
    </form>
  );
}

function ReplyButton({ messageId }: { messageId: string }) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      data-testid={`inbox-reply-submit-${messageId}`}
      className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition hover:bg-primary-hover disabled:opacity-60"
    >
      <Send className="size-3.5" aria-hidden />
      {pending ? 'Enviando…' : 'Enviar resposta'}
    </button>
  );
}
