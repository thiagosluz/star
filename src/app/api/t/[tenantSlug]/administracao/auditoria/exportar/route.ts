import { guardAction } from '@/lib/auth/guard-action';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantApiError } from '@/lib/api/tenant-api-error';
import { queryTenantAuditLog } from '@/lib/admin/audit-query-service';
import { recordAudit } from '@/lib/admin/audit';
import {
  auditFieldLabel,
  buildAuditCsv,
  parseAuditActionFilter,
  parseAuditDateBoundary,
} from '@/domain/admin/audit-presentation-rules';
import { formatDateTimePtBr } from '@/domain/shared/date-format';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  EXPORTAÇÃO CSV DA TRILHA DE AUDITORIA (FASE 143 · ADR-542)
 *  `GET /api/t/<slug>/administracao/auditoria/exportar?acao=&entidade=&busca=&de=&ate=`
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ tenantSlug: string }> },
): Promise<Response> {
  const { tenantSlug } = await context.params;

  const auth = await guardAction({
    tenantSlug,
    permission: PERMISSIONS.TENANT_AUDIT_READ,
  });

  if (!auth.ok) {
    return tenantApiError(403, auth.state.code ?? 'FORBIDDEN', auth.state.message ?? 'Permissão negada.');
  }

  const url = new URL(request.url);
  const action = parseAuditActionFilter(url.searchParams.get('acao') ?? undefined);
  const entityType = url.searchParams.get('entidade')?.trim() || null;
  const query = url.searchParams.get('busca')?.trim() || null;
  const from = parseAuditDateBoundary(url.searchParams.get('de') ?? undefined, false);
  const to = parseAuditDateBoundary(url.searchParams.get('ate') ?? undefined, true);

  const data = await queryTenantAuditLog({
    tenantId: auth.tenantId,
    action,
    entityType,
    query,
    from,
    to,
    page: 1,
    pageSize: 1000,
  });

  const ipAddress =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    request.headers.get('x-real-ip') ??
    null;
  const userAgent = request.headers.get('user-agent') ?? null;

  await recordAudit({
    tenantId: auth.tenantId,
    userId: auth.userId,
    action: 'EXPORT',
    entityType: 'AuditLog',
    ipAddress,
    userAgent,
    changes: {
      rowCount: { from: null, to: data.entries.length },
    },
  });

  const csv = buildAuditCsv(
    data.entries.map((entry) => ({
      createdAtLabel: formatDateTimePtBr(entry.createdAt, data.timeZone),
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      actorName: entry.actorName,
      ipAddress: entry.ipAddress,
      changesSummary: Object.keys(entry.changes).map(auditFieldLabel).join(', '),
    })),
  );

  const stamp = new Date().toISOString().slice(0, 10);

  return new Response(csv, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="auditoria-${tenantSlug}-${stamp}.csv"`,
      'cache-control': 'no-store',
    },
  });
}
