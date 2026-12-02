import { parseMobileRequiredEventIdParam } from '@/domain/mobile/mobile-participant-rules';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import {
  guardMobileTenantRoute,
  mobileJsonError,
  mobileJsonOk,
} from '@/lib/auth/guard-mobile-api';
import { withTenant } from '@/lib/db/tenant-client';
import { getCheckinDeskSummary } from '@/lib/events/attendance-service';

export const dynamic = 'force-dynamic';

/**
 * GET /api/mobile/v1/t/[tenantSlug]/credenciamento/contexto?evento=<eventId>
 * Retorna os metadados do evento, resumo ao vivo e lista de atividades para o coletor mobile.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ tenantSlug: string }> },
) {
  const { tenantSlug } = await context.params;
  const url = new URL(request.url);
  const parsedEventId = parseMobileRequiredEventIdParam(url.searchParams.get('evento'));

  const guard = await guardMobileTenantRoute({
    request,
    tenantSlug,
    permission: PERMISSIONS.REGISTRATION_CHECKIN,
    allowedScopes: ['TENANT', 'EVENT'],
    eventId: parsedEventId.ok ? parsedEventId.eventId : undefined,
  });
  if (!guard.ok) return guard.response;

  if (!parsedEventId.ok) {
    return mobileJsonError('INVALID_INPUT', parsedEventId.message);
  }

  const data = await withTenant(guard.tenantId, async (tx) => {
    const event = await tx.event.findFirst({
      where: { id: parsedEventId.eventId, tenantId: guard.tenantId, deletedAt: null },
      select: {
        id: true,
        slug: true,
        title: true,
        status: true,
        startsAt: true,
        endsAt: true,
        timezone: true,
      },
    });
    if (!event) return null;

    const [activities, summary] = await Promise.all([
      tx.activity.findMany({
        where: {
          eventId: event.id,
          tenantId: guard.tenantId,
          deletedAt: null,
          status: { not: 'DRAFT' },
        },
        orderBy: { startsAt: 'asc' },
        select: {
          id: true,
          slug: true,
          title: true,
          type: true,
          status: true,
          startsAt: true,
          endsAt: true,
          room: { select: { name: true } },
        },
      }),
      getCheckinDeskSummary(guard.tenantId, event.id, tx),
    ]);

    return {
      event,
      summary,
      activities: activities.map((activity) => ({
        id: activity.id,
        slug: activity.slug,
        title: activity.title,
        type: activity.type,
        status: activity.status,
        startsAt: activity.startsAt,
        endsAt: activity.endsAt,
        roomName: activity.room?.name ?? null,
      })),
    };
  });

  if (!data) {
    return mobileJsonError('NOT_FOUND', 'Evento não encontrado nesta instituição.');
  }

  return mobileJsonOk(data);
}
