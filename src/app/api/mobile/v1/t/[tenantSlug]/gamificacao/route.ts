import { PERMISSIONS } from '@/domain/rbac/permissions';
import {
  guardMobileTenantRoute,
  mobileJsonError,
  mobileJsonOk,
} from '@/lib/auth/guard-mobile-api';
import { listMissions } from '@/lib/gamification/task-service';
import { getXpProfile } from '@/lib/gamification/xp-service';

export const dynamic = 'force-dynamic';

/**
 * GET /api/mobile/v1/t/[tenantSlug]/gamificacao
 * Retorna o perfil de XP, ranking e missões da janela corrente para o participante.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ tenantSlug: string }> },
) {
  const { tenantSlug } = await context.params;
  const guard = await guardMobileTenantRoute({
    request,
    tenantSlug,
    permission: PERMISSIONS.XP_READ_OWN,
  });
  if (!guard.ok) return guard.response;

  const [xpRes, missionsRes] = await Promise.all([
    getXpProfile(guard.tenantId, guard.user.id),
    listMissions(guard.tenantId, guard.user.id),
  ]);

  if (!xpRes.ok) {
    return mobileJsonError('INTERNAL_ERROR', xpRes.message);
  }
  if (!missionsRes.ok) {
    return mobileJsonError('INTERNAL_ERROR', missionsRes.message);
  }

  return mobileJsonOk({
    profile: xpRes.profile,
    missions: missionsRes.missions,
  });
}
