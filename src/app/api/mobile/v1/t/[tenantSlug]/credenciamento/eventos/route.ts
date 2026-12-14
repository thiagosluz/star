import { resolveAuthorizedCheckinEventsScope } from '@/domain/mobile/mobile-checkin-rules';
import { parseMobileLimitParam } from '@/domain/mobile/mobile-participant-rules';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { guardMobileTenantRoute, mobileJsonOk } from '@/lib/auth/guard-mobile-api';
import { withTenant } from '@/lib/db/tenant-client';

export const dynamic = 'force-dynamic';

/**
 * GET /api/mobile/v1/t/[tenantSlug]/credenciamento/eventos?limite=
 * Lista os eventos da instituição em que o operador autenticado pode realizar
 * credenciamento (`registration:checkin` em escopo `TENANT` ou `EVENT`).
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ tenantSlug: string }> },
) {
  const { tenantSlug } = await context.params;
  const guard = await guardMobileTenantRoute({
    request,
    tenantSlug,
    permission: PERMISSIONS.REGISTRATION_CHECKIN,
    allowedScopes: ['TENANT', 'EVENT'],
  });
  if (!guard.ok) return guard.response;

  const url = new URL(request.url);
  const limit = parseMobileLimitParam(url.searchParams.get('limite'), 30, 100);
  const scope = resolveAuthorizedCheckinEventsScope(guard.principal);

  if (!scope.allEvents && scope.eventIds.length === 0) {
    return mobileJsonOk({ events: [], total: 0 });
  }

  const events = await withTenant(guard.tenantId, (tx) =>
    tx.event.findMany({
      where: {
        tenantId: guard.tenantId,
        deletedAt: null,
        status: { not: 'CANCELED' },
        ...(scope.allEvents ? {} : { id: { in: [...scope.eventIds] } }),
      },
      orderBy: [{ startsAt: 'desc' }, { title: 'asc' }],
      take: limit,
      select: {
        id: true,
        slug: true,
        title: true,
        status: true,
        startsAt: true,
        endsAt: true,
        city: true,
        state: true,
        venueName: true,
        timezone: true,
      },
    }),
  );

  return mobileJsonOk({
    events: events.map((event) => ({
      id: event.id,
      slug: event.slug,
      title: event.title,
      status: event.status,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
      city: event.city,
      state: event.state,
      venueName: event.venueName,
      timezone: event.timezone,
      registered: false,
    })),
    total: events.length,
  });
}
