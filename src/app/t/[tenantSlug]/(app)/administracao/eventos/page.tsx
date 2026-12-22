import Link from 'next/link';
import { CalendarPlus, Pencil, Plus, SlidersHorizontal } from 'lucide-react';

import { redirect } from 'next/navigation';

import { requirePagePermission } from '@/lib/auth/guard-page';
import { can } from '@/domain/rbac/authorization';
import {
  accessibleEventsForAny,
  canInEvent,
  eventIdFilter,
  reachesAnyEvent,
} from '@/domain/rbac/event-access';
import { EVENT_AREA_PERMISSIONS, visibleEventAreas } from '@/domain/events/event-areas';
import { ACCESS_DENIED_DASHBOARD_PATH } from '@/domain/tenancy/entry-messages-rules';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { formatShortDatePtBr } from '@/domain/shared/date-format';
import { pluralPt } from '@/domain/shared/text-rules';
import { formatEventPeriod } from '@/domain/events/event-rules';
import {
  EVENT_ARCHIVE_FILTERS,
  EVENT_ARCHIVE_FILTER_LABELS,
  buildAdminEventsHref,
  eventStatusLabel,
  filterEventsByArchive,
  resolveEventArchiveFilter,
} from '@/domain/events/event-lifecycle-rules';
import { listAdminEvents } from '@/lib/admin/catalog-service';
import { Badge, PageHeader, type BadgeTone } from '@/components/ui';
import { EventLifecycleActions } from '@/components/admin/event-lifecycle-actions';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';

export const metadata = { title: 'Eventos' };
export const dynamic = 'force-dynamic';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  GESTÃO DE EVENTOS DA INSTITUIÇÃO — `/t/<slug>/administracao/eventos`
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A LISTA É O ACERVO; O CADASTRO TEM ROTA PRÓPRIA (FASE 90)
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Até a FASE 89, esta página misturava a listagem de eventos com o formulário de
 *  criação de 17 campos em um mesmo documento. O acervo e o cadastro competiam por
 *  atenção, e com vários eventos cadastrados o formulário ficava empurrado para o fim.
 *
 *  A FASE 90 separou as duas intenções:
 *    • `/administracao/eventos` é o cockpit de consulta e acesso rápido aos eventos;
 *    • `/administracao/eventos/novo` é a página dedicada de cadastro do novo evento;
 *    • O botão "Novo evento" vive no slot `actions` do `PageHeader`.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
function eventStatusTone(status: string): BadgeTone {
  switch (status) {
    case 'PUBLISHED':
    case 'REGISTRATION_OPEN':
    case 'IN_PROGRESS':
      return 'success';
    case 'DRAFT':
      return 'warning';
    case 'CANCELED':
      return 'danger';
    default:
      return 'neutral';
  }
}

