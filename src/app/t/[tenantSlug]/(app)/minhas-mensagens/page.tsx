import Link from 'next/link';
import { Inbox } from 'lucide-react';

import { requirePersonalPage } from '@/lib/auth/guard-page';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { formatDateTimePtBr, formatShortDatePtBr } from '@/domain/shared/date-format';
import { pluralPt } from '@/domain/shared/text-rules';
import { conversationStateLabel } from '@/domain/communication/message-thread-rules';
import { listOwnMessages } from '@/lib/participants/message-service';
import { PageHeader } from '@/components/ui';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';
import { OwnInbox, type InboxEntry } from '@/components/participants/own-inbox';
import { markMessageReadAction, replyToParticipantMessageAction } from '@/app/actions/participant-actions';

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
}: {
  params: Promise<{ tenantSlug: string }>;
}) {
  const { tenantSlug } = await params;

  const { tenantId, userId } = await requirePersonalPage({
    tenantSlug,
    permission: PERMISSIONS.REGISTRATION_READ_OWN,
    fallbackPath: '/dashboard',
  });

  const result = await listOwnMessages({ tenantId, userId });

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
          stateLabel: conversationStateLabel({
            state: row.state,
            audience: 'PARTICIPANT',
            closedAtLabel: row.closedAt ? formatShortDatePtBr(row.closedAt) : null,
            idleAtLabel: row.idleAt ? formatShortDatePtBr(row.idleAt) : null,
          }),
        }))
      : [];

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
          <p className="text-xs text-muted-foreground" data-testid="inbox-summary">
            {pluralPt(result.entries.length, 'mensagem', 'mensagens')} ·{' '}
            {pluralPt(result.unread, 'não lida', 'não lidas')}
          </p>

          <OwnInbox
            entries={entries}
            tenantSlug={tenantSlug}
            action={markMessageReadAction}
            replyAction={replyToParticipantMessageAction}
          />
        </>
      )}
    </main>
  );
}
