import Link from 'next/link';
import { ArrowLeft, ListChecks } from 'lucide-react';

import { requirePagePermission } from '@/lib/auth/guard-page';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { withTenant } from '@/lib/db/tenant-client';
import { listCardTemplates, listMissionPrerequisiteOptions, listMissionTrackOptions } from '@/lib/admin/gamification-admin-service';
import { listAdminEvents } from '@/lib/admin/catalog-service';
import { AdminForm } from '@/components/admin/admin-form';
import { saveMissionAction } from '@/app/actions/admin-actions';
import { PageHeader } from '@/components/ui';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';
import { MissionFormFields } from '@/components/gamification/mission-form-fields';

export const metadata = { title: 'Nova missão' };
export const dynamic = 'force-dynamic';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  CADASTRO DEDICADO DE MISSÃO (FASE 97 · ADR-409)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 *  Isola o formulário de 15 campos de missão em página dedicada (`/missoes/nova`),
 *  transformando `/administracao/missoes` em um cockpit limpo e carregando cartas
 *  de recompensa e eventos em UMA única transação (`withTenant`).
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export default async function NovaMissaoPage({
  params,
}: {
  params: Promise<{ tenantSlug: string }>;
}) {
  const { tenantSlug } = await params;

  const { tenantId } = await requirePagePermission({
    tenantSlug,
    permission: PERMISSIONS.TASK_MANAGE,
  });

  const { cards, events, tracks, prerequisites, timezone } = await withTenant(tenantId, async (tx) => {
    const loadedCards = await listCardTemplates(tenantId, 'ATIVOS', tx);
    const loadedEvents = await listAdminEvents(tenantId, tx);
    const loadedTracks = await listMissionTrackOptions(tenantId, tx);
    const loadedPrerequisites = await listMissionPrerequisiteOptions(tenantId, null, tx);
    const tenant = await tx.tenant.findUnique({ where: { id: tenantId }, select: { timezone: true } });
    return { cards: loadedCards, events: loadedEvents, tracks: loadedTracks, prerequisites: loadedPrerequisites, timezone: tenant?.timezone ?? 'UTC' };
  });

  const eventOptions = [
    { value: '', label: 'Missão da instituição (vale em qualquer evento)' },
    ...events.map((event) => ({ value: event.id, label: event.title })),
  ];

  const cardOptions = [
    { value: '', label: 'Sem carta de recompensa' },
    ...cards
      .filter((card) => card.trigger === 'MANUAL_GRANT')
      .map((card) => ({ value: card.id, label: card.name })),
  ];

  const missionsUrl = tenantPath(tenantSlug, '/administracao/missoes');

  return (
    <main className="max-w-4xl space-y-6" data-testid="new-mission-page">
      <PageHeader
        title="Nova missão"
        eyebrow={TENANT_NAV_GROUPS.operacao}
        icon={<ListChecks className="size-6 text-primary" aria-hidden />}
        description="O que a pessoa faz, quantas vezes, até quando — e o que ganha ao resgatar."
        breadcrumbs={[
          { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
          { label: 'Administração', href: tenantPath(tenantSlug, '/administracao') },
          { label: 'Missões', href: missionsUrl },
          { label: 'Nova missão' },
        ]}
      />

      <div>
        <Link
          href={missionsUrl}
          className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
          data-testid="link-voltar-missoes"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Voltar para Missões
        </Link>
      </div>

      <section
        className="space-y-6 rounded-xl border border-border bg-card p-6 shadow-sm"
        data-testid="create-mission-section"
      >
        <div className="border-b border-border pb-4">
          <h2 className="text-lg font-semibold tracking-tight text-foreground">
            Definição da missão
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Escolha o que a pessoa precisa fazer, quantas vezes e o que ela ganha. A missão
            aparece em Conquistas com um botão que leva até onde a ação acontece.
          </p>
        </div>

        <AdminForm
          action={saveMissionAction}
          submitLabel="Criar missão"
          testId="create-mission"
          backHref={missionsUrl}
          backLabel="Ver missões"
        >
          <input type="hidden" name="tenantSlug" value={tenantSlug} />
          <MissionFormFields
            eventOptions={eventOptions}
            cardOptions={cardOptions}
            trackOptions={tracks}
            prerequisiteOptions={prerequisites}
            timezone={timezone}
          />
        </AdminForm>
      </section>
    </main>
  );
}

