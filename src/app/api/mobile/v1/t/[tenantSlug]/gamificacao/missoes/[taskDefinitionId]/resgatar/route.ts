import {
  mapTaskErrorToMobileCode,
  parseMobileRequiredUuidParam,
} from '@/domain/mobile/mobile-participant-rules';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import {
  guardMobileTenantRoute,
  mobileJsonError,
  mobileJsonOk,
} from '@/lib/auth/guard-mobile-api';
import { claimMission } from '@/lib/gamification/task-service';

export const dynamic = 'force-dynamic';

/**
 * POST /api/mobile/v1/t/[tenantSlug]/gamificacao/missoes/[taskDefinitionId]/resgatar
 * Resgata uma missão concluída pelo participante, creditando XP e eventual carta-prêmio.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ tenantSlug: string; taskDefinitionId: string }> },
) {
  const { tenantSlug, taskDefinitionId } = await context.params;
  const guard = await guardMobileTenantRoute({
    request,
    tenantSlug,
    permission: PERMISSIONS.XP_READ_OWN,
  });
  if (!guard.ok) return guard.response;

  const parsedId = parseMobileRequiredUuidParam(taskDefinitionId, 'Identificador da missão');
  if (!parsedId.ok) {
    return mobileJsonError('INVALID_INPUT', parsedId.message);
  }

  const outcome = await claimMission({
    tenantId: guard.tenantId,
    userId: guard.user.id,
    taskDefinitionId: parsedId.id,
  });

  if (!outcome.ok) {
    return mobileJsonError(mapTaskErrorToMobileCode(outcome.code), outcome.message);
  }

  return mobileJsonOk({
    taskDefinitionId: outcome.taskDefinitionId,
    taskName: outcome.taskName,
    xpAwarded: outcome.xpAwarded,
    alreadyClaimed: outcome.alreadyClaimed,
    cards: outcome.cards,
  });
}
