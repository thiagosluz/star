import Link from 'next/link';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FilePenLine,
  History,
  KeyRound,
  RotateCcw,
  Search,
  ShieldCheck,
} from 'lucide-react';

import { requirePagePermission } from '@/lib/auth/guard-page';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { queryTenantAuditLog } from '@/lib/admin/audit-query-service';
import {
  AUDIT_ACTION_LABELS,
  AUDIT_FILTER_ACTIONS,
  auditActionLabel,
  auditActionTone,
  auditEntityLabel,
  auditFieldLabel,
  formatAuditValue,
  parseAuditActionFilter,
  parseAuditDateBoundary,
} from '@/domain/admin/audit-presentation-rules';
import { formatDateTimePtBr } from '@/domain/shared/date-format';
import { Badge, EmptyState, GetSearchForm, PageHeader, StatCard } from '@/components/ui';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';

export const metadata = { title: 'Auditoria' };
export const dynamic = 'force-dynamic';

export default async function TenantAuditPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{
    acao?: string;
    entidade?: string;
    busca?: string;
    de?: string;
    ate?: string;
    pagina?: string;
  }>;
}) {
  const { tenantSlug } = await params;
  const { acao, entidade, busca, de, ate, pagina } = await searchParams;

  const { tenantId } = await requirePagePermission({
    tenantSlug,
    permission: PERMISSIONS.TENANT_AUDIT_READ,
  });

  const selectedAction = parseAuditActionFilter(acao);
  const selectedEntity = entidade?.trim() || null;
  const searchTerm = busca?.trim() || '';
  const fromDate = parseAuditDateBoundary(de, false);
  const toDate = parseAuditDateBoundary(ate, true);
  const page = Number.parseInt(pagina ?? '1', 10) || 1;

  const result = await queryTenantAuditLog({
    tenantId,
    action: selectedAction,
    entityType: selectedEntity,
    query: searchTerm || null,
    from: fromDate,
    to: toDate,
    page,
    pageSize: 25,
  });

  const basePath = tenantPath(tenantSlug, '/administracao/auditoria');
  const activeQuery = new URLSearchParams();
  if (selectedAction) activeQuery.set('acao', selectedAction);
  if (selectedEntity) activeQuery.set('entidade', selectedEntity);
  if (searchTerm) activeQuery.set('busca', searchTerm);
  if (de && fromDate) activeQuery.set('de', de);
  if (ate && toDate) activeQuery.set('ate', ate);

  const hasFilters = activeQuery.size > 0;
  const exportHref = `/api/t/${tenantSlug}/administracao/auditoria/exportar${
    activeQuery.size > 0 ? `?${activeQuery.toString()}` : ''
  }`;

  const pageHref = (target: number): string => {
    const qs = new URLSearchParams(activeQuery);
    qs.set('pagina', String(target));
    return `${basePath}?${qs.toString()}`;
  };

  return (
    <main className="page-tabela space-y-6" data-testid="audit-page">
      <PageHeader
        title="Trilha de auditoria"
        eyebrow={TENANT_NAV_GROUPS.operacao}
        icon={<ShieldCheck className="size-6 text-primary" aria-hidden />}
        description="Registro cronológico de criações, alterações, exclusões, mudanças de permissão e acessos/exportações de dados pessoais."
        breadcrumbs={[
          { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
          { label: 'Administração', href: tenantPath(tenantSlug, '/administracao') },
          { label: 'Auditoria' },
        ]}
        actions={
          <a
            href={exportHref}
            data-testid="audit-export-csv"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-foreground shadow-xs transition hover:bg-muted"
          >
            <Download className="size-3.5 text-primary" aria-hidden />
            Exportar CSV
          </a>
        }
      />

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="audit-summary">
        <StatCard
          label="Registros no recorte"
          value={result.summary.total}
          hint={`Página ${result.page} de ${result.totalPages}`}
          icon={<History className="size-4" aria-hidden />}
        />
        <StatCard
          label="Acessos e exportações"
          value={result.summary.privacyAccesses}
          hint="Leituras de ficha e arquivos gerados (LGPD)"
          icon={<Eye className="size-4" aria-hidden />}
          tone={result.summary.privacyAccesses > 0 ? 'primary' : undefined}
        />
        <StatCard
          label="Mudanças de permissão"
          value={result.summary.permissionChanges}
          hint="Concessões e revogações de papéis"
          icon={<KeyRound className="size-4" aria-hidden />}
          tone={result.summary.permissionChanges > 0 ? 'warning' : undefined}
        />
        <StatCard
          label="Alterações e exclusões"
          value={result.summary.mutations}
          hint="Criações, edições e remoções"
          icon={<FilePenLine className="size-4" aria-hidden />}
        />
      </section>

      <section className="rounded-xl border border-border bg-card p-4 shadow-sm">
        <GetSearchForm
          action={basePath}
          className="space-y-3"
          data-testid="audit-filters"
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <label className="space-y-1 text-xs font-medium text-foreground lg:col-span-2">
              <span>Buscar</span>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <input
                  type="search"
                  name="busca"
                  defaultValue={searchTerm}
                  placeholder="Nome do autor, módulo ou ID..."
                  aria-label="Buscar na trilha de auditoria"
                  data-testid="audit-filter-search"
                  className="block w-full rounded-lg border border-border bg-background py-2 pl-9 pr-3 text-xs font-normal text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>
            </label>

            <label className="space-y-1 text-xs font-medium text-foreground">
              <span>Ação</span>
              <select
                name="acao"
                defaultValue={selectedAction ?? ''}
                aria-label="Filtrar por ação"
                data-testid="audit-filter-action"
                className="block w-full rounded-lg border border-border bg-background px-3 py-2 text-xs font-normal text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                <option value="">Todas as ações</option>
                {AUDIT_FILTER_ACTIONS.map((key) => (
                  <option key={key} value={key}>
                    {AUDIT_ACTION_LABELS[key]}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-xs font-medium text-foreground">
              <span>Módulo</span>
              <select
                name="entidade"
                defaultValue={selectedEntity ?? ''}
                aria-label="Filtrar por módulo"
                data-testid="audit-filter-entity"
                className="block w-full rounded-lg border border-border bg-background px-3 py-2 text-xs font-normal text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                <option value="">Todos os módulos</option>
                {result.availableEntities.map((entity) => (
                  <option key={entity} value={entity}>
                    {auditEntityLabel(entity)}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1 text-xs font-medium text-foreground">
                <span>De</span>
                <input
                  type="date"
                  name="de"
                  defaultValue={de ?? ''}
                  aria-label="Data inicial"
                  className="block w-full rounded-lg border border-border bg-background px-2 py-2 text-xs font-normal text-foreground"
                />
              </label>
              <label className="space-y-1 text-xs font-medium text-foreground">
                <span>Até</span>
                <input
                  type="date"
                  name="ate"
                  defaultValue={ate ?? ''}
                  aria-label="Data final"
                  className="block w-full rounded-lg border border-border bg-background px-2 py-2 text-xs font-normal text-foreground"
                />
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <p className="text-xs text-muted-foreground">
              Fuso exibido: {result.timeZone} · até 25 registros por página
            </p>
            <div className="flex items-center gap-2">
              {hasFilters ? (
                <Link
                  href={basePath}
                  data-testid="audit-filter-clear"
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
                >
                  <RotateCcw className="size-3.5" aria-hidden />
                  Limpar filtros
                </Link>
              ) : null}
              <button
                type="submit"
                data-testid="audit-filter-apply"
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-1.5 text-xs font-medium text-primary-foreground shadow-xs transition hover:bg-primary/90"
              >
                <Search className="size-3.5" aria-hidden />
                Filtrar
              </button>
            </div>
          </div>
        </GetSearchForm>
      </section>

      {result.entries.length === 0 ? (
        <EmptyState
          icon={History}
          title="Nenhum registro encontrado"
          description={
            hasFilters
              ? 'Nenhum evento de auditoria corresponde aos filtros escolhidos.'
              : 'As alterações e acessos realizados nesta instituição aparecerão aqui automaticamente.'
          }
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
          <ul className="divide-y divide-border" data-testid="audit-page-list">
            {result.entries.map((entry) => {
              const changeEntries = Object.entries(entry.changes);
              const hasDetails =
                changeEntries.length > 0 || Boolean(entry.entityId) || Boolean(entry.ipAddress);

              return (
                <li
                  key={entry.id}
                  className="space-y-2 px-5 py-4"
                  data-testid={`audit-entry-${entry.id}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <Badge tone={auditActionTone(entry.action)} size="sm">
                        {auditActionLabel(entry.action)}
                      </Badge>
                      <span className="font-semibold text-foreground">
                        {auditEntityLabel(entry.entityType)}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        por <strong className="font-medium text-foreground">{entry.actorName ?? 'Sistema'}</strong>
                      </span>
                    </div>

                    <span className="text-xs text-muted-foreground">
                      {formatDateTimePtBr(entry.createdAt, result.timeZone)}
                    </span>
                  </div>

                  {changeEntries.length > 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Campos: {changeEntries.map(([field]) => auditFieldLabel(field)).join(', ')}
                    </p>
                  ) : null}

                  {hasDetails ? (
                    <details className="rounded-lg border border-border/70 bg-background/60 px-3 py-2 text-xs">
                      <summary className="cursor-pointer font-medium text-primary">
                        Ver detalhes
                      </summary>
                      <div className="mt-2.5 space-y-2">
                        {changeEntries.length > 0 ? (
                          <div className="relative overflow-x-auto rounded-md border border-border bg-card">
                            <table className="w-full text-xs">
                              <thead className="border-b border-border bg-muted/40 text-left text-muted-foreground">
                                <tr>
                                  <th className="px-3 py-1.5 font-medium">Campo</th>
                                  <th className="px-3 py-1.5 font-medium">Antes</th>
                                  <th className="px-3 py-1.5 font-medium">Depois</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-border/60">
                                {changeEntries.map(([field, diff]) => (
                                  <tr key={field}>
                                    <td className="px-3 py-1.5 font-medium text-foreground">
                                      {auditFieldLabel(field)}
                                    </td>
                                    <td className="px-3 py-1.5 text-muted-foreground">
                                      {formatAuditValue(diff?.from)}
                                    </td>
                                    <td className="px-3 py-1.5 font-medium text-foreground">
                                      {formatAuditValue(diff?.to)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        ) : null}

                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
                          {entry.entityId ? (
                            <span>
                              ID do registro: <code className="font-mono text-foreground">{entry.entityId}</code>
                            </span>
                          ) : null}
                          {entry.ipAddress ? (
                            <span>
                              IP: <code className="font-mono text-foreground">{entry.ipAddress}</code>
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </details>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {result.totalPages > 1 ? (
        <nav
          className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-2.5 text-xs"
          aria-label="Paginação da trilha de auditoria"
          data-testid="audit-pagination"
        >
          <span className="text-muted-foreground">
            Página {result.page} de {result.totalPages} ({result.total} registros)
          </span>
          <div className="flex items-center gap-2">
            {result.page > 1 ? (
              <Link
                href={pageHref(result.page - 1)}
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-3 py-1.5 font-medium text-foreground transition hover:bg-muted"
              >
                <ChevronLeft className="size-3.5" aria-hidden />
                Anterior
              </Link>
            ) : null}
            {result.page < result.totalPages ? (
              <Link
                href={pageHref(result.page + 1)}
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-3 py-1.5 font-medium text-foreground transition hover:bg-muted"
              >
                Próxima
                <ChevronRight className="size-3.5" aria-hidden />
              </Link>
            ) : null}
          </div>
        </nav>
      ) : null}
    </main>
  );
}
