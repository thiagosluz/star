import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Contact, FileDown, FileSpreadsheet, IdCard } from 'lucide-react';

import { requireEventPage } from '@/lib/auth/guard-page';
import { requireUuidParam } from '@/lib/validation/id';
import { can } from '@/domain/rbac/authorization';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { pluralPt } from '@/domain/shared/text-rules';
import { isUuid } from '@/domain/validation/id-rules';
import { canExportEventData } from '@/domain/exports/export-rules';
import { formatEventPeriod } from '@/domain/events/event-rules';
import {
  computeEventOverviewSummary,
  EMPTY_EVENT_OVERVIEW_DB_METRICS,
} from '@/domain/events/event-overview-rules';
import { EMPTY_EVENT_AREA_COUNTS } from '@/domain/events/event-areas';
import {
  parseEventParticipantCertFilter,
  parseEventParticipantPage,
  parseEventParticipantSort,
  parseEventParticipantStatus,
} from '@/domain/events/event-participants-rules';
import { getAdminEvent } from '@/lib/admin/catalog-service';
import { getEventAreaCounts } from '@/lib/events/event-area-counts';
import { listEventParticipants } from '@/lib/events/event-participants-service';
import {
  getDataExport,
  listRecentDataExports,
  type ExportRecordView,
} from '@/lib/exports/export-service';
import { EventOverviewCharts, EventOverviewKpis } from '@/components/admin/event-overview-panel';
import { EventExportPanel } from '@/components/exports/event-export-panel';
import { EventParticipantsToolbar } from '@/components/admin/event-participants-toolbar';
import { EventParticipantsTable } from '@/components/admin/event-participants-table';
import { PageHeader, SectionHeading } from '@/components/ui';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';

export const metadata = { title: 'Participantes do evento' };
export const dynamic = 'force-dynamic';

const RECENT_EVENT_EXPORTS_LIMIT = 5;

function buildPageHref(
  baseHref: string,
  searchParams: Record<string, string | string[] | undefined>,
  page: number,
): string {
  const qs = new URLSearchParams();
  for (const [key, val] of Object.entries(searchParams)) {
    if (key === 'pagina' || key === 'exportacao' || key === 'erro' || key === 'revogada') continue;
    const v = Array.isArray(val) ? val[0] : val;
    if (v && v.trim().length > 0) qs.set(key, v);
  }
  if (page > 1) qs.set('pagina', String(page));
  const s = qs.toString();
  return s ? `${baseHref}?${s}#lista-participantes` : `${baseHref}#lista-participantes`;
}

function buildPdfQueryString(
  eventId: string,
  searchParams: Record<string, string | string[] | undefined>,
): string {
  const qs = new URLSearchParams({ eventId });
  for (const [key, val] of Object.entries(searchParams)) {
    if (key === 'pagina' || key === 'exportacao' || key === 'erro' || key === 'revogada') continue;
    const v = Array.isArray(val) ? val[0] : val;
    if (v && v.trim().length > 0) qs.set(key, v);
  }
  return qs.toString();
}

