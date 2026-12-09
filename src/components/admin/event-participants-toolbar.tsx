import Link from 'next/link';
import { AlertTriangle, Search } from 'lucide-react';

import { pluralPt } from '@/domain/shared/text-rules';
import { GetSearchForm } from '@/components/ui';
import {
  EVENT_PARTICIPANT_CERT_FILTER_LABELS,
  EVENT_PARTICIPANT_CERT_FILTERS,
  EVENT_PARTICIPANT_SORT_LABELS,
  EVENT_PARTICIPANT_SORTS,
  EVENT_PARTICIPANT_STATUS_FILTERS,
  EVENT_PARTICIPANT_STATUS_LABELS,
  type EventParticipantCertFilter,
  type EventParticipantSort,
  type EventParticipantStatusFilter,
  type FormFilterFacet,
} from '@/domain/events/event-participants-rules';
import type {
  EventParticipantsActivityOption,
  EventParticipantsStatusCounts,
} from '@/lib/events/event-participants-service';

export interface EventParticipantsToolbarProps {
  baseHref: string;
  query: string;
  status: EventParticipantStatusFilter;
  activityId: string;
  certificate: EventParticipantCertFilter;
  sort: EventParticipantSort;
  onlyDuplicates: boolean;
  onlyNeedsAttention: boolean;
  onlyWithoutCredential: boolean;
  formFilters: Readonly<Record<string, string>>;
  statusCounts: EventParticipantsStatusCounts;
  duplicateCount: number;
  activities: readonly EventParticipantsActivityOption[];
  formFilterFacets: readonly FormFilterFacet[];
}

function buildToolbarHref(
  baseHref: string,
  params: {
    query?: string;
    status?: EventParticipantStatusFilter;
    activityId?: string;
    certificate?: EventParticipantCertFilter;
    sort?: EventParticipantSort;
    onlyDuplicates?: boolean;
    onlyNeedsAttention?: boolean;
    onlyWithoutCredential?: boolean;
    formFilters?: Readonly<Record<string, string>>;
  },
): string {
  const qs = new URLSearchParams();
  if (params.query?.trim()) qs.set('busca', params.query.trim());
  if (params.status && params.status !== 'ALL') qs.set('status', params.status);
  if (params.activityId) qs.set('atividade', params.activityId);
  if (params.certificate && params.certificate !== 'ALL') qs.set('certificado', params.certificate);
  if (params.sort && params.sort !== 'NAME_ASC') qs.set('ordem', params.sort);
  if (params.onlyDuplicates) qs.set('duplicados', '1');
  if (params.onlyNeedsAttention) qs.set('atencao', '1');
  if (params.onlyWithoutCredential) qs.set('semCracha', '1');
  if (params.formFilters) {
    for (const [key, val] of Object.entries(params.formFilters)) {
      if (val.trim()) qs.set(`form_${key}`, val.trim());
    }
  }
  const s = qs.toString();
  return s ? `${baseHref}?${s}#lista-participantes` : `${baseHref}#lista-participantes`;
}

