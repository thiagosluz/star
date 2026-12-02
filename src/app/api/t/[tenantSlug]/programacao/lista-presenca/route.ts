import { guardAction } from '@/lib/auth/guard-action';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { isUuid } from '@/domain/validation/id-rules';
import { tenantApiError } from '@/lib/api/tenant-api-error';
import { getActivityRoster } from '@/lib/events/activity-roster-service';
import { renderAttendanceSheetPdf } from '@/lib/events/attendance-sheet-renderer';
import { attendanceSheetFileName } from '@/domain/events/activity-roster-rules';
import { recordAudit } from '@/lib/admin/audit';
import { extractClientIp } from '@/lib/http/request-meta';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  FOLHA DE PRESENÇA EM PDF A4 POR ATIVIDADE (FASE 141 · ADR-540)
 *  `GET /api/t/<slug>/programacao/lista-presenca?eventId=<uuid>&activityId=<uuid>[&incluirPendentes=1]`
 *
 *  Fica fora de `/eventos/[eventSlug]` pela mesma razão da folha de crachás:
 *  evita conflito de parâmetro dinâmico no Next.js App Router.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ tenantSlug: string }> },
): Promise<Response> {
  const { tenantSlug } = await context.params;
  const url = new URL(request.url);
  const eventId = url.searchParams.get('eventId') ?? '';
  const activityId = url.searchParams.get('activityId') ?? '';
  const incluirPendentes = url.searchParams.get('incluirPendentes') === '1';

  if (!isUuid(eventId)) {
    return tenantApiError(
      400,
      'INVALID_INPUT',
      'Informe um identificador válido de evento para gerar a lista de presença.',
    );
  }
  if (!isUuid(activityId)) {
    return tenantApiError(
      400,
      'INVALID_INPUT',
      'Informe um identificador válido de atividade para gerar a lista de presença.',
    );
  }

  const auth = await guardAction({
    tenantSlug,
    permission: PERMISSIONS.EVENT_UPDATE,
    allowedScopes: ['TENANT', 'EVENT'],
    eventId,
  });

  if (!auth.ok) {
    return tenantApiError(403, auth.state.code ?? 'FORBIDDEN', auth.state.message ?? 'Permissão negada.');
  }

  const result = await getActivityRoster({
    tenantId: auth.tenantId,
    eventId,
    activityId,
  });

  if (!result.ok) {
    return tenantApiError(404, result.code, result.message);
  }

  const { roster } = result;
  const printableEntries = roster.entries.filter((entry) =>
    incluirPendentes
      ? entry.filterBucket === 'CONFIRMED' || entry.filterBucket === 'PENDING'
      : entry.filterBucket === 'CONFIRMED',
  );

  const ipAddress = extractClientIp(request.headers);
  const userAgent = request.headers.get('user-agent') ?? null;
  await recordAudit({
    tenantId: auth.tenantId,
    userId: auth.userId,
    action: 'EXPORT',
    entityType: 'Activity',
    entityId: roster.activityId,
    ipAddress,
    userAgent,
    changes: {
      attendanceSheetPdf: {
        from: null,
        to: {
          eventId: roster.eventId,
          incluirPendentes,
          rowCount: printableEntries.length,
        },
      },
    },
  });

  const pdf = renderAttendanceSheetPdf({
    tenantName: roster.tenantName,
    eventTitle: roster.eventTitle,
    activityTitle: roster.activityTitle,
    roomName: roster.roomName,
    startsAt: roster.startsAt,
    endsAt: roster.endsAt,
    timeZone: roster.eventTimezone,
    generatedAt: new Date(),
    rows: printableEntries.map((entry) => ({
      name: entry.name,
      emailMasked: entry.emailMasked,
      statusLabel: entry.statusLabel,
    })),
  });

  return new Response(new Uint8Array(pdf), {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `inline; filename="${attendanceSheetFileName(roster.eventSlug, roster.activitySlug)}"`,
      'cache-control': 'no-store',
    },
  });
}
