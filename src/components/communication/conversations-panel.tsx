import Link from 'next/link';
import { MessagesSquare } from 'lucide-react';

import { Alert, Badge, EmptyState } from '@/components/ui';
import { conversationStateLabel } from '@/domain/communication/message-thread-rules';
import { formatDateTimePtBr, formatShortDatePtBr } from '@/domain/shared/date-format';
import { pluralPt } from '@/domain/shared/text-rules';
import { tenantPath } from '@/domain/tenancy/resolution';
import { listTeamConversations, type TeamInboxFilter } from '@/lib/participants/message-service';

const FILTERS: readonly { key: TeamInboxFilter; label: string; empty: string }[] = [
  { key: 'aguardando', label: 'Aguardando resposta', empty: 'Ninguém está esperando resposta da equipe.' },
  { key: 'abertas', label: 'Abertas', empty: 'Nenhuma conversa aberta em que a equipe respondeu por último.' },
  { key: 'encerradas', label: 'Encerradas', empty: 'Nenhuma conversa resolvida ou encerrada por inatividade.' },
];

export function parseConversationFilter(raw: unknown): TeamInboxFilter {
  return raw === 'abertas' || raw === 'encerradas' ? raw : 'aguardando';
}

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  CONVERSAS — onde a equipe descobre que alguém respondeu
 *
 *  A resposta do participante ficava escondida na ficha de cada pessoa: sem abrir a
 *  ficha certa, ninguém sabia que havia pergunta esperando. Aqui só entra conversa em
 *  que a PESSOA escreveu, separada pelo que pede da equipe (responder, acompanhar,
 *  nada). A conversa em si continua na ficha — o link leva direto a ela.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export async function ConversationsPanel({
  tenantSlug,
  tenantId,
  filter,
}: {
  tenantSlug: string;
  tenantId: string;
  filter: TeamInboxFilter;
}) {
  const result = await listTeamConversations({ tenantId, filter });
  if (!result.ok) {
    return (
      <Alert tone="danger" title="Conversas indisponíveis">
        {result.message}
      </Alert>
    );
  }

  const basePath = tenantPath(tenantSlug, '/administracao/comunicacao');
  const current = FILTERS.find((item) => item.key === filter) ?? FILTERS[0]!;

  return (
    <section className="space-y-4" data-testid="conversations-panel">
      <nav className="flex flex-wrap gap-2" aria-label="Filtrar conversas">
        {FILTERS.map((item) => (
          <Link
            key={item.key}
            href={`${basePath}?aba=conversas&filtro=${item.key}`}
            aria-current={item.key === filter ? 'page' : undefined}
            data-testid={`conversations-filter-${item.key}`}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition ${
              item.key === filter
                ? 'border-primary bg-primary/10 font-medium text-primary-text'
                : 'border-border text-muted-foreground hover:text-foreground'
            }`}
          >
            {item.label}
            <span className="tabular-nums">{result.counts[item.key]}</span>
          </Link>
        ))}
      </nav>

      {result.conversations.length === 0 ? (
        <EmptyState icon={MessagesSquare} title="Nada por aqui" description={current.empty} />
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card" data-testid="conversations-list">
          {result.conversations.map((conversation) => {
            const last = conversation.messages[conversation.messages.length - 1];
            return (
              <li key={conversation.id} data-testid={`conversations-item-${conversation.id}`}>
                <Link
                  href={`${tenantPath(tenantSlug, `/participantes/${conversation.userId}`)}#conversa-${conversation.id}`}
                  className="block space-y-1 px-4 py-3 transition hover:bg-muted/40"
                >
                  <p className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium">{conversation.personName}</span>
                    <span className="text-muted-foreground">· {conversation.subject}</span>
                    {conversation.unreadForTeam > 0 ? (
                      <Badge tone="info" size="sm">
                        {pluralPt(conversation.unreadForTeam, 'nova', 'novas')}
                      </Badge>
                    ) : null}
                  </p>
                  {last ? (
                    <p className="line-clamp-2 text-sm text-muted-foreground">
                      <span className="font-medium text-foreground">
                        {last.direction === 'INBOUND' ? conversation.personName : (last.authorName ?? 'Organização')}:
                      </span>{' '}
                      {last.body}
                    </p>
                  ) : null}
                  <p className="text-xs text-muted-foreground">
                    {formatDateTimePtBr(conversation.lastMessageAt)}
                    {conversation.eventTitle ? ` · ${conversation.eventTitle}` : ''} ·{' '}
                    {conversationStateLabel({
                      state: conversation.state,
                      audience: 'TEAM',
                      closedAtLabel: conversation.closedAt
                        ? `${formatShortDatePtBr(conversation.closedAt)}${conversation.closedByName ? ` por ${conversation.closedByName}` : ''}`
                        : null,
                      idleAtLabel: conversation.idleAt ? formatShortDatePtBr(conversation.idleAt) : null,
                    })}
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
