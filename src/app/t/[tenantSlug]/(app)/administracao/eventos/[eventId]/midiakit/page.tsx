import dynamicLoader from 'next/dynamic';
import { notFound } from 'next/navigation';
import { Presentation } from 'lucide-react';

import { requirePagePermission } from '@/lib/auth/guard-page';
import { requireUuidParam } from '@/lib/validation/id';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { publicBaseUrl } from '@/lib/public-url';
import { getEventMediaKitForEdit } from '@/lib/sponsors/media-kit-service';
import { saveEventMediaKitAction } from '@/app/actions/media-kit-actions';
import { PageHeader, PageSkeleton } from '@/components/ui';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';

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

  const { tenantId } = await requirePagePermission({
    tenantSlug,
    permission: PERMISSIONS.SPONSOR_MANAGE,
    allowedScopes: ['TENANT', 'EVENT'],
  });

  const data = await getEventMediaKitForEdit(tenantId, eventId);
  if (!data) notFound();

  const publicPath = tenantPath(tenantSlug, `/eventos/${data.event.slug}/midiakit`);
  const publicUrl = `${publicBaseUrl()}${publicPath}`;

  return (
    <main className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        title="Mídia Kit de Patrocínio"
        eyebrow={TENANT_NAV_GROUPS.operacao}
        icon={<Presentation className="size-6 text-primary" aria-hidden />}
        description={`${data.event.title} · monte a apresentação comercial do evento com prévia ao vivo, importe cotas e compartilhe o link público com potenciais patrocinadores.`}
        breadcrumbs={[
          { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
          { label: 'Administração', href: tenantPath(tenantSlug, '/administracao') },
          { label: 'Eventos', href: tenantPath(tenantSlug, '/administracao/eventos') },
          { label: data.event.title, href: tenantPath(tenantSlug, `/administracao/eventos/${eventId}`) },
          {
            label: 'Patrocinadores',
            href: tenantPath(tenantSlug, `/administracao/eventos/${eventId}/patrocinadores`),
          },
          { label: 'Mídia Kit' },
        ]}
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
