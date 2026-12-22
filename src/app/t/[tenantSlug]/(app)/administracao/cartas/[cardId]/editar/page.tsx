import { notFound } from 'next/navigation';
import { Layers } from 'lucide-react';

import { requirePagePermission } from '@/lib/auth/guard-page';
import { requireUuidParam } from '@/lib/validation/id';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { withTenant } from '@/lib/db/tenant-client';
import { getCardTemplateForEdit, listCardArtOptions } from '@/lib/admin/gamification-admin-service';
import { listAdminEvents } from '@/lib/admin/catalog-service';
import { AdminForm } from '@/components/admin/admin-form';
import { saveCardTemplateAction } from '@/app/actions/admin-actions';
import { confirmCardImageUploadAction, requestCardImageUploadAction } from '@/app/actions/card-image-actions';
import { PageHeader } from '@/components/ui';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';
import { CardFormFields, TRIGGER_OPTIONS } from '@/components/gamification/card-form-fields';

export const metadata = { title: 'Editar carta colecionável' };
export const dynamic = 'force-dynamic';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  EDIÇÃO DEDICADA DE CARTA COLECIONÁVEL (FASE 96 · ADR-404)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 *  Retira os N formulários de 26 campos e as N cópias do seletor de eventos de
 *  dentro de `<details>` na listagem `/administracao/cartas`, reduzindo o payload
 *  RSC e o HTML do catálogo de O(cartas × eventos) para O(cartas).
 *
 *  Carrega a carta e a lista de eventos em UMA única transação (`withTenant`) e
 *  responde 404 uniforme quando a carta não pertence à instituição ou está arquivada.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export default async function EditarCartaPage({
  params,
}: {
  params: Promise<{ tenantSlug: string; cardId: string }>;
}) {
  const resolvedParams = await params;
  const cardId = requireUuidParam(resolvedParams, 'cardId');
  const { tenantSlug } = resolvedParams;

  const { tenantId } = await requirePagePermission({
    tenantSlug,
    permission: PERMISSIONS.CARD_TEMPLATE_MANAGE,
  });

  const data = await withTenant(tenantId, async (tx) => {
    const card = await getCardTemplateForEdit(tenantId, cardId, tx);
    if (!card) return null;

    const events = await listAdminEvents(tenantId, tx);
    const artOptions = await listCardArtOptions(tenantId, tx);
    return { card, events, artOptions };
  });

  if (!data) notFound();

  const { card, events, artOptions } = data;

  const eventOptions = [
    { value: '', label: 'Carta da instituição (qualquer evento)' },
    ...events.map((event) => ({ value: event.id, label: event.title })),
  ];

  return (
    <main className="page-tabela space-y-6">
      <PageHeader
        title={`Editar carta: ${card.name}`}
        eyebrow={TENANT_NAV_GROUPS.operacao}
        icon={<Layers className="size-6 text-tier-epic" aria-hidden />}
        description="O que a pessoa faz para ganhar, com que chance, e como a carta aparece no álbum."
        breadcrumbs={[
          { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
          { label: 'Administração', href: tenantPath(tenantSlug, '/administracao') },
          { label: 'Cartas colecionáveis', href: tenantPath(tenantSlug, '/administracao/cartas') },
          { label: card.name },
        ]}
        backTestId="link-voltar-cartas"
      />

      <section
        className="space-y-6 rounded-xl border border-border bg-card p-6 shadow-sm"
        data-testid="edit-card-section"
      >
        <AdminForm
          action={saveCardTemplateAction}
          submitLabel="Salvar carta"
          testId={`card-form-${card.id}`}
          stickySubmit
          resetOnSuccess={false}
          backHref={tenantPath(tenantSlug, '/administracao/cartas')}
          backLabel="Voltar para Cartas"
        >
          <input type="hidden" name="tenantSlug" value={tenantSlug} />
          <input type="hidden" name="cardTemplateId" value={card.id} />
          <CardFormFields
            tenantSlug={tenantSlug}
            upload={{ request: requestCardImageUploadAction, confirm: confirmCardImageUploadAction }}
            triggerOptions={TRIGGER_OPTIONS}
            eventOptions={eventOptions}
            artOptions={artOptions}
            card={card}
          />
        </AdminForm>
      </section>
    </main>
  );
}

