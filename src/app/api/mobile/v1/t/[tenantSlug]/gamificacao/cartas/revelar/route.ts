import { mapCardErrorToMobileCode } from '@/domain/mobile/mobile-participant-rules';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { guardMobileTenantRoute, mobileJsonError, mobileJsonOk } from '@/lib/auth/guard-mobile-api';
import { markCardsRevealed } from '@/lib/gamification/card-service';

export const dynamic = 'force-dynamic';

/**
 * POST /api/mobile/v1/t/[tenantSlug]/gamificacao/cartas/revelar
 * A pessoa viu a revelação das cartas novas (Cartas · Fase 3).
 * Corpo: `{ templateIds?: string[] }` — sem a lista, revela todas.
 */
export async function POST(request: Request, context: { params: Promise<{ tenantSlug: string }> }) {
  const { tenantSlug } = await context.params;
  const guard = await guardMobileTenantRoute({ request, tenantSlug, permission: PERMISSIONS.XP_READ_OWN });
  if (!guard.ok) return guard.response;

  let body: { templateIds?: unknown } = {};
  try {
    const text = await request.text();
    body = text ? (JSON.parse(text) as { templateIds?: unknown }) : {};
  } catch {
    return mobileJsonError('INVALID_INPUT', 'Corpo JSON inválido.');
  }

  const { templateIds } = body;
  if (
    templateIds !== undefined &&
    (!Array.isArray(templateIds) || templateIds.length > 200 || !templateIds.every((id) => typeof id === 'string'))
  ) {
    return mobileJsonError('INVALID_INPUT', 'templateIds deve ser uma lista de identificadores.');
  }

  const result = await markCardsRevealed({
    tenantId: guard.tenantId,
    userId: guard.user.id,
    templateIds: templateIds as string[] | undefined,
  });
  if (!result.ok) return mobileJsonError(mapCardErrorToMobileCode(result.code), result.message);

  return mobileJsonOk({ revealed: result.revealed });
}
