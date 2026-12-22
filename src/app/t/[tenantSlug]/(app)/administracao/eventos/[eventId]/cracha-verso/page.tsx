import Link from 'next/link';
import { notFound } from 'next/navigation';
import { IdCard } from 'lucide-react';

import { requireEventPage } from '@/lib/auth/guard-page';
import { requireUuidParam } from '@/lib/validation/id';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { getAdminEvent } from '@/lib/admin/catalog-service';
import { withTenant } from '@/lib/db/tenant-client';
import { saveEventBadgeBackAction } from '@/app/actions/badge-back-actions';
import {
  confirmAssetUploadAction,
  requestAssetUploadAction,
} from '@/app/actions/landing-actions';
import { PageHeader } from '@/components/ui';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';
import { EventBadgeBackPanel } from '@/components/admin/event-badge-back-panel';

export const metadata = { title: 'Verso do crachá' };
export const dynamic = 'force-dynamic';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  VERSO DO CRACHÁ VIRTUAL — TELA PRÓPRIA (FASE 183)
 *
 *  Morava no fim de "Dados do evento", entre o nome e as datas — longe de quem cuida
 *  do crachá. Agora é uma tela do evento, aberta a partir de Credenciamento → Crachás
 *  ("Personalizar verso do crachá"). A permissão é a mesma de antes (`event:update`,
 *  a da action), e o painel é o mesmo componente da F163.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export default async function EventBadgeBackPage({
  params,
}: {
  params: Promise<{ tenantSlug: string; eventId: string }>;
}) {
  const resolvedParams = await params;
  const eventId = requireUuidParam(resolvedParams, 'eventId');
  const { tenantSlug } = resolvedParams;

  const { tenantId, tenantName } = await requireEventPage({
    tenantSlug,
    eventId,
    permission: PERMISSIONS.EVENT_UPDATE,
  });

  const [event, eventSponsors] = await Promise.all([
    getAdminEvent(tenantId, eventId),
    withTenant(tenantId, (tx) =>
      tx.sponsor.findMany({
        where: { tenantId, eventId, isActive: true },
        orderBy: { name: 'asc' },
        select: { id: true, name: true, logoUrl: true, tier: { select: { name: true } } },
      }),
    ),
  ]);
  if (!event) notFound();

  return (
    <main className="page-formulario space-y-8" data-testid="event-badge-back-page">
      <PageHeader
        title="Verso do crachá virtual"
        eyebrow={TENANT_NAV_GROUPS.operacao}
        icon={<IdCard className="size-6 text-primary" aria-hidden />}
        description="O verso giratório do crachá no celular do participante: arte, efeito foil, Wi-Fi do evento, avisos rápidos e patrocinador master."
        breadcrumbs={[
          { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
          { label: 'Credenciamento', href: tenantPath(tenantSlug, '/credenciamento') },
          { label: 'Crachás', href: tenantPath(tenantSlug, `/credenciamento/crachas?evento=${eventId}`) },
          { label: 'Verso do crachá' },
        ]}
      />

      <section
        id="cracha-verso"
        className="space-y-4 rounded-xl border border-border bg-card p-6 shadow-sm"
        data-testid="event-badge-back-section"
        aria-label={`Verso do crachá — ${event.title}`}
      >
        <EventBadgeBackPanel
          tenantSlug={tenantSlug}
          eventId={event.id}
          eventTitle={event.title}
          tenantName={tenantName}
          initialConfig={event.badgeBack}
          sponsors={eventSponsors.map((sponsor) => ({
            id: sponsor.id,
            name: sponsor.name,
            logoUrl: sponsor.logoUrl,
            tierName: sponsor.tier?.name ?? null,
          }))}
          action={saveEventBadgeBackAction}
          requestUploadAction={requestAssetUploadAction}
          confirmUploadAction={confirmAssetUploadAction}
        />
      </section>

      <p className="text-xs text-muted-foreground">
        Os crachás impressos e os códigos ficam em{' '}
        <Link
          href={tenantPath(tenantSlug, `/credenciamento/crachas?evento=${eventId}`)}
          className="underline underline-offset-4"
        >
          Crachás
        </Link>
        .
      </p>
    </main>
  );
}