export default async function EventParticipantsPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantSlug: string; eventId: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const resolvedParams = await params;
  const eventId = requireUuidParam(resolvedParams, 'eventId');
  const { tenantSlug } = resolvedParams;

  const { tenantId, principal } = await requireEventPage({
    tenantSlug,
    eventId,
    permission: PERMISSIONS.PARTICIPANT_READ,
  });

  const sp = (await searchParams) ?? {};
  const strParam = (k: string): string | undefined => {
    const val = sp[k];
    return Array.isArray(val) ? val[0] : val;
  };

  const query = strParam('busca') ?? '';
  const status = parseEventParticipantStatus(strParam('status'));
  const rawActivityId = strParam('atividade') ?? '';
  const activityId = isUuid(rawActivityId) ? rawActivityId : '';
  const certificate = parseEventParticipantCertFilter(strParam('certificado'));
  const sort = parseEventParticipantSort(strParam('ordem'));
  const page = parseEventParticipantPage(strParam('pagina'));
  const onlyDuplicates = strParam('duplicados') === '1';
  const onlyNeedsAttention = strParam('atencao') === '1';
  const onlyWithoutCredential = strParam('semCracha') === '1';
  const exportacao = strParam('exportacao');
  const erro = strParam('erro');

  const formFilters: Record<string, string> = {};
  for (const [key, val] of Object.entries(sp)) {
    if (!key.startsWith('form_')) continue;
    const v = Array.isArray(val) ? val[0] : val;
    if (v && v.trim().length > 0) {
      formFilters[key.slice('form_'.length)] = v.trim();
    }
  }

  const podeExportarDados = canExportEventData(principal, eventId);
  const canManageCredentials =
    can(principal, PERMISSIONS.ATTENDANCE_MANAGE, { scope: 'TENANT' }) === true ||
    can(principal, PERMISSIONS.ATTENDANCE_MANAGE, { scope: 'EVENT', eventId }) === true;
  const canManageRegistrations =
    can(principal, PERMISSIONS.REGISTRATION_UPDATE_ANY, { scope: 'TENANT' }) === true ||
    can(principal, PERMISSIONS.REGISTRATION_UPDATE_ANY, { scope: 'EVENT', eventId }) === true;
  const canIssueCertificate =
    can(principal, PERMISSIONS.CERTIFICATE_ISSUE, { scope: 'TENANT' }) === true ||
    can(principal, PERMISSIONS.CERTIFICATE_ISSUE, { scope: 'EVENT', eventId }) === true;
  const canOpenProfile = can(principal, PERMISSIONS.PARTICIPANT_READ, { scope: 'TENANT' });
  const canMessageParticipant =
    can(principal, PERMISSIONS.PARTICIPANT_MESSAGE, { scope: 'TENANT' }) === true;

  const [event, contagensLidas, participantsResult, recentExportsTuple] = await Promise.all([
    getAdminEvent(tenantId, eventId),
    getEventAreaCounts({ tenantId, eventId }),
    listEventParticipants({
      tenantId,
      eventId,
      query,
      status,
      activityId: activityId || undefined,
      certificate,
      onlyDuplicates,
      onlyNeedsAttention,
      onlyWithoutCredential,
      formFilters,
      sort,
      page,
    }),
    podeExportarDados
      ? Promise.all([
          listRecentDataExports({ tenantId, kind: 'PARTICIPANTS_CSV', eventId, limit: 30 }),
          listRecentDataExports({ tenantId, kind: 'ATTENDANCES_CSV', eventId, limit: 30 }),
          exportacao && isUuid(exportacao)
            ? getDataExport({ tenantId, eventId, exportId: exportacao })
            : Promise.resolve(null),
        ])
      : Promise.resolve([[], [], null] as [ExportRecordView[], ExportRecordView[], ExportRecordView | null]),
  ]);

  if (!event || !participantsResult.ok) notFound();

  const { data } = participantsResult;
  const pendingConfirmations = event.activities.reduce(
    (total, activity) => total + activity.pendingConfirmations,
    0,
  );
  const contagens = {
    ...(contagensLidas.ok ? contagensLidas.counts : EMPTY_EVENT_AREA_COUNTS),
    pendingConfirmations,
  };
  const overviewMetrics = contagensLidas.ok
    ? contagensLidas.overview
    : EMPTY_EVENT_OVERVIEW_DB_METRICS;

  const effectiveConfirmedCount =
    contagensLidas.ok && contagensLidas.hasRegistrationRows
      ? overviewMetrics.confirmedRegistrations
      : event.registrationCount;

  const overviewSummary = computeEventOverviewSummary({
    eventCapacity: event.capacity,
    eventConfirmedCount: effectiveConfirmedCount,
    activities: event.activities,
    areaCounts: contagens,
    overviewMetrics,
    pendingConfirmationsTotal: pendingConfirmations,
    canViewFinance: false,
    readiness: { doneCount: 0, totalCount: 0, allReady: true },
  });

  const [recentesParticipantes, recentesPresencas, pedido] = recentExportsTuple;
  const createdExport = pedido && pedido.eventId === event.id ? pedido : null;
  const exportacoesRecentes = [...recentesParticipantes, ...recentesPresencas]
    .filter((registro) => registro.eventId === event.id)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, RECENT_EVENT_EXPORTS_LIMIT);

  const baseHref = tenantPath(tenantSlug, `/administracao/eventos/${event.id}/participantes`);
  /**
   * Arquivo gerado é `<a>`, nunca `<Link>` (F198 · ADR-708): o Next busca o destino de um
   * `<Link>` antes do clique, e só abrir esta tela marcava os crachás como impressos e
   * gravava uma exportação de dados pessoais na auditoria.
   */
  const badgesSheetHref = `/api/t/${tenantSlug}/credenciamento/crachas/folha?eventId=${event.id}`;
  const pdfListHref = `/api/t/${tenantSlug}/participantes/evento-pdf?${buildPdfQueryString(event.id, sp)}`;

  const participantsSummary =
    data.statusCounts.CANCELED > 0
      ? `${pluralPt(data.activeCount, 'participante ativo', 'participantes ativos')} · ${pluralPt(data.statusCounts.CANCELED, 'cancelado', 'cancelados')}`
      : pluralPt(data.activeCount, 'participante ativo', 'participantes ativos');

  return (
    <main className="page-tabela space-y-8">
      <PageHeader
        title="Participantes do evento"
        eyebrow={TENANT_NAV_GROUPS.operacao}
        icon={<Contact className="size-6 text-primary" aria-hidden />}
        description={`${event.title} · ${formatEventPeriod(event, event.timezone)} · ${participantsSummary}`}
        breadcrumbs={[
          { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
          { label: 'Administração', href: tenantPath(tenantSlug, '/administracao') },
          { label: 'Eventos', href: tenantPath(tenantSlug, '/administracao/eventos') },
          { label: event.title, href: tenantPath(tenantSlug, `/administracao/eventos/${event.id}`) },
          { label: 'Participantes' },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canManageCredentials ? (
              <a
                href={badgesSheetHref}
                target="_blank"
                rel="noreferrer"
                data-testid="event-participants-print-badges"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground shadow-xs transition hover:bg-muted"
              >
                <IdCard className="size-3.5 text-primary" aria-hidden />
                Etiquetas para crachá
              </a>
            ) : null}

            <a
              href={pdfListHref}
              target="_blank"
              rel="noreferrer"
              data-testid="event-participants-export-pdf"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground shadow-xs transition hover:bg-muted"
            >
              <FileDown className="size-3.5 text-primary" aria-hidden />
              Gerar PDF
            </a>

            {podeExportarDados ? (
              <a
                href="#exportar-csv"
                data-testid="event-participants-jump-csv"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground shadow-xs transition hover:bg-muted"
              >
                <FileSpreadsheet className="size-3.5 text-primary" aria-hidden />
                Exportar CSV
              </a>
            ) : null}
          </div>
        }
      />

      {/* Panorama de público (KPIs + Gráficos clicáveis) */}
      <section className="space-y-4" aria-labelledby="panorama-participacao">
        <SectionHeading
          id="panorama-participacao"
          title="Panorama de participação"
          description="Resumo de inscrições, comparecimento, produção e ocupação da programação. Clique nos status do funil ou em uma atividade para filtrar a lista."
        />
        <EventOverviewKpis
          tenantSlug={tenantSlug}
          eventId={event.id}
          summary={overviewSummary}
          showFinance={false}
          showParticipantsLink={false}
        />
        <EventOverviewCharts
          tenantSlug={tenantSlug}
          eventId={event.id}
          summary={overviewSummary}
          variant="participants"
          participantsBaseHref={baseHref}
        />
      </section>

      {/* Lista operacional de participantes do evento */}
      <section id="lista-participantes" className="space-y-4" aria-labelledby="titulo-lista-participantes">
        <SectionHeading
          id="titulo-lista-participantes"
          title="Inscritos e frequências"
          description={`Exibindo ${pluralPt(data.filteredCount, 'participante', 'participantes')} de ${pluralPt(data.totalCount, 'registro no evento', 'registros no evento')} (mínimo de presença para certificado: ${data.minAttendancePercent}%).`}
        />

        <EventParticipantsToolbar
          baseHref={baseHref}
          query={query}
          status={status}
          activityId={activityId}
          certificate={certificate}
          sort={sort}
          onlyDuplicates={onlyDuplicates}
          onlyNeedsAttention={onlyNeedsAttention}
          onlyWithoutCredential={onlyWithoutCredential}
          formFilters={formFilters}
          statusCounts={data.statusCounts}
          duplicateCount={data.duplicateCount}
          activities={data.activities}
          formFilterFacets={data.formFilterFacets}
        />

        <EventParticipantsTable
          tenantSlug={tenantSlug}
          eventId={event.id}
          eventTitle={event.title}
          eventTimezone={event.timezone}
          rows={data.rows}
          permissions={{
            canManageRegistrations,
            canManageCredentials,
            canIssueCertificate,
            canMessageParticipant,
            canOpenProfile,
          }}
        />

        {data.totalPages > 1 ? (
          <nav
            aria-label="Paginação de participantes do evento"
            data-testid="event-participants-pagination"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-xs"
          >
            <span className="text-muted-foreground">
              Página {data.page} de {data.totalPages} ({data.filteredCount} registros)
            </span>
            <div className="flex items-center gap-2">
              {data.page > 1 ? (
                <Link
                  href={buildPageHref(baseHref, sp, data.page - 1)}
                  className="rounded-md border border-border px-3 py-1.5 font-medium text-foreground hover:bg-muted"
                >
                  Anterior
                </Link>
              ) : null}
              {data.page < data.totalPages ? (
                <Link
                  href={buildPageHref(baseHref, sp, data.page + 1)}
                  className="rounded-md border border-border px-3 py-1.5 font-medium text-foreground hover:bg-muted"
                >
                  Próxima
                </Link>
              ) : null}
            </div>
          </nav>
        ) : null}
      </section>

      {/* Exportação auditada (CSV) */}
      {podeExportarDados ? (
        <section id="exportar-csv" className="space-y-3" aria-labelledby="titulo-exportar-csv">
          <SectionHeading
            id="titulo-exportar-csv"
            title="Exportar inscritos e presenças (CSV)"
            description="Planilhas auditadas deste evento (incluindo eventos em rascunho) com marca d'água e validade de 24 horas."
          />
          <div className="rounded-xl border border-border bg-card p-4 shadow-xs">
            <EventExportPanel
              tenantSlug={tenantSlug}
              eventId={event.id}
              principal={principal}
              returnTo={baseHref}
              created={createdExport}
              recent={exportacoesRecentes}
              error={erro ?? null}
            />
          </div>
        </section>
      ) : null}

      <p className="text-xs text-muted-foreground">
        O e-mail aparece mascarado nesta lista para proteção de dados; a abertura da ficha 360, a lista em PDF e as exportações em CSV ficam registradas na trilha de auditoria.
      </p>
    </main>
  );
}
