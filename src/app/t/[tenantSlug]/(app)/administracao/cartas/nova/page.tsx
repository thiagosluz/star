import { Layers } from 'lucide-react';

import { requirePagePermission } from '@/lib/auth/guard-page';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { listAdminEvents } from '@/lib/admin/catalog-service';
import { listCardArtOptions } from '@/lib/admin/gamification-admin-service';
import { withTenant } from '@/lib/db/tenant-client';
import { AdminForm } from '@/components/admin/admin-form';
import { saveCardTemplateAction } from '@/app/actions/admin-actions';
import { confirmCardImageUploadAction, requestCardImageUploadAction } from '@/app/actions/card-image-actions';
import { PageHeader } from '@/components/ui';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';
import { CardFormFields, TRIGGER_OPTIONS } from '@/components/gamification/card-form-fields';

export const metadata = { title: 'Nova carta colecionável' };
export const dynamic = 'force-dynamic';

export default async function NovaCartaPage({
  params,
}: {
  params: Promise<{ tenantSlug: string }>;
}) {
  const { tenantSlug } = await params;

  const { tenantId } = await requirePagePermission({
    tenantSlug,
    permission: PERMISSIONS.CARD_TEMPLATE_MANAGE,
  });

  const { events, artOptions } = await withTenant(tenantId, async (tx) => ({
    events: await listAdminEvents(tenantId, tx),
    artOptions: await listCardArtOptions(tenantId, tx),
  }));

  const eventOptions = [
    { value: '', label: 'Carta da instituição (qualquer evento)' },
    ...events.map((event) => ({ value: event.id, label: event.title })),
  ];

  return (
    <main className="page-tabela space-y-6">
      <PageHeader
        title="Nova carta colecionável"
        eyebrow={TENANT_NAV_GROUPS.operacao}
        icon={<Layers className="size-6 text-tier-epic" aria-hidden />}
        description="O que a pessoa faz para ganhar, com que chance, e como a carta aparece no álbum."
        breadcrumbs={[
          { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
          { label: 'Administração', href: tenantPath(tenantSlug, '/administracao') },
          { label: 'Cartas colecionáveis', href: tenantPath(tenantSlug, '/administracao/cartas') },
          { label: 'Nova carta' },
        ]}
        backTestId="link-voltar-cartas"
      />

      <section
        className="space-y-6 rounded-xl border border-border bg-card p-6 shadow-sm"
        data-testid="create-card-section"
      >
        <AdminForm
          action={saveCardTemplateAction}
          submitLabel="Criar carta"
          testId="create-card"
          stickySubmit
          backHref={tenantPath(tenantSlug, '/administracao/cartas')}
          backLabel="Ver cartas"
        >
          <input type="hidden" name="tenantSlug" value={tenantSlug} />
          <CardFormFields
            tenantSlug={tenantSlug}
            upload={{ request: requestCardImageUploadAction, confirm: confirmCardImageUploadAction }}
            triggerOptions={TRIGGER_OPTIONS}
            eventOptions={eventOptions}
            artOptions={artOptions}
          />
        </AdminForm>
      </section>
    </main>
  );
}

