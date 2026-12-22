import { ChevronLeft, ChevronRight, ReceiptText } from 'lucide-react';

import { requirePagePermission } from '@/lib/auth/guard-page';
import { countXpHistory, listXpHistory } from '@/lib/gamification/xp-service';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { formatDateTimePtBr } from '@/domain/shared/date-format';
import { pluralPt } from '@/domain/shared/text-rules';
import { XP_SOURCE_LABELS } from '@/domain/gamification/xp-rules';
import { XP_HISTORY_PAGE_SIZE, xpEntryDetail, xpHistoryPage } from '@/domain/gamification/achievements-view-rules';
import { Breadcrumbs, PageHeader } from '@/components/ui';
import { AppLink } from '@/components/ui/app-link';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';
import { XpEntryText } from '@/components/gamification/xp-entry-text';

export const metadata = { title: 'Extrato de XP' };
export const dynamic = 'force-dynamic';

/**
 * O extrato inteiro, por página (FASE 194 · ADR-695).
 *
 * A tela de conquistas mostra os últimos lançamentos e cortava o resto sem dizer.
 * Esta página é o "resto": a mesma linha (rótulo, detalhe sem eco, data, valor) e o
 * saldo depois de cada lançamento — é o que permite conferir uma conta de XP.
 */
export default async function XpHistoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ pagina?: string }>;
}) {
  const { tenantSlug } = await params;
  const { pagina } = await searchParams;

  const { tenantId, userId } = await requirePagePermission({
    tenantSlug,
    permission: PERMISSIONS.XP_READ_OWN,
  });

  const total = await countXpHistory(tenantId, userId);
  const { page, pages, skip } = xpHistoryPage(pagina, total);
  const result = await listXpHistory(tenantId, userId, XP_HISTORY_PAGE_SIZE, skip);
  const entries = result.ok ? result.entries : [];
  const base = tenantPath(tenantSlug, '/conquistas/extrato');
  const pageHref = (target: number) => (target <= 1 ? base : `${base}?pagina=${target}`);

  return (
    <main className="page-leitura space-y-6">
      <Breadcrumbs
        items={[
          { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
          { label: 'Conquistas', href: tenantPath(tenantSlug, '/conquistas') },
          { label: 'Extrato de XP' },
        ]}
      />

      <PageHeader
        title="Extrato de XP"
        eyebrow={TENANT_NAV_GROUPS.participacao}
        icon={<ReceiptText className="size-6 text-primary" aria-hidden />}
        description={
          total > 0
            ? `${pluralPt(total, 'lançamento', 'lançamentos')}, do mais recente para o mais antigo. O saldo mostra o total depois de cada um.`
            : 'Cada ação que vale XP aparece aqui, com a data e o saldo depois dela.'
        }
      />

      {!result.ok ? (
        <p className="rounded-lg border border-destructive/40 bg-card p-5 text-sm text-destructive">{result.message}</p>
      ) : entries.length === 0 ? (
        <p className="rounded-lg border border-border bg-card p-6 text-sm text-muted-foreground" data-testid="xp-history-empty">
          Nenhum XP registrado ainda.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-card" data-testid="xp-history-full">
          {entries.map((entry) => {
            const label = XP_SOURCE_LABELS[entry.source] ?? entry.source;
            return (
              <li key={entry.id} className="flex items-center justify-between gap-3 p-3">
                <XpEntryText
                  label={label}
                  detail={xpEntryDetail(entry.reason, label)}
                  when={formatDateTimePtBr(entry.createdAt)}
                />
                <div className="shrink-0 text-right">
                  <p
                    className={`text-sm font-medium tabular-nums ${
                      entry.amount >= 0 ? 'text-success-strong' : 'text-destructive'
                    }`}
                  >
                    {entry.amount >= 0 ? '+' : ''}
                    {entry.amount.toLocaleString('pt-BR')}
                  </p>
                  {entry.balanceAfter !== null ? (
                    <p className="text-xs tabular-nums text-muted-foreground">
                      saldo {entry.balanceAfter.toLocaleString('pt-BR')}
                    </p>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {pages > 1 ? (
        <nav
          className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-2.5 text-xs"
          aria-label="Paginação do extrato"
          data-testid="xp-history-pagination"
        >
          <span className="text-muted-foreground">
            Página {page} de {pages}
          </span>
          <div className="flex items-center gap-2">
            {page > 1 ? (
              <AppLink
                href={pageHref(page - 1)}
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-3 py-1.5 font-medium text-foreground transition hover:bg-muted"
              >
                <ChevronLeft className="size-3.5" aria-hidden />
                Mais recentes
              </AppLink>
            ) : null}
            {page < pages ? (
              <AppLink
                href={pageHref(page + 1)}
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-3 py-1.5 font-medium text-foreground transition hover:bg-muted"
                data-testid="xp-history-next"
              >
                Mais antigos
                <ChevronRight className="size-3.5" aria-hidden />
              </AppLink>
            ) : null}
          </div>
        </nav>
      ) : null}
    </main>
  );
}
