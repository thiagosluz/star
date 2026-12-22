import { notFound } from 'next/navigation';
import { Columns3 } from 'lucide-react';

import { requirePagePermission } from '@/lib/auth/guard-page';
import { requireUuidParam } from '@/lib/validation/id';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { loadDemandBoard } from '@/lib/events/demand-service';
import { Alert, PageHeader } from '@/components/ui';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';
import { DemandsColumnsConfig } from '@/components/demands/demands-columns-config';

export const metadata = { title: 'Colunas do quadro' };
export const dynamic = 'force-dynamic';

/** As colunas do quadro de demandas (FASE 197 · ADR-706). */
export default async function DemandColumnsPage({
  params,
}: {
  params: Promise<{ tenantSlug: string; eventId: string }>;
}) {
  const resolvedParams = await params;
  const eventId = requireUuidParam(resolvedParams, 'eventId');
  const { tenantSlug } = resolvedParams;

  const { tenantId } = await requirePagePermission({
    tenantSlug,
    permission: PERMISSIONS.DEMAND_TEAM_MANAGE,
    allowedScopes: ['TENANT', 'EVENT'],
  });

  /** A página só usa a CONTAGEM de cada coluna, então pede a menor janela de cartões. */
  const result = await loadDemandBoard({ tenantId, eventId, cardsPerColumn: 1 });
  if (!result.ok && result.code === 'NOT_FOUND') notFound();

  const eventPath = `/administracao/eventos/${eventId}`;

  return (
    <main className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Colunas do quadro"
        eyebrow={TENANT_NAV_GROUPS.operacao}
        icon={<Columns3 className="size-5" aria-hidden />}
        description="As etapas por onde uma demanda passa. A ordem daqui é a ordem do quadro."
        breadcrumbs={[
          { label: 'Eventos', href: tenantPath(tenantSlug, '/administracao/eventos') },
          ...(result.ok
            ? [{ label: result.board.eventTitle, href: tenantPath(tenantSlug, eventPath) }]
            : []),
          { label: 'Demandas do evento', href: tenantPath(tenantSlug, `${eventPath}/demandas`) },
          { label: 'Colunas do quadro' },
        ]}
      />

      {result.ok ? (
        <DemandsColumnsConfig tenantSlug={tenantSlug} eventId={eventId} columns={result.board.columns} />
      ) : (
        <Alert tone="danger">{result.message}</Alert>
      )}
    </main>
  );
}
