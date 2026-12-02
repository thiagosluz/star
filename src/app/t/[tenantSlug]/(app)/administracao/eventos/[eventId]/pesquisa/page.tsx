import dynamicLoader from 'next/dynamic';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { BarChart3, MessageSquareHeart, Settings2 } from 'lucide-react';

import { requirePagePermission } from '@/lib/auth/guard-page';
import { requireUuidParam } from '@/lib/validation/id';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { publicBaseUrl } from '@/lib/public-url';
import { getEventSurveyForAdmin } from '@/lib/surveys/survey-service';
import { saveEventSurveyAction } from '@/app/actions/survey-actions';
import { PageHeader, PageSkeleton } from '@/components/ui';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';

const SurveyBuilder = dynamicLoader(
  () => import('@/components/surveys/survey-builder').then((mod) => mod.SurveyBuilder),
  {
    loading: () => <PageSkeleton variant="event" label="Carregando construtor de pesquisa…" />,
  },
);

const SurveyAnalyticsPanel = dynamicLoader(
  () =>
    import('@/components/surveys/survey-analytics-panel').then((mod) => mod.SurveyAnalyticsPanel),
  {
    loading: () => <PageSkeleton variant="dashboard" label="Carregando painel analítico…" />,
  },
);

export const metadata = { title: 'Pesquisa de satisfação' };
export const dynamic = 'force-dynamic';

/**
 * Painel da Pesquisa de Satisfação Pós-Evento (FASE 153 + FASE 154).
 *
 * Duas abas por URL:
 *   • `?aba=configurar` (padrão) → construtor de perguntas, status, certificado e XP;
 *   • `?aba=resultados` → gráficos de NPS/estrelas/critérios, temas, feedbacks e PDF/CSV.
 */
export default async function AdminEventSurveyPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantSlug: string; eventId: string }>;
  searchParams: Promise<{ aba?: string }>;
}) {
  const resolved = await params;
  const { aba } = await searchParams;
  const eventId = requireUuidParam(resolved, 'eventId');
  const { tenantSlug } = resolved;

  const { tenantId } = await requirePagePermission({
    tenantSlug,
    permission: PERMISSIONS.EVENT_UPDATE,
    allowedScopes: ['TENANT', 'EVENT'],
  });

  const data = await getEventSurveyForAdmin(tenantId, eventId);
  if (!data) notFound();

  const activeTab = aba === 'resultados' ? 'resultados' : 'configurar';
  const baseHref = tenantPath(tenantSlug, `/administracao/eventos/${eventId}/pesquisa`);
  const publicPath = tenantPath(tenantSlug, `/eventos/${data.event.slug}/pesquisa`);
  const publicUrl = `${publicBaseUrl()}${publicPath}`;

  return (
    <main className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="Pesquisa de satisfação"
        eyebrow={TENANT_NAV_GROUPS.operacao}
        icon={<MessageSquareHeart className="size-6 text-primary" aria-hidden />}
        description={`${data.event.title} · colete NPS, avaliação por critério, gráficos de satisfação e relatório executivo pós-evento.`}
        breadcrumbs={[
          { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
          { label: 'Administração', href: tenantPath(tenantSlug, '/administracao') },
          { label: 'Eventos', href: tenantPath(tenantSlug, '/administracao/eventos') },
          {
            label: data.event.title,
            href: tenantPath(tenantSlug, `/administracao/eventos/${eventId}`),
          },
          { label: 'Pesquisa de satisfação' },
        ]}
      />

      <nav className="flex flex-wrap gap-2 border-b border-border pb-3" aria-label="Seções da pesquisa">
        <Link
          href={`${baseHref}?aba=configurar`}
          data-testid="survey-tab-configurar"
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition ${
            activeTab === 'configurar'
              ? 'bg-primary text-primary-foreground'
              : 'border border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground'
          }`}
        >
          <Settings2 className="size-3.5" aria-hidden />
          Configurar pesquisa
        </Link>

        <Link
          href={`${baseHref}?aba=resultados`}
          data-testid="survey-tab-resultados"
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition ${
            activeTab === 'resultados'
              ? 'bg-primary text-primary-foreground'
              : 'border border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground'
          }`}
        >
          <BarChart3 className="size-3.5" aria-hidden />
          Resultados e análises ({data.metrics.totalResponses})
        </Link>
      </nav>

      {activeTab === 'resultados' ? (
        <SurveyAnalyticsPanel
          tenantSlug={tenantSlug}
          eventId={eventId}
          anonymousResponses={data.survey.anonymousResponses}
          report={data.analytics}
        />
      ) : (
        <SurveyBuilder
          tenantSlug={tenantSlug}
          publicUrl={publicUrl}
          publicPath={publicPath}
          data={data}
          action={saveEventSurveyAction}
        />
      )}
    </main>
  );
}
