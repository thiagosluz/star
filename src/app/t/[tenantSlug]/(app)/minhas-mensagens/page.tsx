import Link from 'next/link';
import { Inbox, Search } from 'lucide-react';

import { requirePersonalPage } from '@/lib/auth/guard-page';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { formatDateTimePtBr, formatShortDatePtBr } from '@/domain/shared/date-format';
import { pluralPt } from '@/domain/shared/text-rules';
import { conversationStateLabel } from '@/domain/communication/message-thread-rules';
import { listOwnMessages } from '@/lib/participants/message-service';
import {
  INBOX_FILTERS,
  INBOX_FILTER_LABELS,
  filterInbox,
  inboxEventOptions,
  inboxSnippet,
  paginateInbox,
  parseInboxFilter,
  parseInboxPage,
  type InboxFilter,
} from '@/domain/participants/inbox-rules';
import { PageHeader } from '@/components/ui';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';
import { MarkAllReadForm, OwnInbox, type InboxEntry } from '@/components/participants/own-inbox';
import {
  markAllMessagesReadAction,
  markMessageReadAction,
  replyToParticipantMessageAction,
} from '@/app/actions/participant-actions';

export const metadata = { title: 'Minhas mensagens' };
export const dynamic = 'force-dynamic';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  MINHAS MENSAGENS — a caixa de entrada do participante (FASE 32)
 *  `/t/<slug>/minhas-mensagens`
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE A PORTA É PESSOAL (E NÃO UMA PERMISSÃO DE INSTITUIÇÃO)
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O que abre esta tela não é um papel: é a PESSOA. `requirePersonalPage` aceita
 *  qualquer conta com a permissão pessoal básica (`registration:read:own`, que todo
 *  participante tem) e o serviço filtra por `userId` da SESSÃO — quem não tem vínculo
 *  ativo na instituição é redirecionado pelo próprio guarda.
 *
 *  É a mesma decisão do portal do palestrante (FASE 25): a permissão abre a porta, a
 *  POSSE decide o que está atrás dela. Sem isso, um recado dirigido a uma pessoa
 *  ficaria visível para quem tem `participant:read` — que é justamente quem ESCREVE,
 *  não quem recebe.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export default async function MyMessagesPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { tenantSlug } = await params;
  const raw = await searchParams;
  const filter = parseInboxFilter(raw.filtro);
  const eventFilter = typeof raw.evento === 'string' && raw.evento ? raw.evento : null;
  const query = typeof raw.busca === 'string' ? raw.busca.slice(0, 100) : '';
  const requestedPage = parseInboxPage(raw.pagina);

  const { tenantId, userId } = await requirePersonalPage({
    tenantSlug,
    permission: PERMISSIONS.REGISTRATION_READ_OWN,
    fallbackPath: '/dashboard',
  });

  const result = await listOwnMessages({ tenantId, userId, limit: 100 });

  const entries: InboxEntry[] =
    result.ok === true
      ? result.entries.map((row) => ({
          id: row.id,
          subject: row.subject,
          body: row.body,
          sentAtLabel: formatDateTimePtBr(row.sentAt),
          readAtLabel: row.readAt ? formatShortDatePtBr(row.readAt) : null,
          eventTitle: row.eventTitle,
          sentByName: row.sentByName,
          replies: row.replies.map((reply) => ({
            id: reply.id,
            body: reply.body,
            sentAtLabel: formatDateTimePtBr(reply.sentAt),
            authorName: reply.authorName,
            fromMe: reply.direction === 'INBOUND',
            isNew: reply.direction === 'OUTBOUND' && reply.readAt === null,
          })),
          unread: row.unread,
          canReply: row.canReply,
          stateShort: row.canReply ? null : row.state === 'NO_REPLIES' ? 'Aviso' : 'Encerrada',
          lastSnippet: (() => {
            const last = row.replies.at(-1);
            if (!last) return inboxSnippet(row.body);
            return `${last.direction === 'INBOUND' ? 'Você' : last.authorName}: ${inboxSnippet(last.body)}`;
          })(),
          lastActivityLabel: formatShortDatePtBr(row.replies.at(-1)?.sentAt ?? row.sentAt),
          stateLabel: conversationStateLabel({
            state: row.state,
            audience: 'PARTICIPANT',
            closedAtLabel: row.closedAt ? formatShortDatePtBr(row.closedAt) : null,
            idleAtLabel: row.idleAt ? formatShortDatePtBr(row.idleAt) : null,
          }),
        }))
      : [];

  /** Os fatos de cada recado para filtrar — o mesmo índice de `entries`. */
  const rows = result.ok ? result.entries : [];
  const facts = rows.map((row, index) => ({
    entry: entries[index]!,
    unread: row.unread,
    canReply: row.canReply,
    eventId: row.eventId,
    eventTitle: row.eventTitle,
    subject: row.subject,
    texts: [row.body, ...row.replies.map((reply) => reply.body)],
    lastActivityAt: row.replies.at(-1)?.sentAt ?? row.sentAt,
  }));
  const filtered = filterInbox(facts, { filter, eventId: eventFilter, query });
  const page = paginateInbox(filtered.items, requestedPage);
  const events = inboxEventOptions(facts);
  const basePath = tenantPath(tenantSlug, '/minhas-mensagens');
  const hrefWith = (changes: { filtro?: InboxFilter; pagina?: number }) => {
    const params = new URLSearchParams();
    const nextFilter = changes.filtro ?? filter;
    if (nextFilter !== 'todas') params.set('filtro', nextFilter);
    if (eventFilter) params.set('evento', eventFilter);
    if (query) params.set('busca', query);
    if (changes.pagina && changes.pagina > 1) params.set('pagina', String(changes.pagina));
    const search = params.toString();
    return search ? `${basePath}?${search}` : basePath;
  };
  const narrowed = eventFilter !== null || query !== '' || filter !== 'todas';

  return (
    <main className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Minhas mensagens"
        eyebrow={TENANT_NAV_GROUPS.participacao}
        icon={<Inbox className="size-6 text-primary" aria-hidden />}
        description="Os recados que a instituição enviou para você. Eles ficam aqui mesmo que o e-mail não tenha chegado."
        breadcrumbs={[
          { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
          { label: 'Minhas mensagens' },
        ]}
      />

      {!result.ok ? (
        <p className="rounded-lg border border-destructive/40 bg-card p-4 text-sm text-destructive">
          {result.message}
        </p>
      ) : result.entries.length === 0 ? (
        <div
          className="space-y-4 rounded-xl border border-border bg-card p-6 shadow-sm"
          data-testid="inbox-empty"
        >
          <p className="text-sm text-muted-foreground">
            Você ainda não recebeu nenhum recado desta instituição.
          </p>
          <Link
            href={tenantPath(tenantSlug, '/minhas-inscricoes')}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-border bg-background px-4 py-2 text-sm font-medium text-foreground transition hover:bg-muted"
          >
            Ver minhas inscrições
          </Link>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground" data-testid="inbox-summary">
              {pluralPt(result.entries.length, 'mensagem', 'mensagens')} ·{' '}
              {pluralPt(result.unread, 'não lida', 'não lidas')}
            </p>
            {result.unread > 0 ? <MarkAllReadForm tenantSlug={tenantSlug} action={markAllMessagesReadAction} /> : null}
          </div>

          {/**
            * ─────────────────────────────────────────────────────────────────
            *  FILTROS NA URL — funcionam sem JavaScript e sobrevivem ao recarregar
            * ─────────────────────────────────────────────────────────────────
            *  A busca e o evento são um formulário GET; os filtros de situação são
            *  links que preservam os dois. A contagem de cada filtro é DENTRO do
            *  evento e da busca escolhidos — o número promete o que o clique entrega.
            */}
          <div className="space-y-3 rounded-xl border border-border bg-card p-3" data-testid="inbox-filters">
            <form method="get" action={basePath} className="flex flex-wrap items-center gap-2">
              {filter !== 'todas' ? <input type="hidden" name="filtro" value={filter} /> : null}
              <label className="relative min-w-48 flex-1">
                <span className="sr-only">Buscar nas mensagens</span>
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <input
                  type="search"
                  name="busca"
                  defaultValue={query}
                  placeholder="Buscar por assunto ou texto"
                  data-testid="inbox-search"
                  className="w-full rounded-md border border-border bg-background py-1.5 pl-8 pr-3 text-sm"
                />
              </label>
              {events.length > 1 || eventFilter ? (
                <label>
                  <span className="sr-only">Evento</span>
                  <select
                    name="evento"
                    defaultValue={eventFilter ?? ''}
                    data-testid="inbox-event-filter"
                    className="rounded-md border border-border bg-background px-2 py-1.5 text-sm"
                  >
                    <option value="">Todos os eventos</option>
                    {events.map((event) => (
                      <option key={event.id} value={event.id}>
                        {event.title} ({event.count})
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <button
                type="submit"
                className="rounded-md border border-border px-3 py-1.5 text-sm font-medium transition hover:bg-muted"
              >
                Buscar
              </button>
            </form>

            <nav aria-label="Filtrar por situação" className="flex flex-wrap gap-1.5">
              {INBOX_FILTERS.map((key) => (
                <Link
                  key={key}
                  href={hrefWith({ filtro: key })}
                  aria-current={key === filter ? 'page' : undefined}
                  data-testid={`inbox-filter-${key}`}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition ${
                    key === filter
                      ? 'border-primary bg-primary/10 font-medium text-primary-text'
                      : 'border-border text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {INBOX_FILTER_LABELS[key]}
                  <span className="tabular-nums">{filtered.counts[key]}</span>
                </Link>
              ))}
              {narrowed ? (
                <Link href={basePath} className="px-2 py-1 text-xs text-muted-foreground underline-offset-2 hover:underline">
                  Limpar filtros
                </Link>
              ) : null}
            </nav>
          </div>

          {page.total === 0 ? (
            <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground" data-testid="inbox-filter-empty">
              Nenhuma mensagem com esses filtros.{' '}
              <Link href={basePath} className="text-primary-text underline-offset-2 hover:underline">
                Ver todas
              </Link>
            </p>
          ) : (
            <>
              <OwnInbox
                entries={page.items.map((item) => item.entry)}
                tenantSlug={tenantSlug}
                action={markMessageReadAction}
                replyAction={replyToParticipantMessageAction}
              />

              {page.pages > 1 ? (
                <nav
                  aria-label="Páginas"
                  className="flex flex-wrap items-center justify-between gap-2 text-sm"
                  data-testid="inbox-pagination"
                >
                  <span className="text-xs text-muted-foreground">
                    {page.from}–{page.to} de {page.total}
                  </span>
                  <span className="flex gap-2">
                    {page.page > 1 ? (
                      <Link href={hrefWith({ pagina: page.page - 1 })} className="rounded-md border border-border px-3 py-1.5 hover:bg-muted">
                        Mais recentes
                      </Link>
                    ) : null}
                    {page.page < page.pages ? (
                      <Link href={hrefWith({ pagina: page.page + 1 })} className="rounded-md border border-border px-3 py-1.5 hover:bg-muted">
                        Mais antigas
                      </Link>
                    ) : null}
                  </span>
                </nav>
              ) : null}
            </>
          )}
        </>
      )}
    </main>
  );
}
