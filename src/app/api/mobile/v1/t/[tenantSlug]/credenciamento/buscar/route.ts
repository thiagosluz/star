import {
  mapCheckinServiceErrorToMobileCode,
  parseMobileCheckinSearchQuery,
} from '@/domain/mobile/mobile-checkin-rules';
import {
  parseMobileLimitParam,
  parseMobileRequiredEventIdParam,
} from '@/domain/mobile/mobile-participant-rules';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { maskEmail } from '@/domain/participants/participant-rules';
import {
  guardMobileTenantRoute,
  mobileJsonError,
  mobileJsonOk,
} from '@/lib/auth/guard-mobile-api';
import { listCredentialRoster } from '@/lib/events/credential-service';

export const dynamic = 'force-dynamic';

/**
 * GET /api/mobile/v1/t/[tenantSlug]/credenciamento/buscar?evento=<eventId>&q=<termo>
 * Busca participantes do evento por nome, e-mail ou código de crachá para atendimento no balcão.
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

  const parsedQuery = parseMobileCheckinSearchQuery(url.searchParams.get('q'));
  if (!parsedQuery.ok) {
    return mobileJsonError('INVALID_INPUT', parsedQuery.message);
  }

  const limit = parseMobileLimitParam(url.searchParams.get('limite'), 20, 50);

  const rosterRes = await listCredentialRoster({
    tenantId: guard.tenantId,
    eventId: parsedEventId.eventId,
    query: parsedQuery.data,
  });

  if (!rosterRes.ok) {
    return mobileJsonError(
      mapCheckinServiceErrorToMobileCode(rosterRes.code),
      rosterRes.message,
    );
  }

  const entries = rosterRes.entries.slice(0, limit).map((entry) => ({
    userId: entry.userId,
    name: entry.name,
    email: maskEmail(entry.email),
    code: entry.credential?.code ?? null,
    credentialState: entry.credential?.state ?? null,
    category: entry.credential?.category ?? null,
    arrivedAt: entry.arrivedAt,
    attendedActivities: entry.attendedActivities,
    minutesAttended: entry.minutesAttended,
  }));

  return mobileJsonOk({
    eventId: parsedEventId.eventId,
    query: parsedQuery.data,
    total: rosterRes.entries.length,
    entries,
  });
}
