import Link from 'next/link';
import {
  Award,
  Calendar,
  ChartColumn,
  CheckCircle2,
  Clock,
  ExternalLink,
  Layers,
  Mail,
  Sparkles,
  Users,
} from 'lucide-react';

import { requirePagePermission } from '@/lib/auth/guard-page';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { withTenant } from '@/lib/db/tenant-client';
import { getInstitutionIntelligence } from '@/lib/participants/insight-service';
import { Badge, GetSearchForm, PageHeader } from '@/components/ui';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';
import {
  INTELLIGENCE_RANGES,
  INTELLIGENCE_RANGE_LABELS,
  type IntelligenceRange,
} from '@/domain/participants/participant-rules';
import { eventStatusLabel } from '@/domain/events/event-lifecycle-rules';
import { formatShortDatePtBr } from '@/domain/shared/date-format';
import { formatWorkloadHuman } from '@/domain/events/schedule-ux-rules';

export const metadata = { title: 'Panorama' };
export const dynamic = 'force-dynamic';

const QUICK_RANGES: readonly Exclude<IntelligenceRange, 'CUSTOM'>[] = [
  '30D',
  '90D',
  'YEAR',
  'ALL',
];

function plural(n: number, singular: string, pluralForm: string): string {
  return `${n} ${n === 1 ? singular : pluralForm}`;
}

