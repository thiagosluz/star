import { notFound } from 'next/navigation';

import { getTenantContext, listPublicEvents } from '@/lib/events/event-repository';
import { isPubliclyVisible } from '@/domain/events/event-rules';
import { PublicEventList } from '@/components/tenancy/public-event-list';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';

export const metadata = { title: 'Eventos' };
export const dynamic = 'force-dynamic';

/**
 * ───────────────────────────────────────────────────────────────────────────────
 *  OS EVENTOS DA INSTITUIÇÃO SEM SAIR DA CONTA (F184 · ADR-655)
 * ───────────────────────────────────────────────────────────────────────────────
 *  "Eventos" no menu levava a `/t/<slug>/eventos` — a vitrine PÚBLICA, com outro
 *  cabeçalho e sem o menu lateral. Quem estava logado lia aquilo como "saí da
 *  conta". A lista é a MESMA (mesmo componente, mesma consulta, mesma régua de
 *  visibilidade); muda só a casca, que aqui é a do painel. O cartão continua
 *  levando à página do evento, que é onde a inscrição acontece — e o endereço
 *  público segue existindo para quem chega de fora.
 */
export default async function ExploreEventsPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ pagina?: string }>;
}) {
  const { tenantSlug } = await params;
  const { pagina } = await searchParams;

  const tenant = await getTenantContext(tenantSlug);
  if (!tenant) notFound();

  const page = await listPublicEvents(tenant.tenantId, { page: pagina });
  const events = page.events.filter((event) => isPubliclyVisible(event.status));

  return (
    <main className="page-tabela space-y-8" data-testid="explore-events">
      <PublicEventList
        tenantSlug={tenantSlug}
        tenantName={tenant.name}
        page={page}
        events={events}
        listPath="/explorar"
        eyebrow={TENANT_NAV_GROUPS.geral}
      />
    </main>
  );
}
