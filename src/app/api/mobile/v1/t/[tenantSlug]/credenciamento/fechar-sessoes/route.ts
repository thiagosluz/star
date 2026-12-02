import {
  mapCheckinServiceErrorToMobileCode,
  parseMobileCloseSessionsBody,
} from '@/domain/mobile/mobile-checkin-rules';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import {
  guardMobileTenantRoute,
  mobileJsonError,
  mobileJsonOk,
} from '@/lib/auth/guard-mobile-api';
import { closeOpenSessions } from '@/lib/events/credential-service';

export const dynamic = 'force-dynamic';

/**
 * POST /api/mobile/v1/t/[tenantSlug]/credenciamento/fechar-sessoes
 * Encerra sessões abertas de uma atividade ou da portaria calculando os minutos reais.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ tenantSlug: string }> },
) {
  const { tenantSlug } = await context.params;
  let rawBody: unknown = null;
  try {
    rawBody = await request.json();
  } catch {
    rawBody = null;
  }

  const parsed = parseMobileCloseSessionsBody(rawBody);
  const guard = await guardMobileTenantRoute({
    request,
    tenantSlug,
    permission: PERMISSIONS.REGISTRATION_CHECKIN,
    allowedScopes: ['TENANT', 'EVENT'],
    eventId: parsed.ok ? parsed.data.eventId : undefined,
  });
  if (!guard.ok) return guard.response;

  if (!parsed.ok) {
    return mobileJsonError('INVALID_INPUT', parsed.message);
  }

  const result = await closeOpenSessions({
    tenantId: guard.tenantId,
    eventId: parsed.data.eventId,
    activityId: parsed.data.activityId,
    actorId: guard.user.id,
  });

  if (!result.ok) {
    return mobileJsonError(mapCheckinServiceErrorToMobileCode(result.code), result.message);
  }

  return mobileJsonOk({
    eventId: parsed.data.eventId,
    activityId: parsed.data.activityId,
    closed: result.closed,
    minutes: result.minutes,
  });
}
