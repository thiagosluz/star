import {
  isRetryableSyncErrorCode,
  parseMobileSyncBatchBody,
} from '@/domain/mobile/mobile-checkin-rules';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import {
  guardMobileTenantRoute,
  mobileJsonError,
  mobileJsonOk,
} from '@/lib/auth/guard-mobile-api';
import { recordCredentialPresence } from '@/lib/events/credential-service';

export const dynamic = 'force-dynamic';

interface MobileSyncItemResult {
  id: string;
  ok: boolean;
  action?: 'CHECKED_IN' | 'CHECKED_OUT' | 'ALREADY_INSIDE' | 'NOT_INSIDE';
  attendanceId?: string | null;
  minutes?: number | null;
  warnings?: readonly string[];
  code?: string;
  retryable?: boolean;
  message: string;
}

/**
 * POST /api/mobile/v1/t/[tenantSlug]/credenciamento/sync
 * Sincroniza um lote de leituras coletadas offline em ordem cronológica e com idempotência.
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

  const parsed = parseMobileSyncBatchBody(rawBody);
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

  const { eventId, scans } = parsed.data;
  const results: MobileSyncItemResult[] = [];

  for (const scan of scans) {
    try {
      const outcome = await recordCredentialPresence({
        tenantId: guard.tenantId,
        eventId,
        code: scan.code,
        context:
          scan.contextKind === 'ACTIVITY'
            ? { kind: 'ACTIVITY', activityId: scan.activityId }
            : { kind: 'EVENT', activityId: null },
        actorId: guard.user.id,
        mode: scan.mode,
        readAt: scan.readAt,
        idempotencyKey: scan.idempotencyKey,
        source: scan.mode === 'OUT' ? 'QR_CODE_CHECKOUT' : 'QR_CODE_CHECKIN',
      });

      if (!outcome.ok) {
        results.push({
          id: scan.id,
          ok: false,
          code: outcome.code,
          retryable: isRetryableSyncErrorCode(outcome.code),
          message: outcome.message,
        });
      } else {
        results.push({
          id: scan.id,
          ok: true,
          action: outcome.action,
          attendanceId: outcome.attendanceId,
          minutes: outcome.minutes,
          warnings: outcome.warnings,
          message: `Sincronizado: ${outcome.action} para ${outcome.target.userName}.`,
        });
      }
    } catch (error) {
      results.push({
        id: scan.id,
        ok: false,
        code: 'INTERNAL',
        retryable: true,
        message: error instanceof Error ? error.message : 'Falha ao sincronizar leitura.',
      });
    }
  }

  const succeeded = results.filter((item) => item.ok).length;
  return mobileJsonOk({
    eventId,
    total: results.length,
    succeeded,
    failed: results.length - succeeded,
    results,
  });
}
