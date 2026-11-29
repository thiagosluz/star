/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  APLICAÇÃO — Consulta paginada e filtrada da Trilha de Auditoria (FASE 143)
 *
 *  Roda integralmente sob `withTenant` (RLS), oferecendo filtros por ação,
 *  módulo/entidade, busca por autor ou ID, intervalo de datas e contadores
 *  agrupados do recorte.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import type { Prisma } from '@/generated/prisma/client';
import { withTenant } from '@/lib/db/tenant-client';
import { isUuid } from '@/domain/validation/id-rules';
import type { AuditFilterAction } from '@/domain/admin/audit-presentation-rules';

export interface AuditLogRow {
  readonly id: string;
  readonly action: string;
  readonly entityType: string;
  readonly entityId: string | null;
  readonly changes: Record<string, { from: unknown; to: unknown }>;
  readonly actorName: string | null;
  readonly ipAddress: string | null;
  readonly createdAt: Date;
}

export interface AuditLogPageResult {
  readonly entries: readonly AuditLogRow[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
  readonly totalPages: number;
  readonly timeZone: string;
  readonly availableEntities: readonly string[];
  readonly summary: {
    readonly total: number;
    readonly privacyAccesses: number;
    readonly permissionChanges: number;
    readonly mutations: number;
  };
}

export async function queryTenantAuditLog(input: {
  tenantId: string;
  action?: AuditFilterAction | null;
  entityType?: string | null;
  query?: string | null;
  from?: Date | null;
  to?: Date | null;
  page?: number;
  pageSize?: number;
}): Promise<AuditLogPageResult> {
  const pageSize = Math.min(Math.max(1, input.pageSize ?? 25), 1000);
  const requestedPage = Math.max(1, input.page ?? 1);

  return withTenant(input.tenantId, async (tx) => {
    const where: Prisma.AuditLogWhereInput = {
      tenantId: input.tenantId,
    };

    if (input.action) {
      where.action = input.action;
    }

    if (input.entityType && input.entityType.trim().length > 0) {
      where.entityType = input.entityType.trim();
    }

    if (input.from || input.to) {
      where.createdAt = {
        ...(input.from ? { gte: input.from } : {}),
        ...(input.to ? { lte: input.to } : {}),
      };
    }

    const q = input.query?.trim() ?? '';
    if (q.length > 0) {
      where.OR = [
        { user: { name: { contains: q, mode: 'insensitive' } } },
        { entityType: { contains: q, mode: 'insensitive' } },
        ...(isUuid(q) ? [{ entityId: q }] : []),
      ];
    }

    const [tenant, total, groupedActions, distinctEntities] = await Promise.all([
      tx.tenant.findUnique({
        where: { id: input.tenantId },
        select: { timezone: true },
      }),
      tx.auditLog.count({ where }),
      tx.auditLog.groupBy({
        by: ['action'],
        where,
        _count: { _all: true },
      }),
      tx.auditLog.findMany({
        where: { tenantId: input.tenantId },
        distinct: ['entityType'],
        select: { entityType: true },
        orderBy: { entityType: 'asc' },
        take: 100,
      }),
    ]);

    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(requestedPage, totalPages);

    const rows = await tx.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        action: true,
        entityType: true,
        entityId: true,
        changes: true,
        ipAddress: true,
        createdAt: true,
        user: { select: { name: true } },
      },
    });

    const countByAction = new Map<string, number>();
    for (const g of groupedActions) {
      countByAction.set(g.action, g._count._all);
    }

    const privacyAccesses =
      (countByAction.get('READ') ?? 0) + (countByAction.get('EXPORT') ?? 0);
    const permissionChanges = countByAction.get('PERMISSION_CHANGE') ?? 0;
    const mutations =
      (countByAction.get('CREATE') ?? 0) +
      (countByAction.get('UPDATE') ?? 0) +
      (countByAction.get('DELETE') ?? 0);

    return {
      entries: rows.map((row) => ({
        id: row.id,
        action: row.action,
        entityType: row.entityType,
        entityId: row.entityId,
        changes: (row.changes as Record<string, { from: unknown; to: unknown }>) ?? {},
        actorName: row.user?.name ?? null,
        ipAddress: row.ipAddress ?? null,
        createdAt: row.createdAt,
      })),
      total,
      page,
      pageSize,
      totalPages,
      timeZone: tenant?.timezone ?? 'America/Bahia',
      availableEntities: distinctEntities.map((item) => item.entityType),
      summary: {
        total,
        privacyAccesses,
        permissionChanges,
        mutations,
      },
    };
  });
}
