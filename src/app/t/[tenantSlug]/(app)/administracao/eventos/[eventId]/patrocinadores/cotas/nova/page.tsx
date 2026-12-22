import { notFound } from 'next/navigation';
import { Tags } from 'lucide-react';

import { requireEventPage } from '@/lib/auth/guard-page';
import { requireUuidParam } from '@/lib/validation/id';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { getAdminEvent } from '@/lib/admin/catalog-service';
import {
  DEFAULT_SPONSOR_LOGO_SCALE,
  buildEventSponsorsHref,
} from '@/domain/events/sponsor-rules';
import { AdminForm } from '@/components/admin/admin-form';
import { SponsorTierFormFields } from '@/components/admin/sponsor-tier-form-fields';
import { saveTierAction } from '@/app/actions/sponsor-actions';
import { PageHeader } from '@/components/ui';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';

export const metadata = { title: 'Nova cota de patrocínio' };
export const dynamic = 'force-dynamic';


/**
 * Rota dedicada para criação de cota de patrocínio (FASE 125).
 *
 * Isola o formulário visual (9 campos + amostras + prévia de cartão) fora do
 * cockpit principal de `/patrocinadores`.
 */
export default async function NewSponsorTierPage({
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

  const sponsorsBaseUrl = tenantPath(tenantSlug, `/administracao/eventos/${eventId}/patrocinadores`);
  const cotasUrl = buildEventSponsorsHref(sponsorsBaseUrl, { aba: 'cotas' });

  return (
    <main className="page-formulario space-y-8" data-testid="new-sponsor-tier-page">
      <PageHeader
        title="Nova cota de patrocínio"
        eyebrow={TENANT_NAV_GROUPS.operacao}
        description="Defina hierarquia na vitrine, limite de vagas, valor comercial, cor de destaque e tamanho da logo."
        breadcrumbs={[
          { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
          { label: 'Administração', href: tenantPath(tenantSlug, '/administracao') },
          { label: 'Eventos', href: tenantPath(tenantSlug, '/administracao/eventos') },
          { label: event.title, href: tenantPath(tenantSlug, `/administracao/eventos/${eventId}`) },
          { label: 'Patrocinadores', href: cotasUrl },
          { label: 'Nova cota' },
        ]}
      />


      <section
        className="space-y-4 rounded-xl border border-border bg-card p-6 shadow-sm"
        data-testid="create-tier-section"
      >
        <div className="flex items-center gap-2 border-b border-border pb-3">
          <Tags className="size-5 text-primary" aria-hidden />
          <div>
            <h2 className="text-base font-semibold">Configuração da cota</h2>
            <p className="text-xs text-muted-foreground">
              Menores valores em &ldquo;Ordem de exibição&rdquo; aparecem primeiro na página pública do evento.
            </p>
          </div>
        </div>

        <AdminForm
          action={saveTierAction}
          submitLabel="Criar cota"
          testId="create-tier"
          backHref={cotasUrl}
          backLabel="Ver cotas"
          compact
        >
          <input type="hidden" name="tenantSlug" value={tenantSlug} />
          <input type="hidden" name="eventId" value={eventId} />

          <SponsorTierFormFields
            mode="create"
            testPrefix="tier-style-new"
            initial={{
              key: 'CUSTOM',
              name: '',
              rank: 0,
              maxSponsors: 0,
              priceCents: 0,
              currency: 'BRL',
              description: null,
              color: null,
              logoScale: DEFAULT_SPONSOR_LOGO_SCALE,
              benefits: [],
            }}
          />
        </AdminForm>
      </section>
    </main>
  );
}
