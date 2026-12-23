import dynamicLoader from 'next/dynamic';
import { notFound } from 'next/navigation';

import { requireEventPage } from '@/lib/auth/guard-page';
import { requireUuidParam } from '@/lib/validation/id';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { publicBaseUrl } from '@/lib/public-url';
import { getEventMediaKitForEdit } from '@/lib/sponsors/media-kit-service';
import { saveEventMediaKitAction } from '@/app/actions/media-kit-actions';
import { PageHeader, PageSkeleton } from '@/components/ui';
import { eventAreaCrumb, eventScreen, eventTrail } from '@/components/shell/screens';

const MediaKitEditor = dynamicLoader(
  () => import('@/components/sponsors/media-kit-editor').then((mod) => mod.MediaKitEditor),
  {
    loading: () => <PageSkeleton variant="event" label="Carregando editor de Mídia Kit…" />,
  },
);

export const metadata = { title: 'Mídia Kit de Patrocínio' };
export const dynamic = 'force-dynamic';

export default async function EventMediaKitAdminPage({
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

  const data = await getEventMediaKitForEdit(tenantId, eventId);
  if (!data) notFound();

  const publicPath = tenantPath(tenantSlug, `/eventos/${data.event.slug}/midiakit`);
  const publicUrl = `${publicBaseUrl()}${publicPath}`;

  return (
    <main className="page-bancada space-y-6">
      <PageHeader
        {...eventScreen('midiakit', data.event.title)}
        description="Monte a apresentação comercial do evento e compartilhe o link com quem pode patrocinar."
        breadcrumbs={eventTrail(tenantSlug, { id: eventId, title: data.event.title }, eventAreaCrumb(tenantSlug, eventId, 'patrocinadores'), { label: 'Mídia Kit' })}
      />

      <MediaKitEditor
        tenantSlug={tenantSlug}
        publicUrl={publicUrl}
        publicPath={publicPath}
        data={data}
        action={saveEventMediaKitAction}
      />
    </main>
  );
}
