import { parseMobileEventIdParam } from '@/domain/mobile/mobile-participant-rules';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import {
  guardMobileTenantRoute,
  mobileJsonError,
  mobileJsonOk,
} from '@/lib/auth/guard-mobile-api';
import { listMyRegistrations } from '@/lib/events/registration-read-service';

export const dynamic = 'force-dynamic';

/**
 * GET /api/mobile/v1/t/[tenantSlug]/minhas-inscricoes
 * Lista as inscrições do usuário autenticado (com filtro opcional `?evento=<uuid>`).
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
  const parsedEventId = parseMobileEventIdParam(url.searchParams.get('evento'));
  if (!parsedEventId.ok) {
    return mobileJsonError('INVALID_INPUT', parsedEventId.message);
  }

  const allRegistrations = await listMyRegistrations(guard.tenantId, guard.user.id);
  const registrations = parsedEventId.eventId
    ? allRegistrations.filter((item) => item.eventId === parsedEventId.eventId)
    : allRegistrations;

  return mobileJsonOk({
    registrations,
    total: registrations.length,
  });
}
