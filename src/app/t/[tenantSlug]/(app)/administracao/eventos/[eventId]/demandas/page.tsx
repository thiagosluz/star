import Link from 'next/link';
import { notFound } from 'next/navigation';
import { LayoutGrid } from 'lucide-react';

import { requirePagePermission } from '@/lib/auth/guard-page';
import { requireUuidParam } from '@/lib/validation/id';
import { can } from '@/domain/rbac/authorization';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { getAdminEvent } from '@/lib/admin/catalog-service';
import {
  DemandViewSwitcher,
  isDemandView,
  type DemandViewFilters,
} from '@/components/admin/demand-view-switcher';
import { PageHeader } from '@/components/ui';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';
import { DemandBoardSection } from '@/components/demands/demand-board-section';

export const metadata = { title: 'Demandas do evento' };
export const dynamic = 'force-dynamic';

/**
 * Quadro de demandas internas do evento (FASE 38) com vistas Kanban, Gantt e
 * Calendário (FASE 57) compartilhando a mesma leitura filtrada do servidor. O quadro
 * vive em `DemandBoardSection` e NÃO é transmitido em partes: ver ADR-622.
 */
export default async function EventDemandsPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantSlug: string; eventId: string }>;
  searchParams: Promise<{
    responsavel?: string;
    equipe?: string;
    situacao?: string;
    busca?: string;
    cartoes?: string;
    vista?: string;
    de?: string;
    mes?: string;
  }>;
}) {
  const resolvedParams = await params;
  const eventId = requireUuidParam(resolvedParams, 'eventId');
  const { tenantSlug } = resolvedParams;
  const { responsavel, equipe, situacao, busca, cartoes, vista, de, mes } = await searchParams;

  // Instante único garante consistência entre situação do cartão, Gantt e calendário.
  const now = new Date();
  const { tenantId, principal } = await requirePagePermission({
    tenantSlug,
    permission: PERMISSIONS.DEMAND_READ,
    allowedScopes: ['TENANT', 'EVENT'],
  });

  const event = await getAdminEvent(tenantId, eventId);
  if (!event) notFound();

  const allowed = (permission: (typeof PERMISSIONS)[keyof typeof PERMISSIONS]): boolean =>
    can(principal, permission, { scope: 'EVENT', eventId }) ||
    can(principal, permission, { scope: 'TENANT' });

  const canManage = allowed(PERMISSIONS.DEMAND_MANAGE);
  const canConfigure = allowed(PERMISSIONS.DEMAND_TEAM_MANAGE);

  /** A vista e os filtros que o seletor precisa saem da URL, sem esperar o quadro. */
  const view = isDemandView(vista) ? vista : 'kanban';
  const filters: DemandViewFilters = {
    responsavel,
    equipe,
    situacao,
    busca,
    cartoes,
  };

  return (
    <main className="mx-auto max-w-7xl space-y-8">
      <PageHeader
        title="Demandas do evento"
        eyebrow={TENANT_NAV_GROUPS.operacao}
        icon={<LayoutGrid className="size-5" aria-hidden />}
        description={`${event.title} · o que a equipe precisa fazer, quem está com cada frente e o que está atrasado.`}
        breadcrumbs={[
          { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
          {
            label: 'Administração',
            href: tenantPath(tenantSlug, '/administracao'),
          },
          {
            label: 'Eventos',
            href: tenantPath(tenantSlug, '/administracao/eventos'),
          },
          {
            label: event.title,
            href: tenantPath(tenantSlug, `/administracao/eventos/${eventId}`),
          },
          { label: 'Demandas do evento' },
        ]}
      />

      <p className="text-xs text-muted-foreground">
        <Link
          href={tenantPath(tenantSlug, `/administracao/eventos/${eventId}/equipes`)}
          className="underline"
        >
          Equipes do evento
        </Link>{' '}
        · as pessoas atribuídas saem da equipe ativa da instituição.
      </p>

      <DemandViewSwitcher
        tenantSlug={tenantSlug}
        eventId={eventId}
        current={view}
        filters={filters}
      />

      <DemandBoardSection
        tenantSlug={tenantSlug}
        tenantId={tenantId}
        eventId={eventId}
        canManage={canManage}
        canConfigure={canConfigure}
        now={now}
        query={{
          responsavel,
          equipe,
          situacao,
          busca,
          cartoes,
          vista,
          de,
          mes,
        }}
      />

      <p className="text-xs text-muted-foreground">
        <Link
          href={tenantPath(tenantSlug, `/administracao/eventos/${eventId}`)}
          className="underline"
        >
          Voltar ao painel do evento
        </Link>
      </p>
    </main>
  );
}
