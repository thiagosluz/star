import { notFound } from 'next/navigation';

import { FinancialEntryCreateForm } from '@/components/finance/financial-entry-create-form';
import { eventAreaCrumb, eventScreen, eventTrail } from '@/components/shell/screens';
import { PageHeader } from '@/components/ui';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { requireEventPage } from '@/lib/auth/guard-page';
import { getFinancialEntryForEdit } from '@/lib/finance/event-finance-service';
import { requireUuidParam } from '@/lib/validation/id';

export const metadata = { title: 'Editar lançamento financeiro' };
export const dynamic = 'force-dynamic';

export default async function EditFinancialEntryPage({
  params,
}: {
  params: Promise<{ tenantSlug: string; eventId: string; entryId: string }>;
}) {
  const resolvedParams = await params;
  const eventId = requireUuidParam(resolvedParams, 'eventId');
  const entryId = requireUuidParam(resolvedParams, 'entryId');
  const { tenantSlug } = resolvedParams;

  const { tenantId } = await requireEventPage({
    tenantSlug,
    eventId,
    permission: PERMISSIONS.SPONSOR_MANAGE,
  });

  const loaded = await getFinancialEntryForEdit({ tenantId, eventId, entryId });
  if (!loaded.ok) notFound();

  const financePath = tenantPath(tenantSlug, `/administracao/eventos/${eventId}/financeiro`);
  const ledgerHref = `${financePath}?aba=lancamentos`;
  const defaultDate = new Date().toISOString().slice(0, 10);

  return (
    <main className="page-formulario space-y-6">
      <PageHeader
        {...eventScreen('financeiro', loaded.event.title)}
        title="Editar lançamento financeiro"
        description="Troque a fonte pagadora, corrija a rubrica ou anexe o comprovante."
        breadcrumbs={eventTrail(tenantSlug, { id: eventId, title: loaded.event.title }, { ...eventAreaCrumb(tenantSlug, eventId, 'financeiro'), href: ledgerHref }, { label: 'Editar lançamento' })}
      />

      <FinancialEntryCreateForm
        mode="edit"
        tenantSlug={tenantSlug}
        eventId={eventId}
        sources={loaded.sources}
        sourceViews={loaded.summary.bySource}
        defaultDate={defaultDate}
        initialEntry={loaded.entry}
        backHref={ledgerHref}
      />
    </main>
  );
}
