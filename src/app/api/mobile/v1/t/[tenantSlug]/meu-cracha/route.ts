import {
  mapCredentialErrorToMobileCode,
  parseMobileRequiredEventIdParam,
} from '@/domain/mobile/mobile-participant-rules';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import {
  guardMobileTenantRoute,
  mobileJsonError,
  mobileJsonOk,
} from '@/lib/auth/guard-mobile-api';
import { getOwnCredential } from '@/lib/events/credential-service';

export const dynamic = 'force-dynamic';

/**
 * GET /api/mobile/v1/t/[tenantSlug]/meu-cracha?evento=<eventId>
 * Retorna (ou emite de forma idempotente) o crachá virtual do participante com QR, tema e verso.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ tenantSlug: string }> },
) {
  const { tenantSlug } = await context.params;
  const guard = await guardMobileTenantRoute({
    request,
    tenantSlug,
    permission: PERMISSIONS.REGISTRATION_READ_OWN,
  });
  if (!guard.ok) return guard.response;

  const url = new URL(request.url);
  const parsedEventId = parseMobileRequiredEventIdParam(url.searchParams.get('evento'));
  if (!parsedEventId.ok) {
    return mobileJsonError('INVALID_INPUT', parsedEventId.message);
  }

  const result = await getOwnCredential({
    tenantId: guard.tenantId,
    userId: guard.user.id,
    eventId: parsedEventId.eventId,
  });

  if (!result.ok) {
    return mobileJsonError(mapCredentialErrorToMobileCode(result.code), result.message);
  }

  return mobileJsonOk({
    credential: {
      eventId: result.eventId,
      eventTitle: result.eventTitle,
      eventSlug: result.eventSlug,
      startsAt: result.startsAt,
      credentialId: result.credentialId,
      code: result.code,
      qrPayload: result.qrPayload,
      state: result.state,
      issuedAt: result.issuedAt,
      category: result.category,
      registrations: result.registrations,
      attendedActivities: result.attendedActivities,
      minutesAttended: result.minutesAttended,
      theme: result.theme,
      badgeBack: result.badgeBack,
    },
  });
}
