import { isPubliclyVisible } from '@/domain/events/event-rules';
import { registrationIsLive } from '@/domain/events/registration-rules';
import { formatZonedDateTime } from '@/domain/events/scheduling-rules';
import { parseMobileRequiredUuidParam } from '@/domain/mobile/mobile-participant-rules';
import {
  guardMobileTenantRoute,
  mobileJsonError,
  mobileJsonOk,
} from '@/lib/auth/guard-mobile-api';
import { withTenant } from '@/lib/db/tenant-client';
import { listMyFavoriteActivityIds } from '@/lib/events/agenda-service';

export const dynamic = 'force-dynamic';

/**
 * GET /api/mobile/v1/t/[tenantSlug]/eventos/[eventId]/atividades
 * Lista a programação pública de um evento com marcação de inscrição e favorito do usuário.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ tenantSlug: string; eventId: string }> },
) {
  const { tenantSlug, eventId } = await context.params;
  const guard = await guardMobileTenantRoute({ request, tenantSlug });
  if (!guard.ok) return guard.response;

  const parsedEventId = parseMobileRequiredUuidParam(eventId, 'Identificador do evento');
  if (!parsedEventId.ok) {
    return mobileJsonError('INVALID_INPUT', parsedEventId.message);
  }

  const [eventData, favoriteIds] = await Promise.all([
    withTenant(guard.tenantId, async (tx) => {
      const event = await tx.event.findFirst({
        where: { id: parsedEventId.id, tenantId: guard.tenantId, deletedAt: null },
        select: { id: true, slug: true, title: true, status: true, timezone: true },
      });
      if (!event || !isPubliclyVisible(event.status)) return null;

      const [activities, registrations] = await Promise.all([
        tx.activity.findMany({
          where: {
            tenantId: guard.tenantId,
            eventId: event.id,
            deletedAt: null,
            status: { not: 'DRAFT' },
          },
          orderBy: [{ startsAt: 'asc' }, { title: 'asc' }],
          select: {
            id: true,
            title: true,
            type: true,
            status: true,
            startsAt: true,
            endsAt: true,
            workloadMinutes: true,
            requiresRegistration: true,
            room: { select: { name: true } },
          },
        }),
        tx.registration.findMany({
          where: {
            tenantId: guard.tenantId,
            eventId: event.id,
            userId: guard.user.id,
            activityId: { not: null },
            deletedAt: null,
          },
          select: { activityId: true, status: true },
        }),
      ]);

      return { event, activities, registrations };
    }),
    listMyFavoriteActivityIds({
      tenantId: guard.tenantId,
      userId: guard.user.id,
      eventId: parsedEventId.id,
    }),
  ]);

  if (!eventData) {
    return mobileJsonError('NOT_FOUND', 'Evento não encontrado nesta instituição.');
  }

  const favoriteSet = new Set(favoriteIds);
  const registrationByActivity = new Map<string, string>();
  for (const reg of eventData.registrations) {
    if (reg.activityId && registrationIsLive(reg.status)) {
      registrationByActivity.set(reg.activityId, reg.status);
    }
  }

  const tz = eventData.event.timezone || 'America/Sao_Paulo';

  return mobileJsonOk({
    eventId: eventData.event.id,
    eventSlug: eventData.event.slug,
    eventTitle: eventData.event.title,
    timezone: tz,
    activities: eventData.activities.map((act) => {
      const regStatus = registrationByActivity.get(act.id) ?? null;
      return {
        id: act.id,
        title: act.title,
        type: act.type,
        status: act.status,
        startsAt: act.startsAt,
        endsAt: act.endsAt,
        startsAtLabel: formatZonedDateTime(act.startsAt, tz),
        endsAtLabel: formatZonedDateTime(act.endsAt, tz),
        roomName: act.room?.name ?? null,
        workloadMinutes: act.workloadMinutes,
        requiresRegistration: act.requiresRegistration,
        registered: regStatus !== null,
        registrationStatus: regStatus,
        favorited: favoriteSet.has(act.id),
      };
    }),
  });
}
