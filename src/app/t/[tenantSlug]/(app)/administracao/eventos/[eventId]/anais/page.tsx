import { notFound } from 'next/navigation';
import { BookOpen } from 'lucide-react';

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
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';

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
    ? [
        { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
        { label: 'Administração', href: tenantPath(tenantSlug, '/administracao') },
        { label: 'Eventos', href: tenantPath(tenantSlug, '/administracao/eventos') },
        {
          label: overview.event.title,
          href: tenantPath(tenantSlug, `/administracao/eventos/${eventId}`),
        },
        { label: 'Anais' },
      ]
    : [
        { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
        /** O comitê é da instituição; a coordenação de um evento volta aos eventos dela. */
        can(principal, PERMISSIONS.SUBMISSION_READ_ANY, { scope: 'TENANT' })
          ? {
              label: 'Comitê científico',
              href: tenantPath(tenantSlug, `/comite?evento=${eventId}`),
            }
          : { label: 'Eventos', href: tenantPath(tenantSlug, '/administracao/eventos') },
        { label: 'Anais' },
      ];

  return (
    <main className="mx-auto max-w-5xl space-y-8">
      <PageHeader
        title={`Anais — ${overview.event.title}`}
        eyebrow={TENANT_NAV_GROUPS.operacao}
        icon={<BookOpen className="size-6 text-primary" aria-hidden />}
        description="Monte a ficha do volume, organize os trabalhos aceitos e publique os anais com citações automáticas e indexação acadêmica gratuita."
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