export function EventParticipantsToolbar(props: EventParticipantsToolbarProps) {
  const {
    baseHref,
    query,
    status,
    activityId,
    certificate,
    sort,
    onlyDuplicates,
    onlyNeedsAttention,
    onlyWithoutCredential,
    formFilters,
    statusCounts,
    duplicateCount,
    activities,
    formFilterFacets,
  } = props;

  const hasActiveFilters =
    Boolean(query.trim()) ||
    status !== 'ALL' ||
    Boolean(activityId) ||
    certificate !== 'ALL' ||
    onlyDuplicates ||
    onlyNeedsAttention ||
    onlyWithoutCredential ||
    Object.values(formFilters).some((v) => v.trim().length > 0);

  const hasComplementActive =
    onlyNeedsAttention ||
    onlyWithoutCredential ||
    Object.values(formFilters).some((v) => v.trim().length > 0);

  return (
    <div className="space-y-4 rounded-xl border border-border bg-card p-4 shadow-xs">
      {/* Pílulas de situação com contador */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="flex flex-wrap gap-1.5"
          role="navigation"
          aria-label="Filtrar por situação da inscrição"
          data-testid="event-participants-status-pills"
        >
          {EVENT_PARTICIPANT_STATUS_FILTERS.map((key) => {
            const active = status === key;
            const count = statusCounts[key];
            return (
              <Link
                key={key}
                href={buildToolbarHref(baseHref, {
                  query,
                  status: key,
                  activityId,
                  certificate,
                  sort,
                  onlyDuplicates,
                  onlyNeedsAttention,
                  onlyWithoutCredential,
                  formFilters,
                })}
                aria-current={active ? 'page' : undefined}
                data-testid={`event-participants-pill-${key}`}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                  active
                    ? 'border-primary bg-primary-soft text-brand'
                    : 'border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground'
                }`}
              >
                <span>{EVENT_PARTICIPANT_STATUS_LABELS[key]}</span>
                <span className="rounded-full bg-surface-high px-1.5 py-0.5 text-xs font-semibold text-foreground">
                  {count}
                </span>
              </Link>
            );
          })}
        </div>

        {duplicateCount > 0 ? (
          <Link
            href={buildToolbarHref(baseHref, {
              query,
              status,
              activityId,
              certificate,
              sort,
              onlyDuplicates: !onlyDuplicates,
              onlyNeedsAttention,
              onlyWithoutCredential,
              formFilters,
            })}
            data-testid="event-participants-duplicates-toggle"
            className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-medium transition ${
              onlyDuplicates
                ? 'border-warning bg-warning-soft text-warning-strong'
                : 'border-warning/50 bg-warning-soft/50 text-warning-strong hover:bg-warning-soft'
            }`}
          >
            <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
            <span>
              {onlyDuplicates
                ? `Mostrando ${pluralPt(duplicateCount, 'possível duplicado', 'possíveis duplicados')} · limpar`
                : pluralPt(duplicateCount, 'possível duplicado', 'possíveis duplicados')}
            </span>
          </Link>
        ) : null}
      </div>

      {/* Formulário GET de filtros principais + filtros complementares */}
      <GetSearchForm action={baseHref} omitEmpty className="space-y-3">
        {status !== 'ALL' ? <input type="hidden" name="status" value={status} /> : null}
        {onlyDuplicates ? <input type="hidden" name="duplicados" value="1" /> : null}

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-12">
          <label className="block space-y-1 text-xs lg:col-span-5">
            <span className="font-medium text-muted-foreground">
              Buscar participante
            </span>
            <span className="flex min-h-10 items-center gap-2 rounded-md border border-border bg-background px-2.5">
              <Search className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              <input
                type="search"
                name="busca"
                defaultValue={query}
                placeholder="Nome, e-mail ou código CR-..."
                data-testid="event-participants-search"
                className="w-full bg-transparent py-1.5 text-sm text-foreground outline-none"
              />
            </span>
          </label>

          <label className="block space-y-1 text-xs lg:col-span-3">
            <span className="font-medium text-muted-foreground">Atividade</span>
            <select
              name="atividade"
              defaultValue={activityId}
              data-testid="event-participants-activity-filter"
              className="min-h-10 w-full rounded-md border border-border bg-background px-2.5 text-sm text-foreground"
            >
              <option value="">Todas as atividades</option>
              {activities.map((act) => (
                <option key={act.id} value={act.id}>
                  {act.title}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1 text-xs lg:col-span-2">
            <span className="font-medium text-muted-foreground">Certificado</span>
            <select
              name="certificado"
              defaultValue={certificate}
              data-testid="event-participants-cert-filter"
              className="min-h-10 w-full rounded-md border border-border bg-background px-2.5 text-sm text-foreground"
            >
              {EVENT_PARTICIPANT_CERT_FILTERS.map((key) => (
                <option key={key} value={key}>
                  {EVENT_PARTICIPANT_CERT_FILTER_LABELS[key]}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1 text-xs lg:col-span-2">
            <span className="font-medium text-muted-foreground">Ordenar por</span>
            <select
              name="ordem"
              defaultValue={sort}
              data-testid="event-participants-sort"
              className="min-h-10 w-full rounded-md border border-border bg-background px-2.5 text-sm text-foreground"
            >
              {EVENT_PARTICIPANT_SORTS.map((key) => (
                <option key={key} value={key}>
                  {EVENT_PARTICIPANT_SORT_LABELS[key]}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Camada 2: Filtros complementares (formulário dinâmico & atenção) */}
        <details
          open={hasComplementActive}
          className="rounded-lg border border-border/80 bg-background/60"
          data-testid="event-participants-extra-filters"
        >
          <summary className="cursor-pointer list-none px-3 py-2 text-xs font-medium text-foreground marker:hidden">
            Filtros complementares{' '}
            <span className="font-normal text-muted-foreground">
              (formulário de inscrição, pendências e crachá)
            </span>
          </summary>

          <div className="space-y-3 border-t border-border/80 p-3">
            <div className="flex flex-wrap gap-4 text-xs">
              <label className="inline-flex items-center gap-2 text-foreground">
                <input
                  type="checkbox"
                  name="atencao"
                  value="1"
                  defaultChecked={onlyNeedsAttention}
                  className="size-4 rounded border-border"
                  data-testid="event-participants-filter-attention"
                />
                <span>Com pendências, acessibilidade ou dieta</span>
              </label>

              <label className="inline-flex items-center gap-2 text-foreground">
                <input
                  type="checkbox"
                  name="semCracha"
                  value="1"
                  defaultChecked={onlyWithoutCredential}
                  className="size-4 rounded border-border"
                  data-testid="event-participants-filter-no-badge"
                />
                <span>Somente sem crachá emitido</span>
              </label>
            </div>

            {formFilterFacets.length > 0 ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {formFilterFacets.map((facet) => (
                  <label key={facet.key} className="block space-y-1 text-xs">
                    <span className="font-medium text-muted-foreground">{facet.label}</span>
                    <select
                      name={`form_${facet.key}`}
                      defaultValue={formFilters[facet.key] ?? ''}
                      data-testid={`event-participants-form-filter-${facet.key}`}
                      className="min-h-9 w-full rounded-md border border-border bg-background px-2.5 text-sm text-foreground"
                    >
                      <option value="">Qualquer resposta</option>
                      {facet.options.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            ) : null}
          </div>
        </details>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            data-testid="event-participants-apply"
            className="inline-flex min-h-9 items-center rounded-md bg-primary px-4 py-1.5 text-xs font-medium text-primary-foreground transition hover:opacity-90"
          >
            Aplicar filtros
          </button>

          {hasActiveFilters ? (
            <Link
              href={`${baseHref}#lista-participantes`}
              data-testid="event-participants-clear-filters"
              className="inline-flex min-h-9 items-center rounded-md border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
            >
              Limpar filtros
            </Link>
          ) : null}
        </div>
      </GetSearchForm>
    </div>
  );
}
