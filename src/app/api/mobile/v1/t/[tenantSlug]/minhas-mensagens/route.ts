import { parseMobileLimitParam } from '@/domain/mobile/mobile-participant-rules';
import {
  guardMobileTenantRoute,
  mobileJsonError,
  mobileJsonOk,
} from '@/lib/auth/guard-mobile-api';
import { listOwnMessages } from '@/lib/participants/message-service';

export const dynamic = 'force-dynamic';

/**
 * GET /api/mobile/v1/t/[tenantSlug]/minhas-mensagens
 * Caixa de entrada pessoal do participante (autorizada por posse do `userId` da sessão).
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ tenantSlug: string }> },
) {
  const { tenantSlug } = await context.params;
  const guard = await guardMobileTenantRoute({ request, tenantSlug });
  if (!guard.ok) return guard.response;

  const url = new URL(request.url);
  const limit = parseMobileLimitParam(url.searchParams.get('limite'), 50, 100);

  const result = await listOwnMessages({
    tenantId: guard.tenantId,
    userId: guard.user.id,
    limit,
  });

  if (!result.ok) {
    return mobileJsonError('INTERNAL_ERROR', result.message);
  }

  return mobileJsonOk({
    entries: result.entries,
    unread: result.unread,
  });
}