function eventStatusTone(status: string): 'success' | 'info' | 'warning' | 'danger' | 'neutral' {
  switch (status) {
    case 'REGISTRATION_OPEN':
    case 'PUBLISHED':
      return 'success';
    case 'IN_PROGRESS':
      return 'info';
    case 'REGISTRATION_CLOSED':
      return 'warning';
    case 'CANCELED':
      return 'danger';
    default:
      return 'neutral';
  }
}

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  PANORAMA DA INSTITUIÇÃO (FASE 32 · refinamento UX)
 *  `/t/<slug>/panorama?periodo=30D|90D|YEAR|ALL|CUSTOM&de=&ate=`
 *
 *  Consome `tenant:analytics:read`, com relógio vindo do banco (`SELECT now()`)
 *  para respeitar o fuso da instituição e manter pureza de render no React Compiler.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export default async function PanoramaPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ periodo?: string; de?: string; ate?: string }>;
}) {
  const { tenantSlug } = await params;
  const { periodo, de, ate } = await searchParams;

  const { tenantId } = await requirePagePermission({
    tenantSlug,
    permission: PERMISSIONS.TENANT_ANALYTICS_READ,
  });

  const selected: IntelligenceRange = INTELLIGENCE_RANGES.includes(periodo as IntelligenceRange)
    ? (periodo as IntelligenceRange)
    : 'ALL';

  const clock = await withTenant(tenantId, (tx) =>
    tx.$queryRaw<{ now: Date }[]>`SELECT now() AS now`,
  );

  const result = await getInstitutionIntelligence({
    tenantId,
    range: selected,
    fromDay: de ?? null,
    toDay: ate ?? null,
    now: clock[0]?.now ?? new Date(0),
  });

  const basePath = tenantPath(tenantSlug, '/panorama');

  return (
    <main className="max-w-6xl space-y-6" data-testid="panorama">
      <PageHeader
        title="Panorama"
        eyebrow={TENANT_NAV_GROUPS.operacao}
        icon={<ChartColumn className="size-6 text-primary" aria-hidden />}
        description="Visão executiva da instituição no período escolhido: público, comparecimento, carga horária, entregas e comunicação."
        breadcrumbs={[
          { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
          { label: 'Panorama' },
        ]}
        actions={
          <Link
            href={tenantPath(tenantSlug, '/participantes')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-foreground shadow-xs transition hover:bg-muted"
          >
            <Users className="size-3.5 text-primary" aria-hidden />
            Ver participantes
          </Link>
        }
      />

      {!result.ok ? (
        <p className="rounded-xl border border-destructive/40 bg-card p-4 text-sm text-destructive shadow-sm">
          {result.message}
        </p>
      ) : (
        <>
          <section className="space-y-3 rounded-xl border border-border bg-card p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5" aria-label="Atalhos de período">
                {QUICK_RANGES.map((range) => {
                  const active = selected === range;
                  return (
                    <Link
                      key={range}
                      href={range === 'ALL' ? basePath : `${basePath}?periodo=${range}`}
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                        active
                          ? 'border-primary/40 bg-primary/10 text-primary'
                          : 'border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground'
                      }`}
                    >
                      {INTELLIGENCE_RANGE_LABELS[range]}
                    </Link>
                  );
                })}
              </div>

              <p className="text-xs text-muted-foreground" data-testid="panorama-range-label">
                {result.insight.range.label} · fuso {result.insight.range.timeZone}
              </p>
            </div>

            <GetSearchForm
              className="flex flex-wrap items-end gap-3 border-t border-border/60 pt-3"
              data-testid="panorama-filters"
            >
              <label className="space-y-1 text-xs font-medium text-foreground">
                <span>Período</span>
                <select
                  name="periodo"
                  defaultValue={selected}
                  aria-label="Período"
                  data-testid="panorama-range"
                  className="block min-w-48 rounded-lg border border-border bg-background px-3 py-2 text-sm font-normal text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                >
                  {INTELLIGENCE_RANGES.map((range) => (
                    <option key={range} value={range}>
                      {INTELLIGENCE_RANGE_LABELS[range]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-xs font-medium text-foreground">
                <span className="flex items-center gap-1">
                  De
                  {selected !== 'CUSTOM' ? (
                    <span className="font-normal text-muted-foreground">(personalizado)</span>
                  ) : null}
                </span>
                <input
                  type="date"
                  name="de"
                  defaultValue={de ?? ''}
                  aria-label="De"
                  data-testid="panorama-from"
                  className={`block rounded-lg border px-3 py-2 text-sm font-normal text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 ${
                    selected === 'CUSTOM'
                      ? 'border-primary/50 bg-background'
                      : 'border-border bg-background/70'
                  }`}
                />
              </label>

              <label className="space-y-1 text-xs font-medium text-foreground">
                <span className="flex items-center gap-1">
                  Até
                  {selected !== 'CUSTOM' ? (
                    <span className="font-normal text-muted-foreground">(personalizado)</span>
                  ) : null}
                </span>
                <input
                  type="date"
                  name="ate"
                  defaultValue={ate ?? ''}
                  aria-label="Até"
                  data-testid="panorama-to"
                  className={`block rounded-lg border px-3 py-2 text-sm font-normal text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 ${
                    selected === 'CUSTOM'
                      ? 'border-primary/50 bg-background'
                      : 'border-border bg-background/70'
                  }`}
                />
              </label>

              <button
                type="submit"
                data-testid="panorama-apply"
                className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-xs transition hover:bg-primary/90"
              >
                Aplicar
              </button>
            </GetSearchForm>
          </section>

          <div className="space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Público e frequência
            </h2>
            <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="panorama-totals">
              <StatCard
                icon={<Users className="size-4 text-primary" aria-hidden />}
                label="Participantes"
                value={String(result.insight.totals.participants)}
                hint="Base total da instituição"
              />
              <StatCard
                icon={<Calendar className="size-4 text-primary" aria-hidden />}
                label="Eventos no período"
                value={String(result.insight.totals.events)}
                hint={`${plural(result.insight.totals.publishedEvents, 'publicado ou aberto', 'publicados ou abertos')}`}
              />
              <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Comparecimento
                  </p>
                  <CheckCircle2 className="size-4 text-success-strong" aria-hidden />
                </div>
                <p className="mt-1 text-xl font-semibold tracking-tight text-foreground">
                  {result.insight.totals.rate.hasData
                    ? `${result.insight.totals.rate.percent}%`
                    : '—'}
                </p>
                {result.insight.totals.rate.hasData ? (
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-success transition-all"
                      style={{ width: `${Math.min(100, result.insight.totals.rate.percent ?? 0)}%` }}
                    />
                  </div>
                ) : null}
                <p className="mt-1.5 text-xs text-muted-foreground">
                  {plural(result.insight.totals.attended, 'presença', 'presenças')} em{' '}
                  {plural(result.insight.totals.confirmed, 'inscrição confirmada', 'inscrições confirmadas')}
                </p>
              </div>
              <StatCard
                icon={<Clock className="size-4 text-primary" aria-hidden />}
                label="Frequência acumulada"
                value={
                  result.insight.totals.minutes > 0
                    ? formatWorkloadHuman(result.insight.totals.minutes)
                    : '0 min'
                }
                hint={
                  result.insight.totals.averageMinutes !== null
                    ? `${result.insight.totals.minutes} min · ${plural(result.insight.totals.visits, 'visita', 'visitas')} (média ${result.insight.totals.averageMinutes} min)`
                    : `${result.insight.totals.minutes} min · sem visitas no período`
                }
              />
            </section>
          </div>

          <div className="space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Entregas e comunicação
            </h2>
            <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard
                icon={<Award className="size-4 text-primary" aria-hidden />}
                label="Certificados"
                value={String(result.insight.totals.certificates)}
                hint="Emitidos no período"
              />
              <StatCard
                icon={<Layers className="size-4 text-primary" aria-hidden />}
                label="Cartas"
                value={String(result.insight.totals.cards)}
                hint="Conquistadas no período"
              />
              <StatCard
                icon={<Sparkles className="size-4 text-primary" aria-hidden />}
                label="XP distribuído"
                value={String(result.insight.totals.xp)}
                hint="Pontos creditados"
              />
              <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Comunicação
                  </p>
                  <Mail className="size-4 text-primary" aria-hidden />
                </div>
                <p className="mt-1 text-xl font-semibold tracking-tight text-foreground">
                  {result.insight.totals.messages}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {plural(result.insight.totals.unreadMessages, 'não lido', 'não lidos')} ·{' '}
                  {plural(result.insight.totals.emailsSent, 'e-mail entregue', 'e-mails entregues')}
                </p>
                {result.insight.totals.emailsFailed > 0 ? (
                  <p className="mt-0.5 text-xs font-medium text-destructive">
                    {plural(result.insight.totals.emailsFailed, 'falha de entrega', 'falhas de entrega')}
                  </p>
                ) : null}
              </div>
            </section>
          </div>

          {result.insight.events.length > 0 ? (
            <section className="space-y-3 rounded-xl border border-border bg-card p-4 shadow-sm">
              <header className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-foreground">
                    Comparecimento por evento
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Proporção de participantes com presença registrada sobre o total de inscrições confirmadas.
                  </p>
                </div>
              </header>

              <ul className="space-y-2.5">
                {result.insight.events.slice(0, 8).map((row) => {
                  const pct = row.rate.hasData ? Math.min(100, row.rate.percent ?? 0) : 0;
                  return (
                    <li key={row.eventId} className="space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <Link
                          href={tenantPath(tenantSlug, `/administracao/eventos/${row.eventId}`)}
                          className="font-medium text-foreground transition hover:text-primary hover:underline underline-offset-4"
                        >
                          {row.title}
                        </Link>
                        <span className="text-muted-foreground">
                          <strong className="text-foreground">
                            {row.rate.hasData ? `${row.rate.percent}%` : '—'}
                          </strong>{' '}
                          ({row.attended}/{row.confirmed})
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-primary transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-foreground">Detalhamento por evento</h2>

            {result.insight.events.length === 0 ? (
              <div
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground shadow-sm"
                data-testid="panorama-empty"
              >
                <p>Nenhum evento encontrado neste período.</p>
                {selected !== 'ALL' ? (
                  <Link
                    href={basePath}
                    className="text-xs font-medium text-primary underline underline-offset-4"
                  >
                    Ver todo o histórico
                  </Link>
                ) : null}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-border bg-card shadow-sm">
                <table className="w-full text-sm" data-testid="panorama-events">
                  <thead className="border-b border-border bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2.5 text-left font-semibold">Evento</th>
                      <th className="px-4 py-2.5 text-left font-semibold">Inscrições</th>
                      <th className="px-4 py-2.5 text-left font-semibold">Presenças</th>
                      <th className="px-4 py-2.5 text-left font-semibold">Comparecimento</th>
                      <th className="px-4 py-2.5 text-left font-semibold">Carga</th>
                      <th className="px-4 py-2.5 text-left font-semibold">Certificados</th>
                      <th className="px-4 py-2.5 text-left font-semibold">Recados</th>
                      <th className="px-4 py-2.5 text-right">
                        <span className="sr-only">Ações</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {result.insight.events.map((row) => {
                      const pct = row.rate.hasData ? Math.min(100, row.rate.percent ?? 0) : 0;
                      return (
                        <tr
                          key={row.eventId}
                          className="transition-colors hover:bg-muted/20"
                          data-testid={`panorama-event-${row.eventId}`}
                        >
                          <td className="px-4 py-3 align-top">
                            <Link
                              href={tenantPath(tenantSlug, `/administracao/eventos/${row.eventId}`)}
                              className="font-medium text-foreground transition hover:text-primary hover:underline underline-offset-4"
                            >
                              {row.title}
                            </Link>
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                              <span>
                                {formatShortDatePtBr(row.startsAt, result.insight.range.timeZone)}
                              </span>
                              <Badge tone={eventStatusTone(row.status)}>
                                {eventStatusLabel(row.status)}
                              </Badge>
                            </div>
                          </td>
                          <td className="px-4 py-3 align-top text-xs">
                            <p className="font-medium text-foreground">
                              {plural(row.confirmed, 'confirmada', 'confirmadas')}
                            </p>
                            <p className="text-muted-foreground">
                              {row.attended} com presença
                            </p>
                          </td>
                          <td className="px-4 py-3 align-top text-xs text-foreground">
                            {plural(row.visits, 'visita', 'visitas')}
                          </td>
                          <td className="px-4 py-3 align-top text-xs">
                            <p
                              className={
                                row.rate.hasData
                                  ? 'font-medium text-foreground'
                                  : 'text-muted-foreground'
                              }
                            >
                              {row.rate.hasData ? `${row.rate.percent}%` : '—'}
                            </p>
                            {row.rate.hasData ? (
                              <div className="mt-1 h-1.5 w-20 overflow-hidden rounded-full bg-muted">
                                <div
                                  className="h-full rounded-full bg-success"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            ) : null}
                          </td>
                          <td className="px-4 py-3 align-top text-xs">
                            <p className="font-medium text-foreground">
                              {row.minutes > 0 ? formatWorkloadHuman(row.minutes) : '0 min'}
                            </p>
                            {row.minutes > 0 ? (
                              <p className="text-muted-foreground">{row.minutes} min</p>
                            ) : null}
                          </td>
                          <td className="px-4 py-3 align-top text-xs font-medium text-foreground">
                            {row.certificates}
                          </td>
                          <td className="px-4 py-3 align-top text-xs font-medium text-foreground">
                            {row.messages}
                          </td>
                          <td className="px-4 py-3 text-right align-top">
                            <div className="flex items-center justify-end gap-1.5">
                              <Link
                                href={tenantPath(tenantSlug, `/participantes?evento=${row.eventId}`)}
                                className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted"
                              >
                                <Users className="size-3.5 text-muted-foreground" aria-hidden />
                                Público
                              </Link>
                              <Link
                                href={tenantPath(tenantSlug, `/administracao/eventos/${row.eventId}`)}
                                className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted"
                              >
                                <ExternalLink className="size-3.5 text-muted-foreground" aria-hidden />
                                Evento
                              </Link>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}

function StatCard({
  icon,
  label,
  value,
  hint,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
        {icon}
      </div>
      <p className="mt-1 text-xl font-semibold tracking-tight text-foreground">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}
