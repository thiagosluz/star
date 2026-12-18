import { getTenantContext } from '@/lib/events/event-repository';
import { readSharedCard } from '@/lib/gamification/card-share-service';
import { resolveSafeCardOgImage } from '@/lib/gamification/card-og-image';
import { renderCardStoryImage } from '@/lib/gamification/card-image';

export const dynamic = 'force-dynamic';

/**
 * GET /t/[tenantSlug]/carta/[token]/story — a carta compartilhada como imagem de
 * story (1080×1920) para Instagram, WhatsApp e afins (Cartas · Fase 4).
 *
 * Mesma porta do link: só abre o que o DONO compartilhou (token válido, não
 * revogado, não vencido), com o nome pela régua pública (F44/F60). Não conta
 * visualização: quem baixa a imagem é o próprio dono, não um visitante.
 */
export async function GET(_request: Request, context: { params: Promise<{ tenantSlug: string; token: string }> }) {
  const { tenantSlug, token } = await context.params;
  const tenant = await getTenantContext(tenantSlug);
  const shared = tenant
    ? await readSharedCard({
        tenantId: tenant.tenantId,
        token,
        timezone: tenant.timezone,
      })
    : null;
  if (!tenant || !shared || !shared.ok) {
    return new Response('Carta não encontrada.', { status: 404 });
  }

  const { card } = shared;
  return renderCardStoryImage({
    card: {
      cardName: card.cardName,
      rarity: card.rarity,
      palette: card.palette,
      isFoil: card.isFoil,
      level: card.level,
      artDataUri: await resolveSafeCardOgImage(card.imageUrl),
    },
    displayName: card.displayName,
    tenantName: tenant.name,
    eventTitle: card.eventTitle,
  });
}
