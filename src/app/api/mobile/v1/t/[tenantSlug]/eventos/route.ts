import {
  parseMobileLimitParam,
  parseMobilePageParam,
} from '@/domain/mobile/mobile-participant-rules';
import { guardMobileTenantRoute, mobileJsonOk } from '@/lib/auth/guard-mobile-api';
import { listPublicEventsForParticipant } from '@/lib/events/event-repository';
import { listMyRegistrations } from '@/lib/events/registration-read-service';

export const dynamic = 'force-dynamic';

/**
 * GET /api/mobile/v1/t/[tenantSlug]/eventos
 * Lista eventos públicos da instituição indicando em quais o usuário já está inscrito.
 * Os que ainda não terminaram vêm primeiro: o app mostra a primeira página.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ tenantSlug: string }> },
) {
  const { tenantSlug } = await context.params;
  const guard = await guardMobileTenantRoute({ request, tenantSlug });
  if (!guard.ok) return guard.response;

  const url = new URL(request.url);
  const page = parseMobilePageParam(url.searchParams.get('pagina'));
  const pageSize = parseMobileLimitParam(url.searchParams.get('limite'), 20, 50);

  const registrations = await listMyRegistrations(guard.tenantId, guard.user.id);
  const registeredSet = new Set(registrations.map((registration) => registration.eventId));

  const eventsPage = await listPublicEventsForParticipant(guard.tenantId, {
    registeredEventIds: [...registeredSet],
    page,
    pageSize,
  });

  return mobileJsonOk({
    events: eventsPage.events.map((event) => ({
      ...event,
      registered: registeredSet.has(event.id),
    })),
    pagination: {
      total: eventsPage.total,
      page: eventsPage.page,
      pageSize: eventsPage.pageSize,
      totalPages: eventsPage.totalPages,
      hasPrev: eventsPage.hasPrev,
      hasNext: eventsPage.hasNext,
    },
    registeredEventIds: [...registeredSet],
  });
}
