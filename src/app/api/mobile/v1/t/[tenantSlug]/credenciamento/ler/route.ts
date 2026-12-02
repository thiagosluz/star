import {
  mapCheckinServiceErrorToMobileCode,
  parseMobileSingleScanBody,
} from '@/domain/mobile/mobile-checkin-rules';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import {
  guardMobileTenantRoute,
  mobileJsonError,
  mobileJsonOk,
} from '@/lib/auth/guard-mobile-api';
import { recordCredentialPresence } from '@/lib/events/credential-service';

export const dynamic = 'force-dynamic';

/**
 * POST /api/mobile/v1/t/[tenantSlug]/credenciamento/ler
 * Registra uma leitura de QR Code ou código de crachá no contexto (Portaria ou Atividade).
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

  const parsed = parseMobileSingleScanBody(rawBody);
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

  const payload = parsed.data;
  const result = await recordCredentialPresence({
    tenantId: guard.tenantId,
    eventId: payload.eventId,
    code: payload.code,
    context:
      payload.contextKind === 'ACTIVITY'
        ? { kind: 'ACTIVITY', activityId: payload.activityId }
        : { kind: 'EVENT', activityId: null },
    actorId: guard.user.id,
    mode: payload.mode,
    readAt: payload.readAt ?? undefined,
    idempotencyKey: payload.idempotencyKey ?? undefined,
    source: payload.mode === 'OUT' ? 'QR_CODE_CHECKOUT' : 'QR_CODE_CHECKIN',
  });

  if (!result.ok) {
    return mobileJsonError(mapCheckinServiceErrorToMobileCode(result.code), result.message);
  }

  return mobileJsonOk({
    action: result.action,
    attendanceId: result.attendanceId,
    minutes: result.minutes,
    warnings: result.warnings,
    rewarded: result.rewarded,
    target: result.target,
  });
}