export default async function AdminEventsPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantSlug: string }>;
  searchParams?: Promise<{ situacao?: string }>;
}) {
  const { tenantSlug } = await params;
  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  const activeFilter = resolveEventArchiveFilter(resolvedSearchParams?.situacao);

  const { tenantId, principal } = await requirePagePermission({
    tenantSlug,
    permission: PERMISSIONS.EVENT_READ,
    allowedScopes: ['TENANT', 'EVENT'],
  });

  /**
   * ─── A LISTA É DE QUEM TEM O QUE FAZER NO EVENTO (FASE 199 · ADR-714) ─────────
   *  Ler eventos é de todo mundo; esta tela é de trabalho. Entra quem abre ao menos
   *  uma área, e só com os eventos em que abre — o papel por evento não tinha nenhuma
   *  porta até aqui, embora o próprio evento fosse dele.
   */
  const access = accessibleEventsForAny(principal, EVENT_AREA_PERMISSIONS);
  if (!reachesAnyEvent(access)) redirect(tenantPath(tenantSlug, ACCESS_DENIED_DASHBOARD_PATH));

  /** Criar e clonar fazem um evento NOVO na instituição: papel de um evento não basta. */
  const canCreate = can(principal, PERMISSIONS.EVENT_CREATE, { scope: 'TENANT' });

  const allEvents = await listAdminEvents(tenantId, undefined, eventIdFilter(access));
  const events = filterEventsByArchive(allEvents, activeFilter);
  const baseHref = tenantPath(tenantSlug, '/administracao/eventos');
  const filterCounts = {
    todos: allEvents.length,
    ativos: allEvents.filter((event) => event.status !== 'ARCHIVED').length,
    arquivados: allEvents.filter((event) => event.status === 'ARCHIVED').length,
  };

  return (
    <main className="page-tabela space-y-8">
      <PageHeader
        title="Eventos"
        eyebrow={TENANT_NAV_GROUPS.operacao}
        icon={<CalendarPlus className="size-6 text-primary" aria-hidden />}
        description="O evento é a raiz de tudo: atividades, salas, chamada de trabalhos, inscrições e certificados pertencem a ele."
        breadcrumbs={[
          { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
          { label: 'Administração', href: tenantPath(tenantSlug, '/administracao') },
          { label: 'Eventos' },
        ]}
        actions={
          canCreate ? (
            <Link
              href={tenantPath(tenantSlug, '/administracao/eventos/novo')}
              data-testid="btn-novo-evento"
              className="inline-flex items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition hover:opacity-90"
            >
              <Plus className="size-4" aria-hidden />
              Novo evento
            </Link>
          ) : null
        }
      />

      <section className="space-y-3" aria-labelledby="lista-eventos">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="lista-eventos" className="text-lg font-semibold tracking-tight text-foreground">
            {access.all ? 'Eventos da instituição' : 'Seus eventos'}
          </h2>

          <nav
            aria-label="Filtrar eventos por situação"
            data-testid="events-filter-tabs"
            className="flex flex-wrap items-center gap-1.5"
          >
            {EVENT_ARCHIVE_FILTERS.map((filter) => {
              const selected = filter === activeFilter;
              return (
                <Link
                  key={filter}
                  href={buildAdminEventsHref(baseHref, filter)}
                  data-testid={`events-filter-${filter}`}
                  aria-current={selected ? 'page' : undefined}
                  className={
                    selected
                      ? 'rounded-full border border-primary bg-primary-soft px-3 py-1 text-xs font-semibold text-brand transition'
                      : 'rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground transition hover:bg-surface-low hover:text-foreground'
                  }
                >
                  {EVENT_ARCHIVE_FILTER_LABELS[filter]} ({filterCounts[filter]})
                </Link>
              );
            })}
          </nav>
        </div>

        {events.length === 0 ? (
          <div
            className="space-y-2 rounded-lg border border-border bg-card p-6 text-sm text-muted-foreground"
            data-testid="events-empty"
          >
            <p>
              Nenhum evento cadastrado.
              {canCreate ? (
                <>
                  {' '}
                  <Link
                    href={tenantPath(tenantSlug, '/administracao/eventos/novo')}
                    className="font-medium text-primary underline underline-offset-4 hover:opacity-80"
                  >
                    Cadastre o primeiro evento
                  </Link>{' '}
                  para começar.
                </>
              ) : null}
            </p>
            {/**
             * ─────────────────────────────────────────────────────────────────────
             *  A PORTA PARA O EXEMPLO (FASE 77 · fatia 3)
             * ─────────────────────────────────────────────────────────────────────
             *  O organizador novo chega nesta tela com a lista vazia e sem saber
             *  como é um evento por dentro. O exemplo é a resposta barata: uma tela
             *  de LEITURA com dados fictícios, que não cria nada, não consome a
             *  quota e não deixa lixo para apagar (o porquê está no documento da
             *  fatia). O link fica AQUI, no estado vazio, e não no menu: ele é uma
             *  ajuda para quem está começando, não uma área do produto.
             */}
            <p>
              <Link
                href={tenantPath(tenantSlug, '/exemplo')}
                data-testid="events-empty-demo-link"
                className="font-medium text-brand underline underline-offset-4"
              >
                Ver um evento de exemplo, sem cadastrar nada
              </Link>{' '}
              — dados fictícios, nada é gravado.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border bg-card" data-testid="admin-event-list">
            {events.map((event) => {
              const dateLabel = event.timezone
                ? formatEventPeriod(
                    { startsAt: event.startsAt, endsAt: event.endsAt ?? event.startsAt },
                    event.timezone,
                  )
                : formatShortDatePtBr(event.startsAt);

              const canManage = canInEvent(principal, PERMISSIONS.EVENT_UPDATE, event.id);
              /** Sem a raiz do evento, a pessoa vai direto às áreas que o papel dela abre. */
              const areas = canManage
                ? []
                : visibleEventAreas({
                    allowed: (permission) => canInEvent(principal, permission, event.id),
                  }).filter((area) => area.permission !== undefined);

              return (
                <li
                  key={event.id}
                  data-testid={`event-row-${event.slug}`}
                  className="flex flex-wrap items-center justify-between gap-3 p-4"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-medium text-foreground">{event.title}</p>
                      <Badge tone={eventStatusTone(event.status)} size="sm" withDot>
                        {eventStatusLabel(event.status)}
                      </Badge>
                    </div>
                    <p className="code-data text-muted-foreground">/t/{tenantSlug}/eventos/{event.slug}</p>
                    <p className="text-xs text-muted-foreground">
                      {dateLabel} · {pluralPt(event.activityCount, 'atividade', 'atividades')} ·{' '}
                      {pluralPt(event.trackCount, 'trilha', 'trilhas')} ·{' '}
                      {pluralPt(event.roomCount, 'sala', 'salas')} ·{' '}
                      {pluralPt(event.registrationCount, 'inscrição', 'inscrições')}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {areas.map((area) => (
                      <Link
                        key={area.id}
                        href={area.href({ tenantSlug, eventId: event.id, eventSlug: event.slug })}
                        data-testid={`event-area-link-${area.id}-${event.slug}`}
                        className="inline-flex items-center rounded-md border border-border px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted"
                      >
                        {area.label}
                      </Link>
                    ))}

                    {canManage ? (
                      <>
                        <Link
                          href={tenantPath(tenantSlug, `/administracao/eventos/${event.id}`)}
                          data-testid={`manage-${event.slug}`}
                          className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground shadow-xs transition hover:opacity-90"
                        >
                          <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                          Gerenciar
                        </Link>

                        <Link
                          href={tenantPath(tenantSlug, `/administracao/eventos/${event.id}/dados`)}
                          data-testid={`edit-event-${event.slug}`}
                          className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted"
                        >
                          <Pencil className="size-3.5" aria-hidden="true" />
                          Editar dados
                        </Link>

                        <EventLifecycleActions
                          tenantSlug={tenantSlug}
                          event={{
                            id: event.id,
                            slug: event.slug,
                            title: event.title,
                            status: event.status,
                            startsAtIso: event.startsAt.toISOString(),
                            endsAtIso: (event.endsAt ?? event.startsAt).toISOString(),
                            timezone: event.timezone,
                          }}
                          canCreate={canCreate}
                          canDelete={canInEvent(principal, PERMISSIONS.EVENT_DELETE, event.id)}
                        />
                      </>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}
