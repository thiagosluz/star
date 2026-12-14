import { mapCheckinServiceErrorToMobileCode } from '@/domain/mobile/mobile-checkin-rules';
import {
  parseMobileLimitParam,
  parseMobileRequiredEventIdParam,
} from '@/domain/mobile/mobile-participant-rules';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import {
  guardMobileTenantRoute,
  mobileJsonError,
  mobileJsonOk,
} from '@/lib/auth/guard-mobile-api';
import { listOfflineRosterSnapshot } from '@/lib/events/credential-service';

export const dynamic = 'force-dynamic';

/**
 * GET /api/mobile/v1/t/[tenantSlug]/credenciamento/lista-offline?evento=<eventId>&cursor=<id>&limite=<n>
 * Snapshot paginado e minimizado (sem PII sensível) para busca e validação
 * offline no app móvel de credenciamento.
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

  const limit = parseMobileLimitParam(url.searchParams.get('limite'), 1000, 2000);
  const cursor = url.searchParams.get('cursor');

  const snapshot = await listOfflineRosterSnapshot({
    tenantId: guard.tenantId,
    eventId: parsedEventId.eventId,
    actorId: guard.user.id,
    cursor,
    limit,
  });

  if (!snapshot.ok) {
    return mobileJsonError(
      mapCheckinServiceErrorToMobileCode(snapshot.code),
      snapshot.message,
    );
  }

  return mobileJsonOk({
    eventId: snapshot.eventId,
    generatedAt: snapshot.generatedAt,
    expiresAt: snapshot.expiresAt,
    nextCursor: snapshot.nextCursor,
    items: snapshot.items,
  });
}
