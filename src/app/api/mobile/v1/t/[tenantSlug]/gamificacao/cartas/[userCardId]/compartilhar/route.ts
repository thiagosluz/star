import {
  mapCardShareErrorToMobileCode,
  parseMobileRequiredUuidParam,
} from '@/domain/mobile/mobile-participant-rules';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import {
  guardMobileTenantRoute,
  mobileJsonError,
  mobileJsonOk,
} from '@/lib/auth/guard-mobile-api';
import { ensureCardShareLink } from '@/lib/gamification/card-share-service';

export const dynamic = 'force-dynamic';

/**
 * POST /api/mobile/v1/t/[tenantSlug]/gamificacao/cartas/[userCardId]/compartilhar
 * Gera (ou reutiliza) o link público de compartilhamento da carta conquistada.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ tenantSlug: string; userCardId: string }> },
) {
  const { tenantSlug, userCardId } = await context.params;
  const guard = await guardMobileTenantRoute({
    request,
    tenantSlug,
    permission: PERMISSIONS.XP_READ_OWN,
  });
  if (!guard.ok) return guard.response;

  const parsedCardId = parseMobileRequiredUuidParam(userCardId, 'Identificador da carta');
  if (!parsedCardId.ok) {
    return mobileJsonError('INVALID_INPUT', parsedCardId.message);
  }

  const result = await ensureCardShareLink({
    tenantId: guard.tenantId,
    userId: guard.user.id,
    tenantSlug: guard.tenantSlug,
    tenantName: guard.tenantName,
    userCardId: parsedCardId.id,
  });

  if (!result.ok) {
    return mobileJsonError(mapCardShareErrorToMobileCode(result.code), result.message);
  }

  return mobileJsonOk({
    userCardId: parsedCardId.id,
    url: result.state.url,
    status: result.state.status,
  });
}
