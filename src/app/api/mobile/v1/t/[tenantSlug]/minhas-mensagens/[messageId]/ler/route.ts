import { isUuid } from '@/domain/validation/id-rules';
import {
  guardMobileTenantRoute,
  mobileJsonError,
  mobileJsonOk,
} from '@/lib/auth/guard-mobile-api';
import { markMessageRead } from '@/lib/participants/message-service';

export const dynamic = 'force-dynamic';

/**
 * POST /api/mobile/v1/t/[tenantSlug]/minhas-mensagens/[messageId]/ler
 * Marca um recado da própria caixa de entrada como lido.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ tenantSlug: string; messageId: string }> },
) {
  const { tenantSlug, messageId } = await context.params;
  const guard = await guardMobileTenantRoute({ request, tenantSlug });
  if (!guard.ok) return guard.response;

  if (!isUuid(messageId)) {
    return mobileJsonError('INVALID_INPUT', 'Identificador de mensagem inválido.');
  }

  const result = await markMessageRead({
    tenantId: guard.tenantId,
    userId: guard.user.id,
    messageId,
  });

  if (!result.ok) {
    return mobileJsonError('INTERNAL_ERROR', result.message);
  }

  return mobileJsonOk({
    messageId,
    marked: result.marked,
  });
}
