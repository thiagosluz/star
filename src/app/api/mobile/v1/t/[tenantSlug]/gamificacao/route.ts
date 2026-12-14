import { PERMISSIONS } from '@/domain/rbac/permissions';
import {
  guardMobileTenantRoute,
  mobileJsonError,
  mobileJsonOk,
} from '@/lib/auth/guard-mobile-api';
import { getAlbum } from '@/lib/gamification/card-service';
import { listMissions } from '@/lib/gamification/task-service';
import { getXpProfile } from '@/lib/gamification/xp-service';

export const dynamic = 'force-dynamic';

/**
 * GET /api/mobile/v1/t/[tenantSlug]/gamificacao
 * Retorna o perfil de XP, ranking, missões e álbum de cartas para o participante.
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

  const [xpRes, missionsRes, albumRes] = await Promise.all([
    getXpProfile(guard.tenantId, guard.user.id),
    listMissions(guard.tenantId, guard.user.id),
    getAlbum(guard.tenantId, guard.user.id),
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
    album: albumRes.ok
      ? {
          summary: albumRes.summary,
          hiddenSecrets: albumRes.hiddenSecrets,
          cards: albumRes.cards.map((card) => ({
            id: card.templateId,
            slug: card.slug,
            name: card.name,
            description: card.description,
            rarity: card.rarity,
            palette: card.palette,
            owned: card.owned,
            quantity: card.quantity,
            level: card.level,
            eventTitle: card.earnedFrom ?? card.howToEarn,
            grantedAt: card.grantedAt,
          })),
        }
      : null,
  });
}
