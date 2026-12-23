import { notFound } from 'next/navigation';

import { requireEventPage } from '@/lib/auth/guard-page';
import { requireUuidParam } from '@/lib/validation/id';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { loadDemandBoard } from '@/lib/events/demand-service';
import { Alert, PageHeader } from '@/components/ui';
import { eventAreaCrumb, eventScreen, eventTrail } from '@/components/shell/screens';
import { DemandsColumnsConfig } from '@/components/demands/demands-columns-config';

export const metadata = { title: 'Colunas do quadro' };
export const dynamic = 'force-dynamic';

/** As colunas do quadro de demandas (FASE 197 · ADR-706). */
export default async function DemandColumnsPage({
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
    permission: PERMISSIONS.DEMAND_TEAM_MANAGE,
  });

  /** A página só usa a CONTAGEM de cada coluna, então pede a menor janela de cartões. */
  const result = await loadDemandBoard({ tenantId, eventId, cardsPerColumn: 1 });
  if (!result.ok && result.code === 'NOT_FOUND') notFound();

  /** Recusa que não é "não encontrado" ainda abre a tela, com o motivo e o caminho de volta. */
  const eventTitle = result.ok ? result.board.eventTitle : 'Evento';

  return (
    <main className="page-formulario space-y-6">
      <PageHeader
        {...eventScreen('demandas', eventTitle)}
        title="Colunas do quadro"
        description="As etapas por onde uma demanda passa. A ordem daqui é a ordem do quadro."
        breadcrumbs={eventTrail(tenantSlug, { id: eventId, title: eventTitle }, eventAreaCrumb(tenantSlug, eventId, 'demandas'), { label: 'Colunas do quadro' })}
      />

      {result.ok ? (
        <DemandsColumnsConfig tenantSlug={tenantSlug} eventId={eventId} columns={result.board.columns} />
      ) : (
        <Alert tone="danger">{result.message}</Alert>
      )}
    </main>
  );
}
