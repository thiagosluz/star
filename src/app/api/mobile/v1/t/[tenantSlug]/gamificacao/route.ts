import { appMotionEffect } from '@/domain/gamification/card-effect';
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
            userCardId: card.userCardId,
            slug: card.slug,
            name: card.name,
            description: card.description,
            lore: card.lore,
            rarity: card.rarity,
            palette: card.palette,
            imageUrl: card.art.imageUrl,
            backUrl: card.art.backUrl,
            owned: card.owned,
            quantity: card.quantity,
            plainQuantity: card.plainQuantity,
            level: card.level,
            collectorNumber: card.collectorNumber,
            collectionTotal: card.collectionTotal,
            // Cartas · Fase 3: cópias ganhas e ainda não vistas (revelação em tela cheia).
            reveal: card.reveal,
            isFoil: card.isFoil,
            isHolo: card.art.holo,
            // Efeito especial escolhido no formulário, para o app desenhar o mesmo da web.
            effect: appMotionEffect(card.art),
            sheen: card.art.sheen,
            isPinned: card.isPinned,
            howToEarn: card.howToEarn,
            earnedFrom: card.earnedFrom,
            eventTitle: card.earnedFrom ?? card.howToEarn,
            grantedAt: card.grantedAt,
          })),
          // Coleções do evento com carta-bônus (F180), as mesmas da web (Cartas · Fase 4).
          collections: albumRes.collections.map((collection) => ({
            eventId: collection.eventId,
            eventTitle: collection.eventTitle,
            owned: collection.progress.owned,
            total: collection.progress.total,
            complete: collection.progress.complete,
            missingLabel: collection.missingLabel,
            bonusNames: collection.bonusNames,
            bonusOwned: collection.bonusOwned,
          })),
        }
      : null,
  });
}
