import { parseMobileRequiredEventIdParam } from '@/domain/mobile/mobile-participant-rules';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import {
  guardMobileTenantRoute,
  mobileJsonError,
  mobileJsonOk,
} from '@/lib/auth/guard-mobile-api';
import { getMyAgenda } from '@/lib/events/agenda-service';

export const dynamic = 'force-dynamic';

/**
 * GET /api/mobile/v1/t/[tenantSlug]/minha-agenda?evento=<eventId>
 * Retorna a grade pessoal (inscrições + favoritos + choques) sem expor URLs brutas de sala online.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ tenantSlug: string }> },
) {
  const { tenantSlug } = await context.params;
  const guard = await guardMobileTenantRoute({
    request,
    tenantSlug,
    permission: PERMISSIONS.REGISTRATION_READ_OWN,
  });
  if (!guard.ok) return guard.response;

  const url = new URL(request.url);
  const parsedEventId = parseMobileRequiredEventIdParam(url.searchParams.get('evento'));
  if (!parsedEventId.ok) {
    return mobileJsonError('INVALID_INPUT', parsedEventId.message);
  }

  const agenda = await getMyAgenda({
    tenantId: guard.tenantId,
    userId: guard.user.id,
    eventId: parsedEventId.eventId,
  });

  if (!agenda) {
    return mobileJsonError('NOT_FOUND', 'Evento não encontrado nesta instituição.');
  }

  // Omissão deliberada de URLs brutas (`onlineRooms` / `eventOnlineUrl`), pois a regra de
  // visibilidade da transmissão ao vivo é resolvida apenas por projeção autorizada (ADR-577).
  return mobileJsonOk({
    eventId: agenda.eventId,
    eventSlug: agenda.eventSlug,
    eventTitle: agenda.eventTitle,
    timezone: agenda.timezone,
    entries: agenda.entries,
    clashes: agenda.clashes,
    counts: agenda.counts,
  });
}
