import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  CheckCircle2,
  Clock,
  FileDown,
  QrCode,
  Search,
  UserRound,
  Users,
} from 'lucide-react';

import { requireEventPage } from '@/lib/auth/guard-page';
import { requireUuidParam } from '@/lib/validation/id';
import { can } from '@/domain/rbac/authorization';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { canExportEventData } from '@/domain/exports/export-rules';
import { parseRosterFilterStatus, type RosterFilterStatus } from '@/domain/events/activity-roster-rules';
import { formatShortDatePtBr, formatTimePtBr } from '@/domain/shared/date-format';
import { formatWorkloadHuman } from '@/domain/events/schedule-ux-rules';
import { getActivityRoster } from '@/lib/events/activity-roster-service';
import { getDataExport, listRecentDataExports } from '@/lib/exports/export-service';
import { confirmRegistrationAction } from '@/app/actions/admin-actions';
import { Alert, Badge, PageHeader } from '@/components/ui';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';
import { ExportPanel } from '@/components/exports/export-panel';
import { InlineActionForm } from '@/components/admin/inline-action-form';

export const metadata = { title: 'Inscritos da atividade' };
export const dynamic = 'force-dynamic';

function plural(n: number, singular: string, pluralForm: string): string {
  return `${n} ${n === 1 ? singular : pluralForm}`;
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0];
  if (!first) return '?';
  const last = parts.length > 1 ? parts[parts.length - 1] : undefined;
  if (!last) return first.slice(0, 2).toUpperCase();
  return `${first[0] ?? ''}${last[0] ?? ''}`.toUpperCase();
}

