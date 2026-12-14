import {
  mapCardErrorToMobileCode,
  parseMobileRequiredUuidParam,
} from '@/domain/mobile/mobile-participant-rules';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import {
  guardMobileTenantRoute,
  mobileJsonError,
  mobileJsonOk,
} from '@/lib/auth/guard-mobile-api';
import { setCardPinned } from '@/lib/gamification/card-service';

export const dynamic = 'force-dynamic';

/**
 * POST /api/mobile/v1/t/[tenantSlug]/gamificacao/cartas/[userCardId]/destacar
 * Fixa ou remove destaque de uma carta conquistada (máximo 3 no álbum).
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

  let body: { pinned?: unknown } = {};
  try {
    body = (await request.json()) as { pinned?: unknown };
  } catch {
    return mobileJsonError('INVALID_INPUT', 'Corpo JSON inválido.');
  }

  if (typeof body.pinned !== 'boolean') {
    return mobileJsonError('INVALID_INPUT', 'Informe pinned (booleano).');
  }

  const result = await setCardPinned({
    tenantId: guard.tenantId,
    userId: guard.user.id,
    userCardId: parsedCardId.id,
    isPinned: body.pinned,
  });

  if (!result.ok) {
    return mobileJsonError(mapCardErrorToMobileCode(result.code), result.message);
  }

  return mobileJsonOk({
    userCardId: parsedCardId.id,
    pinned: body.pinned,
    pinnedCount: result.pinnedCount,
  });
}
