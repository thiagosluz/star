import Link from 'next/link';
import { IdCard, Search, Sparkles } from 'lucide-react';

import { requirePagePermission } from '@/lib/auth/guard-page';
import { accessibleEvents, eventIdFilter } from '@/domain/rbac/event-access';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { formatShortDatePtBr, formatTimePtBr } from '@/domain/shared/date-format';
import { pluralPt } from '@/domain/shared/text-rules';
import { withTenant } from '@/lib/db/tenant-client';
import { listCredentialRoster } from '@/lib/events/credential-service';
import { CREDENTIAL_CATEGORY_LIST, resolveCredentialCategory } from '@/domain/events/credential-rules';
import { BadgeRoster, type RosterCategoryOption, type RosterEntry } from '@/components/credentials/badge-roster';
import { issueCredentialsAction, revokeCredentialAction } from '@/app/actions/credential-actions';
import { setCredentialCategoryAction } from '@/app/actions/credential-category-actions';
import { resolveEventQuerySelection } from '@/domain/validation/query-filter-rules';
import { Alert, GetSearchForm, PageHeader } from '@/components/ui';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';

export const metadata = { title: 'Crachás' };
export const dynamic = 'force-dynamic';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  ÁREA DE CRACHÁS (FASE 31 · CATEGORIA NA FASE 51 · E42)
 *  `/t/<slug>/credenciamento/crachas?evento=<eventId>&categoria=<CATEGORIA>`
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE ELA É SEPARADA DO CREDENCIAMENTO
 *  ─────────────────────────────────────────────────────────────────────────────
 *  São dois momentos e duas pessoas. O monitor, na porta, só lê crachá — a tela dele
 *  tem de ser uma coisa só, grande e à prova de toque errado. A EMISSÃO e a IMPRESSÃO
 *  acontecem antes do evento, na secretaria, com calma e com a lista inteira na tela.
 *  Juntar as duas coisas faria o monitor navegar por uma lista de 300 pessoas entre
 *  duas leituras.
 *
 *  A tela mostra TODOS os participantes do evento — quem tem inscrição no evento, quem
 *  tem inscrição em atividade e quem recebeu crachá à mão (equipe, palestrante,
 *  imprensa) — com a situação de credenciamento de cada um.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O CATÁLOGO DE CATEGORIAS É DO DOMÍNIO, E A TELA SÓ O APRESENTA (E42)
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Rótulo, descrição e TOM saem de `CREDENTIAL_CATEGORY_LIST` — a mesma régua que o
 *  PDF, as etiquetas, o ZPL e o crachá online leem. Escrever a lista aqui faria a
 *  tela oferecer uma categoria que o papel não sabe desenhar.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export default async function BadgesPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ evento?: string; q?: string; faltando?: string; categoria?: string }>;
}) {
  const { tenantSlug } = await params;
  const { evento, q, faltando, categoria } = await searchParams;

  const { tenantId, principal } = await requirePagePermission({
    tenantSlug,
    permission: PERMISSIONS.ATTENDANCE_MANAGE,
    allowedScopes: ['TENANT', 'EVENT'],
    fallbackPath: '/credenciamento',
  });

  /** Quem é da equipe de UM evento vê a lista de pessoas só dele (F199). */
  const access = accessibleEvents(principal, PERMISSIONS.ATTENDANCE_MANAGE);

  const events = await withTenant(tenantId, (tx) =>
    tx.event.findMany({
      where: {
        tenantId,
        deletedAt: null,
        status: { not: 'DRAFT' },
        id: eventIdFilter(access),
      },
      orderBy: { startsAt: 'desc' },
      take: 30,
      select: { id: true, title: true, startsAt: true },
    }),
  );

  const eventSelection = resolveEventQuerySelection({
    value: evento,
    events,
    fallback: 'first',
  });
  const { selectedEventId } = eventSelection;

  /**
   * O filtro de categoria é aplicado NA CONSULTA (o índice
   * `event_credentials_category_idx` existe para isso) — quem não tem crachá não tem
   * categoria, e por isso sai da lista filtrada. O valor desconhecido é ignorado: a
   * tela não pode "filtrar" por uma categoria que não existe e devolver lista vazia
   * como se o evento não tivesse ninguém.
   */
  const roster = selectedEventId
    ? await listCredentialRoster({
      tenantId,
      eventId: selectedEventId,
      query: q ?? null,
      onlyMissing: faltando === '1',
      category: categoria ?? null,
    })
    : null;

  const categoryOptions: RosterCategoryOption[] = CREDENTIAL_CATEGORY_LIST.map((definition) => ({
    value: definition.key,
    label: definition.label,
    tone: definition.tone,
    description: definition.description,
  }));

  const entries: RosterEntry[] =
    roster?.ok === true
      ? roster.entries.map((entry) => {
        /**
         * O valor CRU diz se a categoria está no catálogo: um crachá gravado com
         * texto de outra geração aparece como "categoria não definida" na lista, em
         * vez de ser exibido como "Participante" — que seria afirmar uma escolha que
         * ninguém fez.
         */
        const raw = entry.credential?.category ?? null;
        const known = raw !== null && CREDENTIAL_CATEGORY_LIST.some((item) => item.key === raw.toUpperCase());
        const definition = known ? resolveCredentialCategory(raw) : null;

        return {
          userId: entry.userId,
          name: entry.name,
          email: entry.email,
          credentialId: entry.credential?.id ?? null,
          code: entry.credential?.code ?? null,
          state: entry.credential?.state ?? null,
          legacy: entry.credential?.legacy ?? false,
          printed: entry.credential?.printedAt !== null && entry.credential?.printedAt !== undefined,
          arrivedLabel: entry.arrivedAt ? formatTimePtBr(entry.arrivedAt) : null,
          activities: entry.registrations
            .filter((row) => row.activityId !== null)
            .map((row) => row.activityTitle ?? 'Atividade'),
          registrationStatus: entry.registrations.find((row) => row.activityId === null)?.status ?? null,
          attendedActivities: entry.attendedActivities,
          minutesAttended: entry.minutesAttended,
          category: raw,
          categoryLabel: definition?.label ?? null,
          categoryTone: definition?.tone ?? null,
        };
      })
      : [];

  const missingCount = roster?.ok === true ? roster.withoutCredential : 0;

  return (
    <main className="page-tabela space-y-6">
      <PageHeader
        title="Crachás"
        eyebrow={TENANT_NAV_GROUPS.operacao}
        icon={<IdCard className="size-6 text-primary" aria-hidden />}
        description={
          <>
            Um crachá por pessoa no evento, com o código que o balcão lê. O QR Code carrega só o código —
            nome, e-mail e identificador de pessoa <strong>não</strong> vão na etiqueta. A{' '}
            <strong>categoria</strong> é a faixa de cor da etiqueta: num evento grande, é o que faz a
            recepção achar a pessoa certa sem ler o crachá.
          </>
        }
        breadcrumbs={[
          { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
          { label: 'Credenciamento', href: tenantPath(tenantSlug, '/credenciamento') },
          { label: 'Crachás' },
        ]}
        actions={
          selectedEventId ? (
            <Link
              href={tenantPath(
                tenantSlug,
                `/administracao/eventos/${selectedEventId}/cracha-verso`,
              )}
              data-testid="badge-back-customize-link"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted"
            >
              <Sparkles className="size-3.5 text-primary" aria-hidden />
              Personalizar verso do crachá
            </Link>
          ) : undefined
        }
      />

      {eventSelection.discardedNotice ? (
        <Alert tone="warning" data-testid="badge-event-notice">
          {eventSelection.discardedNotice}
        </Alert>
      ) : null}

      <GetSearchForm className="flex flex-wrap items-end gap-3" data-testid="badge-filters">
        <label className="w-full max-w-full sm:w-auto space-y-1 text-xs font-medium">
          Evento
          <select
            name="evento"
            defaultValue={selectedEventId ?? ''}
            aria-label="Evento"
            data-testid="badge-event"
            className="block w-full max-w-full rounded-md border border-border bg-background px-3 py-2 sm:w-auto sm:min-w-64 text-sm font-normal"
          >
            {events.map((event) => (
              <option key={event.id} value={event.id}>
                {event.title} · {formatShortDatePtBr(event.startsAt)}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1 text-xs font-medium">
          Buscar
          <input
            type="search"
            name="q"
            defaultValue={q ?? ''}
            placeholder="nome, e-mail, crachá ou atividade"
            aria-label="Buscar participante"
            data-testid="badge-search"
            className="block min-w-56 rounded-md border border-border bg-background px-3 py-2 text-sm font-normal"
          />
        </label>

        <label className="space-y-1 text-xs font-medium">
          Categoria
          <select
            name="categoria"
            defaultValue={categoria ?? ''}
            aria-label="Categoria do crachá"
            data-testid="badge-category-filter"
            className="block min-w-44 rounded-md border border-border bg-background px-3 py-2 text-sm font-normal"
          >
            <option value="">Todas as categorias</option>
            {categoryOptions.map((category) => (
              <option key={category.value} value={category.value}>
                {category.label}
              </option>
            ))}
          </select>
        </label>

        <label className="flex items-center gap-2 pb-2 text-xs">
          <input
            type="checkbox"
            name="faltando"
            value="1"
            defaultChecked={faltando === '1'}
            data-testid="badge-only-missing"
            className="size-3.5"
          />
          Só quem ainda não tem crachá
        </label>

        <button
          type="submit"
          data-testid="badge-filter-apply"
          className="inline-flex items-center gap-2 rounded-md border border-border px-4 py-2 text-sm font-medium transition hover:bg-muted"
        >
          <Search className="size-3.5" aria-hidden />
          Filtrar
        </button>
      </GetSearchForm>

      {roster && !roster.ok ? (
        <p className="rounded-lg border border-destructive/40 bg-card p-4 text-sm text-destructive">
          {roster.message}
        </p>
      ) : null}

      {roster?.ok === true ? (
        <p className="text-xs text-muted-foreground" data-testid="badge-summary">
          {pluralPt(roster.total, 'participante', 'participantes')} · {roster.withCredential} com crachá ·{' '}
          {roster.withoutCredential} sem crachá ·{' '}
          {pluralPt(roster.arrived, 'já credenciado', 'já credenciados')}
          {categoria ? ' · filtrado por categoria' : ''}
        </p>
      ) : null}

      {selectedEventId && roster?.ok === true ? (
        <BadgeRoster
          entries={entries}
          tenantSlug={tenantSlug}
          eventId={selectedEventId}
          missingCount={missingCount}
          categories={categoryOptions}
          emitAction={issueCredentialsAction}
          revokeAction={revokeCredentialAction}
          categoryAction={setCredentialCategoryAction}
          pdfPath={`/api/t/${tenantSlug}/credenciamento/crachas/folha`}
        />
      ) : (
        <p className="rounded-lg border border-border bg-card p-6 text-sm text-muted-foreground">
          Nenhum evento publicado nesta instituição.
        </p>
      )}
    </main>
  );
}