export default async function ActivityRosterPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantSlug: string; eventId: string; activityId: string }>;
  searchParams: Promise<{
    status?: string;
    busca?: string;
    exportacao?: string;
    erro?: string;
  }>;
}) {
  const resolvedParams = await params;
  const eventId = requireUuidParam(resolvedParams, 'eventId');
  const activityId = requireUuidParam(resolvedParams, 'activityId');
  const { tenantSlug } = resolvedParams;
  const { status, busca, exportacao, erro } = await searchParams;

  const { tenantId, principal } = await requireEventPage({
    tenantSlug,
    eventId,
    permission: PERMISSIONS.EVENT_UPDATE,
  });

  const result = await getActivityRoster({ tenantId, eventId, activityId });
  if (!result.ok) notFound();

  const { roster } = result;
  const activeStatus = parseRosterFilterStatus(status);
  const searchTerm = (busca ?? '').trim();
  const searchLower = searchTerm.toLowerCase();

  const canConfirm =
    can(principal, PERMISSIONS.REGISTRATION_UPDATE_ANY, { scope: 'TENANT' }) === true ||
    can(principal, PERMISSIONS.REGISTRATION_UPDATE_ANY, { scope: 'EVENT', eventId }) === true;
  /** A ficha 360 é da instituição: quem é só deste evento não a abre (F199). */
  const canOpenProfile = can(principal, PERMISSIONS.PARTICIPANT_READ, { scope: 'TENANT' });
  const canExport = canExportEventData(principal, eventId);

  const [recentExports, createdExport] = canExport
    ? await Promise.all([
        listRecentDataExports({ tenantId, kind: 'ATTENDANCES_CSV', eventId }),
        exportacao ? getDataExport({ tenantId, eventId, exportId: exportacao }) : Promise.resolve(null),
      ])
    : [[], null];

  const filteredEntries = roster.entries.filter((entry) => {
    if (activeStatus !== 'ALL' && entry.filterBucket !== activeStatus) {
      return false;
    }
    if (searchLower.length > 0) {
      return (
        entry.name.toLowerCase().includes(searchLower) ||
        entry.emailMasked.toLowerCase().includes(searchLower)
      );
    }
    return true;
  });

  const basePath = tenantPath(
    tenantSlug,
    `/administracao/eventos/${eventId}/programacao/${activityId}/inscritos`,
  );

  const buildFilterHref = (nextStatus: RosterFilterStatus): string => {
    const qs = new URLSearchParams();
    if (nextStatus !== 'ALL') qs.set('status', nextStatus);
    if (searchTerm) qs.set('busca', searchTerm);
    const s = qs.toString();
    return s ? `${basePath}?${s}` : basePath;
  };

  const pdfHref = `/api/t/${tenantSlug}/programacao/lista-presenca?eventId=${eventId}&activityId=${activityId}`;
  const pdfWithPendingHref = `${pdfHref}&incluirPendentes=1`;

  const hasExportFeedback = Boolean(
    erro || (createdExport && createdExport.kind === 'ATTENDANCES_CSV'),
  );

  const exportPanel = canExport ? (
    <div id="exportar-presencas" className="scroll-mt-6">
      <ExportPanel
        tenantSlug={tenantSlug}
        kinds={['ATTENDANCES_CSV']}
        title="Exportar lista de presenças desta atividade (CSV)"
        returnTo={basePath}
        filters={{ evento: eventId, atividade: activityId }}
        error={erro ?? null}
        created={createdExport?.kind === 'ATTENDANCES_CSV' ? createdExport : null}
        recent={recentExports}
        testId="export-activity-attendances"
      />
    </div>
  ) : null;

  const statusTabs: readonly { key: RosterFilterStatus; label: string; count: number }[] = [
    { key: 'ALL', label: 'Todos', count: roster.summary.total },
    { key: 'CONFIRMED', label: 'Confirmados', count: roster.summary.confirmed },
    ...(roster.confirmationPolicy === 'REQUIRED' || roster.summary.pending > 0
      ? [{ key: 'PENDING' as const, label: 'Aguardando confirmação', count: roster.summary.pending }]
      : []),
    ...(roster.waitlistEnabled || roster.summary.waitlisted > 0
      ? [{ key: 'WAITLISTED' as const, label: 'Lista de espera', count: roster.summary.waitlisted }]
      : []),
    ...(roster.summary.canceled > 0
      ? [{ key: 'CANCELED' as const, label: 'Cancelados', count: roster.summary.canceled }]
      : []),
  ];

  const scheduleMeta = `${formatShortDatePtBr(roster.startsAt, roster.eventTimezone)} · ${formatTimePtBr(
    roster.startsAt,
    roster.eventTimezone,
  )}–${formatTimePtBr(roster.endsAt, roster.eventTimezone)} · ${formatWorkloadHuman(
    roster.workloadMinutes,
  )} · ${roster.roomName ?? 'Sem sala definida'}`;

  return (
    <main className="mx-auto max-w-6xl space-y-6" data-testid="activity-roster-page">
      <PageHeader
        title={`Inscritos — ${roster.activityTitle}`}
        eyebrow={TENANT_NAV_GROUPS.operacao}
        icon={<Users className="size-6 text-primary" aria-hidden />}
        description={scheduleMeta}
        breadcrumbs={[
          { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
          { label: 'Administração', href: tenantPath(tenantSlug, '/administracao') },
          { label: 'Eventos', href: tenantPath(tenantSlug, '/administracao/eventos') },
          { label: roster.eventTitle, href: tenantPath(tenantSlug, `/administracao/eventos/${eventId}`) },
          { label: 'Programação', href: tenantPath(tenantSlug, `/administracao/eventos/${eventId}/programacao`) },
          { label: 'Inscritos' },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={pdfHref}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="activity-roster-pdf"
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground shadow-sm transition hover:bg-primary/90"
            >
              <FileDown className="size-3.5" aria-hidden />
              Lista de presença (PDF)
            </a>
            {roster.summary.pending > 0 ? (
              <a
                href={pdfWithPendingHref}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="activity-roster-pdf-pending"
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-foreground shadow-xs transition hover:bg-muted"
              >
                <FileDown className="size-3.5 text-muted-foreground" aria-hidden />
                PDF (+ pendentes)
              </a>
            ) : null}
            {roster.checkInEnabled ? (
              <Link
                href={tenantPath(tenantSlug, `/credenciamento?evento=${eventId}`)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-foreground shadow-xs transition hover:bg-muted"
              >
                <QrCode className="size-3.5 text-primary" aria-hidden />
                Credenciamento
              </Link>
            ) : null}
          </div>
        }
      />

      {hasExportFeedback ? exportPanel : null}

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="activity-roster-summary">
        <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
          <p className="text-xs font-medium text-muted-foreground">Confirmados</p>
          <p className="mt-1 text-lg font-semibold text-foreground">
            {roster.summary.confirmed}
            {roster.capacity !== null ? (
              <span className="ml-1 text-xs font-normal text-muted-foreground">
                / {roster.capacity} vagas
              </span>
            ) : null}
          </p>
          {roster.summary.occupancyPercent !== null ? (
            <div className="mt-2 space-y-1">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary transition-all"
                  style={{ width: `${roster.summary.occupancyPercent}%` }}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                {roster.summary.remainingSeats === 0
                  ? 'Lotada'
                  : `${plural(roster.summary.remainingSeats ?? 0, 'vaga livre', 'vagas livres')}`}
              </p>
            </div>
          ) : (
            <p className="mt-0.5 text-xs text-muted-foreground">Sem limite de vagas</p>
          )}
        </div>

        <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
          <p className="text-xs font-medium text-muted-foreground">Confirmação de vaga</p>
          {roster.confirmationPolicy === 'REQUIRED' ? (
            <>
              <p
                className={`mt-1 text-lg font-semibold ${
                  roster.summary.pending > 0 ? 'text-warning-strong' : 'text-success-strong'
                }`}
              >
                {plural(roster.summary.pending, 'pendente', 'pendentes')}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {roster.summary.expired > 0
                  ? `${plural(roster.summary.expired, 'com prazo vencido', 'com prazo vencido')} · prazo de ${plural(roster.confirmationWindowDays ?? 0, 'dia', 'dias')}`
                  : `Prazo de ${plural(roster.confirmationWindowDays ?? 0, 'dia', 'dias')} por inscrição`}
              </p>
            </>
          ) : (
            <>
              <p className="mt-1 text-lg font-semibold text-foreground">Automática</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Confirmada no ato da inscrição
              </p>
            </>
          )}
        </div>

        <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
          <p className="text-xs font-medium text-muted-foreground">Presenças registradas</p>
          <p className="mt-1 text-lg font-semibold text-foreground">
            {roster.summary.attended}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {roster.summary.confirmed > 0
              ? `${Math.round((roster.summary.attended / roster.summary.confirmed) * 100)}% dos confirmados`
              : 'Nenhum confirmado ainda'}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
          <p className="text-xs font-medium text-muted-foreground">Lista de espera</p>
          <p className="mt-1 text-lg font-semibold text-foreground">
            {roster.waitlistEnabled ? roster.summary.waitlisted : 'Desativada'}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {roster.summary.canceled > 0
              ? `${plural(roster.summary.canceled, 'cancelamento', 'cancelamentos')}`
              : 'Sem cancelamentos'}
          </p>
        </div>
      </section>

      {!roster.requiresRegistration ? (
        <Alert tone="info" data-testid="activity-roster-open-notice">
          Esta atividade é <strong>aberta a todos os inscritos do evento</strong> (não exige inscrição
          individual). A tabela abaixo mostra os inscritos do evento e quem já registrou presença
          nesta atividade.
        </Alert>
      ) : null}

      {roster.confirmationPolicy === 'REQUIRED' && roster.confirmationRequirementsCount > 0 ? (
        <Alert tone="warning">
          Esta atividade exige {plural(roster.confirmationRequirementsCount, 'item obrigatório', 'itens obrigatórios')}{' '}
          para confirmação. Para conferir item por item no balcão, use a{' '}
          <Link
            href={tenantPath(
              tenantSlug,
              `/administracao/eventos/${eventId}/confirmacoes?atividade=${activityId}`,
            )}
            className="font-semibold underline underline-offset-4"
          >
            fila completa de confirmações
          </Link>
          .
        </Alert>
      ) : null}

      <form
        method="get"
        action={basePath}
        className="space-y-3 rounded-xl border border-border bg-card p-4 shadow-sm"
        data-testid="activity-roster-filters"
      >
        {activeStatus !== 'ALL' ? <input type="hidden" name="status" value={activeStatus} /> : null}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav className="flex flex-wrap items-center gap-1.5" aria-label="Filtrar por situação">
            {statusTabs.map((tab) => {
              const isCurrent = activeStatus === tab.key;
              return (
                <Link
                  key={tab.key}
                  href={buildFilterHref(tab.key)}
                  aria-current={isCurrent ? 'page' : undefined}
                  data-testid={`roster-tab-${tab.key.toLowerCase()}`}
                  className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                    isCurrent
                      ? 'border-primary/40 bg-primary/10 text-primary'
                      : 'border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="rounded-full bg-muted px-1.5 py-0.5 text-xs text-foreground">
                    {tab.count}
                  </span>
                </Link>
              );
            })}
          </nav>

          <div className="flex w-full items-center gap-2 sm:w-auto">
            <div className="relative flex-1 sm:flex-initial">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <input
                type="search"
                name="busca"
                defaultValue={searchTerm}
                placeholder="Buscar participante..."
                aria-label="Buscar participante na atividade"
                data-testid="roster-search"
                className="min-h-10 w-full rounded-lg border border-border bg-background py-1.5 pl-8 pr-3 text-xs text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 sm:w-56"
              />
            </div>
            <button
              type="submit"
              className="min-h-10 shrink-0 rounded-lg border border-border bg-background px-3.5 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted"
            >
              Filtrar
            </button>
          </div>
        </div>
      </form>

      {filteredEntries.length === 0 ? (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground shadow-sm"
          data-testid="activity-roster-empty"
        >
          <p>
            {roster.entries.length === 0
              ? 'Ainda não há nenhum inscrito nesta atividade.'
              : 'Nenhum inscrito encontrado com este filtro.'}
          </p>
          {roster.entries.length > 0 ? (
            <Link
              href={basePath}
              className="text-xs font-medium text-primary underline underline-offset-4"
            >
              Limpar filtros
            </Link>
          ) : null}
        </div>
      ) : (
        <>
          {/* ── Cartões mobile (md:hidden) para operação em pé com o celular na mão ── */}
          <ul className="space-y-3 md:hidden" data-testid="activity-roster-mobile-cards">
            {filteredEntries.map((entry) => {
              const countdownClass =
                entry.countdown.urgency === 'EXPIRED'
                  ? 'font-semibold text-destructive'
                  : entry.countdown.urgency === 'SOON'
                    ? 'font-semibold text-warning-strong'
                    : 'font-medium text-foreground';

              return (
                <li
                  key={entry.registrationId}
                  className="space-y-3 rounded-xl border border-border bg-card p-4 shadow-sm"
                  data-testid={`roster-card-${entry.registrationId}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span
                        className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary"
                        aria-hidden
                      >
                        {initialsOf(entry.name)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">
                          {canOpenProfile ? (
                            <Link
                              href={tenantPath(tenantSlug, `/participantes/${entry.userId}`)}
                              className="hover:text-primary hover:underline underline-offset-4"
                            >
                              {entry.name}
                            </Link>
                          ) : (
                            entry.name
                          )}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {entry.emailMasked}
                        </p>
                      </div>
                    </div>
                    <Badge tone={entry.statusTone}>{entry.statusLabel}</Badge>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    {roster.confirmationPolicy === 'REQUIRED' ? (
                      <span className={`inline-flex items-center gap-1 ${countdownClass}`}>
                        {entry.filterBucket === 'PENDING' ? (
                          <Clock className="size-3.5 shrink-0" aria-hidden />
                        ) : null}
                        {entry.countdown.label}
                      </span>
                    ) : null}
                    {entry.hasAttendance ? (
                      <span className="inline-flex items-center gap-1 font-medium text-success-strong">
                        <CheckCircle2 className="size-3.5" aria-hidden />
                        Compareceu
                        {entry.attendanceMinutes > 0 ? ` (${entry.attendanceMinutes} min)` : ''}
                      </span>
                    ) : (
                      <span>Sem registro de presença</span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
                    {entry.canQuickConfirm && canConfirm ? (
                      <InlineActionForm
                        action={confirmRegistrationAction}
                        submitLabel="Confirmar vaga"
                        testId={`roster-card-confirm-${entry.registrationId}`}
                      >
                        <input type="hidden" name="tenantSlug" value={tenantSlug} />
                        <input type="hidden" name="eventId" value={eventId} />
                        <input type="hidden" name="registrationId" value={entry.registrationId} />
                      </InlineActionForm>
                    ) : null}
                    {canOpenProfile ? (
                      <Link
                        href={tenantPath(tenantSlug, `/participantes/${entry.userId}`)}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted"
                      >
                        <UserRound className="size-3.5 text-muted-foreground" aria-hidden />
                        Abrir ficha
                      </Link>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="hidden relative overflow-x-auto rounded-xl border border-border bg-card shadow-sm md:block">
            <table className="w-full text-sm" data-testid="activity-roster-table">
            <thead className="border-b border-border bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 text-left font-semibold">Participante</th>
                <th className="px-4 py-2.5 text-left font-semibold">Situação</th>
                {roster.confirmationPolicy === 'REQUIRED' ? (
                  <th className="px-4 py-2.5 text-left font-semibold">Prazo de confirmação</th>
                ) : null}
                <th className="px-4 py-2.5 text-left font-semibold">Presença</th>
                <th className="px-4 py-2.5 text-right">
                  <span className="sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {filteredEntries.map((entry) => {
                const countdownClass =
                  entry.countdown.urgency === 'EXPIRED'
                    ? 'font-semibold text-destructive'
                    : entry.countdown.urgency === 'SOON'
                      ? 'font-semibold text-warning-strong'
                      : 'font-medium text-foreground';

                return (
                  <tr
                    key={entry.registrationId}
                    className="transition-colors hover:bg-muted/20"
                    data-testid={`roster-row-${entry.registrationId}`}
                  >
                    <td className="px-4 py-3 align-top">
                      <div className="flex items-start gap-3">
                        <span
                          className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary"
                          aria-hidden
                        >
                          {initialsOf(entry.name)}
                        </span>
                        <div className="min-w-0 space-y-0.5">
                          <p className="font-medium text-foreground">
                            {canOpenProfile ? (
                              <Link
                                href={tenantPath(tenantSlug, `/participantes/${entry.userId}`)}
                                className="transition hover:text-primary hover:underline underline-offset-4"
                              >
                                {entry.name}
                              </Link>
                            ) : (
                              entry.name
                            )}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            {entry.emailMasked} · inscrito em{' '}
                            {formatShortDatePtBr(entry.createdAt, roster.eventTimezone)}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3 align-top">
                      <Badge tone={entry.statusTone} data-testid={`roster-status-${entry.registrationId}`}>
                        {entry.statusLabel}
                      </Badge>
                      {entry.waitlistPosition && entry.filterBucket === 'WAITLISTED' ? (
                        <p className="mt-1 text-xs text-muted-foreground">
                          Posição #{entry.waitlistPosition}
                        </p>
                      ) : null}
                    </td>

                    {roster.confirmationPolicy === 'REQUIRED' ? (
                      <td
                        className="px-4 py-3 align-top text-xs"
                        data-testid={`roster-countdown-${entry.registrationId}`}
                      >
                        <p className={`flex items-center gap-1 ${countdownClass}`}>
                          {entry.filterBucket === 'PENDING' ? (
                            <Clock className="size-3.5 shrink-0" aria-hidden />
                          ) : null}
                          <span>{entry.countdown.label}</span>
                        </p>
                        {entry.deadlineLabel && entry.filterBucket === 'PENDING' ? (
                          <p className="mt-0.5 text-muted-foreground">
                            até {entry.deadlineLabel}
                          </p>
                        ) : entry.confirmedAt ? (
                          <p className="mt-0.5 text-muted-foreground">
                            em {formatShortDatePtBr(entry.confirmedAt, roster.eventTimezone)}
                          </p>
                        ) : null}
                      </td>
                    ) : null}

                    <td className="px-4 py-3 align-top text-xs">
                      {entry.hasAttendance ? (
                        <span className="inline-flex items-center gap-1 font-medium text-success-strong">
                          <CheckCircle2 className="size-3.5" aria-hidden />
                          Compareceu
                          {entry.attendanceMinutes > 0 ? ` (${entry.attendanceMinutes} min)` : ''}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">Sem registro</span>
                      )}
                    </td>

                    <td className="px-4 py-3 text-right align-top">
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {entry.canQuickConfirm && canConfirm ? (
                          <InlineActionForm
                            action={confirmRegistrationAction}
                            submitLabel="Confirmar vaga"
                            testId={`roster-confirm-${entry.registrationId}`}
                          >
                            <input type="hidden" name="tenantSlug" value={tenantSlug} />
                            <input type="hidden" name="eventId" value={eventId} />
                            <input type="hidden" name="registrationId" value={entry.registrationId} />
                          </InlineActionForm>
                        ) : null}

                        {canOpenProfile ? (
                          <Link
                            href={tenantPath(tenantSlug, `/participantes/${entry.userId}`)}
                            className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted"
                          >
                            <UserRound className="size-3.5 text-muted-foreground" aria-hidden />
                            Ficha
                          </Link>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </>
      )}

      {!hasExportFeedback ? exportPanel : null}
    </main>
  );
}
