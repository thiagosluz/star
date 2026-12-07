/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  CORRIGIR CIDADE E ESTADO GRAVADOS ANTES DA F187 (ADR-672)
 *
 *  Passa por instituições e eventos, decide linha a linha com `planLocationFix`
 *  (domínio) e, só quando pedido, grava. Por padrão é um RELATÓRIO: a operação lê o
 *  que vai mudar e o que não foi reconhecido antes de aplicar.
 *
 *  A gravação é CONDICIONAL aos valores lidos (`updateMany` com cidade, estado e
 *  código antigos no `where`): se alguém editou a linha entre a leitura e a escrita,
 *  a correção não passa por cima — conta como "mudou durante a passada" e fica para
 *  a próxima.
 *
 *  Plataforma, não tenant: lê e grava em todas as instituições, por isso mora em
 *  `src/lib/platform/**` (invariante 1).
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { adminPrisma } from '@/lib/db/admin-client';
import { planLocationFix } from '@/domain/shared/brazil-locations';

export type LocationNormalizationItem = {
  kind: 'tenant' | 'event';
  id: string;
  label: string;
  from: { state: string | null; city: string | null };
  to?: { state: string | null; city: string | null; cityIbgeCode: number | null };
  reason?: string;
};

export type LocationNormalizationReport = {
  scanned: number;
  fixed: LocationNormalizationItem[];
  unresolved: LocationNormalizationItem[];
  /** Linhas que mudaram entre a leitura e a escrita (só com `apply`). */
  changedMeanwhile: number;
  applied: boolean;
};

export async function normalizeStoredLocations(options: {
  apply: boolean;
  /**
   * Restringe a passada a estas instituições (e aos eventos delas). A CLI não usa:
   * existe para o teste de integração não reescrever dado de outra suíte no banco
   * compartilhado.
   */
  onlyTenantIds?: string[];
}): Promise<LocationNormalizationReport> {
  const report: LocationNormalizationReport = {
    scanned: 0,
    fixed: [],
    unresolved: [],
    changedMeanwhile: 0,
    applied: options.apply,
  };

  const tenants = await adminPrisma.tenant.findMany({
    where: {
      OR: [{ city: { not: null } }, { state: { not: null } }],
      ...(options.onlyTenantIds ? { id: { in: options.onlyTenantIds } } : {}),
    },
    select: { id: true, name: true, city: true, state: true, cityIbgeCode: true },
  });

  for (const tenant of tenants) {
    report.scanned += 1;
    const plan = planLocationFix(tenant);
    const base = {
      kind: 'tenant' as const,
      id: tenant.id,
      label: tenant.name,
      from: { state: tenant.state, city: tenant.city },
    };
    if (plan.kind === 'unresolved') report.unresolved.push({ ...base, reason: plan.reason });
    if (plan.kind !== 'fix') continue;

    const to = { state: plan.state, city: plan.city, cityIbgeCode: plan.cityIbgeCode };
    if (options.apply) {
      const result = await adminPrisma.tenant.updateMany({
        where: { id: tenant.id, city: tenant.city, state: tenant.state, cityIbgeCode: tenant.cityIbgeCode },
        data: to,
      });
      if (result.count === 0) {
        report.changedMeanwhile += 1;
        continue;
      }
    }
    report.fixed.push({ ...base, to });
  }

  const events = await adminPrisma.event.findMany({
    where: {
      deletedAt: null,
      OR: [{ city: { not: null } }, { state: { not: null } }],
      ...(options.onlyTenantIds ? { tenantId: { in: options.onlyTenantIds } } : {}),
    },
    select: { id: true, title: true, city: true, state: true, country: true, cityIbgeCode: true },
  });

  for (const event of events) {
    report.scanned += 1;
    const plan = planLocationFix(event);
    const base = {
      kind: 'event' as const,
      id: event.id,
      label: event.title,
      from: { state: event.state, city: event.city },
    };
    if (plan.kind === 'unresolved') report.unresolved.push({ ...base, reason: plan.reason });
    if (plan.kind !== 'fix') continue;

    const to = { state: plan.state, city: plan.city, cityIbgeCode: plan.cityIbgeCode };
    if (options.apply) {
      const result = await adminPrisma.event.updateMany({
        where: { id: event.id, city: event.city, state: event.state, cityIbgeCode: event.cityIbgeCode },
        data: to,
      });
      if (result.count === 0) {
        report.changedMeanwhile += 1;
        continue;
      }
    }
    report.fixed.push({ ...base, to });
  }

  return report;
}
