import { notFound } from 'next/navigation';

import { FundingSourceForm } from '@/components/finance/funding-source-form';
import { eventAreaCrumb, eventScreen, eventTrail } from '@/components/shell/screens';
import { PageHeader } from '@/components/ui';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { getAdminEvent } from '@/lib/admin/catalog-service';
import { requireEventPage } from '@/lib/auth/guard-page';
import { requireUuidParam } from '@/lib/validation/id';

export const metadata = { title: 'Nova fonte de financiamento' };
export const dynamic = 'force-dynamic';

export default async function NewFundingSourcePage({
  params,
}: {
  params: Promise<{ tenantSlug: string; eventId: string }>;
}) {
  const resolvedParams = await params;
  const eventId = requireUuidParam(resolvedParams, 'eventId');
  const { tenantSlug } = resolvedParams;

  const { tenantId } = await requireEventPage({
    tenantSlug,
    eventId,
    permission: PERMISSIONS.SPONSOR_MANAGE,
  });

  const event = await getAdminEvent(tenantId, eventId);
  if (!event) notFound();

  const financePath = tenantPath(tenantSlug, `/administracao/eventos/${eventId}/financeiro`);
  const sourcesHref = `${financePath}?aba=fontes`;

  return (
    <main className="page-formulario space-y-6">
      <PageHeader
        {...eventScreen('financeiro', event.title)}
        title="Nova fonte de recurso"
        description="Cadastre um edital, um convênio com fundação ou recurso próprio."
        breadcrumbs={eventTrail(tenantSlug, { id: eventId, title: event.title }, { ...eventAreaCrumb(tenantSlug, eventId, 'financeiro'), href: sourcesHref }, { label: 'Nova fonte' })}
      />

      <FundingSourceForm
        mode="create"
        tenantSlug={tenantSlug}
        eventId={eventId}
        backHref={sourcesHref}
      />
    </main>
  );
}
