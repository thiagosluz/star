import { notFound } from 'next/navigation';

import { FundingSourceForm } from '@/components/finance/funding-source-form';
import { eventAreaCrumb, eventScreen, eventTrail } from '@/components/shell/screens';
import { PageHeader } from '@/components/ui';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { requireEventPage } from '@/lib/auth/guard-page';
import { getFundingSourceForEdit } from '@/lib/finance/event-finance-service';
import { requireUuidParam } from '@/lib/validation/id';

export const metadata = { title: 'Editar fonte de financiamento' };
export const dynamic = 'force-dynamic';

export default async function EditFundingSourcePage({
  params,
}: {
  params: Promise<{ tenantSlug: string; eventId: string; sourceId: string }>;
}) {
  const resolvedParams = await params;
  const eventId = requireUuidParam(resolvedParams, 'eventId');
  const sourceId = requireUuidParam(resolvedParams, 'sourceId');
  const { tenantSlug } = resolvedParams;

  const { tenantId } = await requireEventPage({
    tenantSlug,
    eventId,
    permission: PERMISSIONS.SPONSOR_MANAGE,
  });

  const loaded = await getFundingSourceForEdit({ tenantId, eventId, sourceId });
  if (!loaded.ok) notFound();

  const financePath = tenantPath(tenantSlug, `/administracao/eventos/${eventId}/financeiro`);
  const sourcesHref = `${financePath}?aba=fontes`;

  return (
    <main className="page-formulario space-y-6">
      <PageHeader
        {...eventScreen('financeiro', loaded.event.title)}
        title="Editar fonte de recurso"
        description="Atualize o teto aprovado, o número do processo ou as rubricas permitidas."
        breadcrumbs={eventTrail(tenantSlug, { id: eventId, title: loaded.event.title }, { ...eventAreaCrumb(tenantSlug, eventId, 'financeiro'), href: sourcesHref }, { label: 'Editar fonte' })}
      />

      <FundingSourceForm
        mode="edit"
        tenantSlug={tenantSlug}
        eventId={eventId}
        initialSource={loaded.source}
        backHref={sourcesHref}
      />
    </main>
  );
}
