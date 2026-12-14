import {
  mapCardTradeErrorToMobileCode,
  parseMobileCardTradeMode,
  parseMobileRequiredUuidParam,
} from '@/domain/mobile/mobile-participant-rules';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import {
  guardMobileTenantRoute,
  mobileJsonError,
  mobileJsonOk,
} from '@/lib/auth/guard-mobile-api';
import { tradeDuplicates } from '@/lib/gamification/card-trade-service';

export const dynamic = 'force-dynamic';

/**
 * POST /api/mobile/v1/t/[tenantSlug]/gamificacao/cartas/[userCardId]/trocar
 * Troca 3 cópias repetidas da carta comum por XP ou pela variante holográfica (foil).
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

  let body: { mode?: unknown } = {};
  try {
    body = (await request.json()) as { mode?: unknown };
  } catch {
    return mobileJsonError('INVALID_INPUT', 'Corpo JSON inválido.');
  }

  const parsedMode = parseMobileCardTradeMode(body.mode);
  if (!parsedMode.ok) {
    return mobileJsonError('INVALID_INPUT', parsedMode.message);
  }

  const result = await tradeDuplicates({
    tenantId: guard.tenantId,
    userId: guard.user.id,
    userCardId: parsedCardId.id,
    mode: parsedMode.mode,
  });

  if (!result.ok) {
    return mobileJsonError(mapCardTradeErrorToMobileCode(result.code), result.message);
  }

  return mobileJsonOk({
    userCardId: parsedCardId.id,
    mode: result.mode,
    xp: result.xp,
    levelBefore: result.levelBefore,
    levelAfter: result.levelAfter,
    quantityAfter: result.quantityAfter,
    message: result.message,
  });
}
