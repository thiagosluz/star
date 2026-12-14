import {
  mapFavoriteErrorToMobileCode,
  parseMobileRequiredUuidParam,
} from '@/domain/mobile/mobile-participant-rules';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import {
  guardMobileTenantRoute,
  mobileJsonError,
  mobileJsonOk,
} from '@/lib/auth/guard-mobile-api';
import { favoriteActivity, unfavoriteActivity } from '@/lib/events/agenda-service';

export const dynamic = 'force-dynamic';

/**
 * POST /api/mobile/v1/t/[tenantSlug]/minha-agenda/favoritos/[activityId]
 * Marca uma atividade como favorita na agenda pessoal do participante (idempotente).
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ tenantSlug: string; activityId: string }> },
) {
  const { tenantSlug, activityId } = await context.params;
  const guard = await guardMobileTenantRoute({
    request,
    tenantSlug,
    permission: PERMISSIONS.REGISTRATION_READ_OWN,
  });
  if (!guard.ok) return guard.response;

  const parsedId = parseMobileRequiredUuidParam(activityId, 'Identificador da atividade');
  if (!parsedId.ok) {
    return mobileJsonError('INVALID_INPUT', parsedId.message);
  }

  const outcome = await favoriteActivity({
    tenantId: guard.tenantId,
    userId: guard.user.id,
    activityId: parsedId.id,
  });

  if (!outcome.ok) {
    return mobileJsonError(mapFavoriteErrorToMobileCode(outcome.code), outcome.message);
  }

  return mobileJsonOk({
    activityId: parsedId.id,
    favorited: true,
    created: outcome.created,
  });
}

/**
 * DELETE /api/mobile/v1/t/[tenantSlug]/minha-agenda/favoritos/[activityId]
 * Remove uma atividade dos favoritos do participante (idempotente).
 */
export async function DELETE(
  request: Request,
  context: { params: Promise<{ tenantSlug: string; activityId: string }> },
) {
  const { tenantSlug, activityId } = await context.params;
  const guard = await guardMobileTenantRoute({
    request,
    tenantSlug,
    permission: PERMISSIONS.REGISTRATION_READ_OWN,
  });
  if (!guard.ok) return guard.response;

  const parsedId = parseMobileRequiredUuidParam(activityId, 'Identificador da atividade');
  if (!parsedId.ok) {
    return mobileJsonError('INVALID_INPUT', parsedId.message);
  }

  const outcome = await unfavoriteActivity({
    tenantId: guard.tenantId,
    userId: guard.user.id,
    activityId: parsedId.id,
  });

  if (!outcome.ok) {
    return mobileJsonError(mapFavoriteErrorToMobileCode(outcome.code), outcome.message);
  }

  return mobileJsonOk({
    activityId: parsedId.id,
    favorited: false,
    removed: outcome.removed,
  });
}
