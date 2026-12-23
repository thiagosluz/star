import Link from 'next/link';
import { Send } from 'lucide-react';

import { ConversationsPanel, parseConversationFilter } from '@/components/communication/conversations-panel';
import { EmailDeliveryNotice } from '@/components/communication/email-delivery-notice';
import { OutboxPanel } from '@/components/communication/outbox-panel';
import { SegmentsPanel } from '@/components/communication/segments-panel';
import { tenantScreen } from '@/components/shell/screens';
import { Alert, PageHeader, buttonClasses } from '@/components/ui';
import { isSandboxSender } from '@/domain/communication/email-rules';
import { can } from '@/domain/rbac/authorization';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { requirePagePermission } from '@/lib/auth/guard-page';
import { currentEmailDriver, emailFromAddress } from '@/lib/communication/mailer';
import type { RawSearchParams } from '@/lib/communication/segment-form';

export const metadata = { title: 'Comunicação' };
export const dynamic = 'force-dynamic';

/** Página de Comunicação da instituição: guarda RBAC, abas por URL e delegação aos painéis. */
export default async function CommunicationPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<RawSearchParams>;
}) {
  const { tenantSlug } = await params;
  const raw = await searchParams;
  const status = typeof raw.status === 'string' ? raw.status : null;
  const segmentTab = raw.aba === 'segmentos';
  const conversationsTab = raw.aba === 'conversas';

  const { tenantId, tenantName, userId, principal } = await requirePagePermission({
    tenantSlug,
    permission: PERMISSIONS.COMMUNICATION_READ,
  });

  const canSend = can(principal, PERMISSIONS.PARTICIPANT_MESSAGE, { scope: 'TENANT' });

  const basePath = tenantPath(tenantSlug, '/administracao/comunicacao');
  const driver = currentEmailDriver();
  const from = emailFromAddress();
  const sandbox = isSandboxSender(from);

  const tabs = [
    { key: 'saida', label: 'Caixa de saída', href: basePath, active: !segmentTab && !conversationsTab },
    ...(canSend
      ? [
          { key: 'conversas', label: 'Conversas', href: `${basePath}?aba=conversas`, active: conversationsTab },
          { key: 'segmentos', label: 'Campanhas e segmentos', href: `${basePath}?aba=segmentos`, active: segmentTab },
        ]
      : []),
  ];

  return (
    <main className="page-tabela space-y-6" data-testid="communication-page">
      <PageHeader
        {...tenantScreen('comunicacao')}
        description="Acompanhe os e-mails enviados e crie campanhas para o público dos eventos."
        actions={
          !segmentTab && !conversationsTab && canSend ? (
            <Link
              href={`${basePath}?aba=segmentos`}
              className={buttonClasses({ size: 'sm' })}
            >
              <Send className="size-4" aria-hidden />
              Nova campanha
            </Link>
          ) : undefined
        }
      />

      <EmailDeliveryNotice driver={driver} sandbox={sandbox} from={from} />

      <nav className="flex flex-wrap gap-1 border-b border-border" aria-label="Seções da comunicação">
        {tabs.map((tab) => (
          <Link
            key={tab.key}
            href={tab.href}
            aria-current={tab.active ? 'page' : undefined}
            data-testid={`communication-tab-${tab.key}`}
            className={`-mb-px border-b-2 px-3 py-2.5 text-sm transition-colors ${
              tab.active
                ? 'border-primary font-medium text-brand'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            {tab.label}
          </Link>
        ))}
      </nav>

      {conversationsTab && canSend ? (
        <ConversationsPanel tenantSlug={tenantSlug} tenantId={tenantId} filter={parseConversationFilter(raw.filtro)} />
      ) : segmentTab ? (
        canSend ? (
          <SegmentsPanel
            tenantSlug={tenantSlug}
            tenantName={tenantName}
            tenantId={tenantId}
            userId={userId}
            searchParams={raw}
          />
        ) : (
          <Alert tone="warning" title="Permissão necessária" data-testid="segments-forbidden">
            Montar e disparar campanha exige a permissão <code className="code-data">participant:message</code>,
            que o seu papel não tem nesta instituição. A caixa de saída continua disponível.
          </Alert>
        )
      ) : (
        <OutboxPanel
          tenantSlug={tenantSlug}
          tenantId={tenantId}
          status={status}
          driver={driver}
          page={typeof raw.pagina === 'string' ? Number(raw.pagina) : 1}
        />
      )}
    </main>
  );
}
