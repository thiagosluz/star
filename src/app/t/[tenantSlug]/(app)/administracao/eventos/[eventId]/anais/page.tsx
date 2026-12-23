import { notFound } from 'next/navigation';

import { requireEventPage } from '@/lib/auth/guard-page';
import { can } from '@/domain/rbac/authorization';
import { canInEvent } from '@/domain/rbac/event-access';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { requireUuidParam } from '@/lib/validation/id';
import { tenantPath } from '@/domain/tenancy/resolution';
import { getAdminProceedingsOverview } from '@/lib/proceedings/proceedings-service';
import {
  importAcceptedToProceedingsAction,
  publishProceedingsAction,
  saveProceedingsVolumeAction,
  unpublishProceedingsAction,
  updateProceedingsEntryAction,
} from '@/app/actions/proceedings-actions';
import { ProceedingsAdminPanel } from '@/components/proceedings/proceedings-admin-panel';
import { PageHeader } from '@/components/ui';
import { TENANT_SCREENS, eventScreen, eventTrail, tenantTrail } from '@/components/shell/screens';

export const metadata = { title: 'Anais' };
export const dynamic = 'force-dynamic';

export default async function EventProceedingsAdminPage({
  params,
}: {
  params: Promise<{ tenantSlug: string; eventId: string }>;
}) {
  const resolved = await params;
  const tenantSlug = resolved.tenantSlug;
  const eventId = requireUuidParam(resolved, 'eventId');

  const { tenantId, principal } = await requireEventPage({
    tenantSlug,
    eventId,
    permission: PERMISSIONS.SUBMISSION_DECIDE,
  });

  const overview = await getAdminProceedingsOverview(tenantId, eventId);

  if (!overview) {
    notFound();
  }

  const canUpdateEvent = canInEvent(principal, PERMISSIONS.EVENT_UPDATE, eventId);
  const breadcrumbs = canUpdateEvent
    ? eventTrail(tenantSlug, { id: eventId, title: overview.event.title }, { label: 'Anais publicados' })
    : tenantTrail(
        tenantSlug,
        [],
        /** O comitê é da instituição; a coordenação de um evento volta aos eventos dela. */
        can(principal, PERMISSIONS.SUBMISSION_READ_ANY, { scope: 'TENANT' })
          ? {
              label: TENANT_SCREENS.comite.label,
              href: tenantPath(tenantSlug, `/comite?evento=${eventId}`),
            }
          : {
              label: TENANT_SCREENS.eventos.label,
              href: tenantPath(tenantSlug, TENANT_SCREENS.eventos.path),
            },
        { label: 'Anais publicados' },
      );

  return (
    <main className="page-tabela space-y-8">
      <PageHeader
        {...eventScreen('anais', overview.event.title)}
        description="Monte a ficha do volume, organize os trabalhos aceitos e publique com citações e indexação."
        breadcrumbs={breadcrumbs}
      />

      <ProceedingsAdminPanel
        tenantSlug={tenantSlug}
        overview={overview}
        saveVolumeAction={saveProceedingsVolumeAction}
        importAcceptedAction={importAcceptedToProceedingsAction}
        updateEntryAction={updateProceedingsEntryAction}
        publishAction={publishProceedingsAction}
        unpublishAction={unpublishProceedingsAction}
      />
    </main>
  );
}
