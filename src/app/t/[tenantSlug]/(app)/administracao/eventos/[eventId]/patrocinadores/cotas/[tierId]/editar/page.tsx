import { notFound } from 'next/navigation';
import { Tags } from 'lucide-react';

import { requireEventPage } from '@/lib/auth/guard-page';
import { requireUuidParam } from '@/lib/validation/id';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { pluralPt } from '@/domain/shared/text-rules';
import { getAdminEvent } from '@/lib/admin/catalog-service';
import { getSponsorTierForEdit } from '@/lib/admin/sponsor-service';
import {
  buildEventSponsorsHref,
} from '@/domain/events/sponsor-rules';
import { AdminForm } from '@/components/admin/admin-form';
import { SponsorTierFormFields } from '@/components/admin/sponsor-tier-form-fields';
import { saveTierAction } from '@/app/actions/sponsor-actions';
import { PageHeader } from '@/components/ui';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';

export const metadata = { title: 'Editar cota de patrocínio' };
export const dynamic = 'force-dynamic';


/**
 * Rota dedicada para edição de cota de patrocínio (FASE 125).
 */
export default async function EditSponsorTierPage({
  params,
}: {
  params: Promise<{ tenantSlug: string; eventId: string; tierId: string }>;
}) {
  const resolvedParams = await params;
  const eventId = requireUuidParam(resolvedParams, 'eventId');
  const tierId = requireUuidParam(resolvedParams, 'tierId');
  const { tenantSlug } = resolvedParams;

  const { tenantId } = await requireEventPage({
    tenantSlug,
    eventId,
    permission: PERMISSIONS.SPONSOR_MANAGE,
  });

  const [event, tier] = await Promise.all([
    getAdminEvent(tenantId, eventId),
    getSponsorTierForEdit(tenantId, eventId, tierId),
  ]);

  if (!event || !tier) notFound();

  const sponsorsBaseUrl = tenantPath(tenantSlug, `/administracao/eventos/${eventId}/patrocinadores`);
  const cotasUrl = buildEventSponsorsHref(sponsorsBaseUrl, { aba: 'cotas' });

  return (
    <main className="page-formulario space-y-8" data-testid="edit-sponsor-tier-page">
      <PageHeader
        title={`Editar cota: ${tier.name}`}
        eyebrow={TENANT_NAV_GROUPS.operacao}
        description={`${pluralPt(tier.sponsorCount, 'patrocinador vinculado', 'patrocinadores vinculados')} · ${tier.maxSponsors === 0 ? 'vagas ilimitadas' : `limite ${tier.maxSponsors}`}`}
        breadcrumbs={[
          { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
          { label: 'Administração', href: tenantPath(tenantSlug, '/administracao') },
          { label: 'Eventos', href: tenantPath(tenantSlug, '/administracao/eventos') },
          { label: event.title, href: tenantPath(tenantSlug, `/administracao/eventos/${eventId}`) },
          { label: 'Patrocinadores', href: cotasUrl },
          { label: tier.name },
        ]}
      />


      <section
        className="space-y-4 rounded-xl border border-border bg-card p-6 shadow-sm"
        data-testid="edit-tier-section"
      >
        <div className="flex items-center gap-2 border-b border-border pb-3">
          <Tags className="size-5 text-primary" aria-hidden />
          <div>
            <h2 className="text-base font-semibold">Dados e estilo da cota</h2>
            <p className="text-xs text-muted-foreground">
              Reduzir o limite abaixo dos patrocinadores já vinculados é recusado para preservar a coerência da vitrine.
            </p>
          </div>
        </div>

        <AdminForm
          action={saveTierAction}
          submitLabel="Salvar cota"
          testId={`tier-form-${tier.id}`}
          backHref={cotasUrl}
          backLabel="Ver cotas"
          compact
        >
          <input type="hidden" name="tenantSlug" value={tenantSlug} />
          <input type="hidden" name="eventId" value={eventId} />
          <input type="hidden" name="tierId" value={tier.id} />

          <SponsorTierFormFields
            mode="edit"
            testPrefix={`tier-style-${tier.id}`}
            initial={{
              key: tier.key,
              name: tier.name,
              rank: tier.rank,
              maxSponsors: tier.maxSponsors,
              priceCents: tier.priceCents,
              currency: tier.currency,
              description: tier.description,
              color: tier.color,
              logoScale: tier.logoScale,
              benefits: tier.benefits,
            }}
          />
        </AdminForm>
      </section>
    </main>
  );
}
