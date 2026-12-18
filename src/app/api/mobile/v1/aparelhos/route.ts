/**
 * API MOBILE v1 — o aparelho que recebe notificações.
 *
 * Fica fora de `/t/[tenantSlug]`, como `/me`: o celular é da pessoa, e os avisos de todas
 * as instituições dela chegam nele.
 */
import { z } from 'zod';

import { PUSH_PLATFORMS } from '@/domain/communication/push-rules';
import { authenticateMobileRequest, mobileJsonError, mobileJsonOk } from '@/lib/auth/guard-mobile-api';
import { errorMessage } from '@/lib/db/prisma-errors';
import { logger } from '@/lib/observability/logger';
import { registerDevice, removeDevice } from '@/lib/platform/push/device-service';

export const dynamic = 'force-dynamic';

/** O ID de instalação do Firebase (FID): hoje, 22 caracteres de base64url. */
const instalacaoSchema = z
  .string()
  .trim()
  .regex(/^[\w-]{16,255}$/);
const registerSchema = z.object({ instalacao: instalacaoSchema, plataforma: z.enum(PUSH_PLATFORMS) });
const removeSchema = z.object({ instalacao: instalacaoSchema });

/**
 * POST /api/mobile/v1/aparelhos
 * Registra este aparelho para receber notificações. `registrado: false` = o servidor
 * está com as notificações desligadas.
 */
export async function POST(request: Request) {
  const guard = await authenticateMobileRequest(request);
  if (!guard.ok) return guard.response;

  const parsed = registerSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return mobileJsonError('INVALID_INPUT', 'Aparelho inválido.');

  try {
    const registrado = await registerDevice({
      userId: guard.user.id,
      sessionId: guard.sessionId,
      installationId: parsed.data.instalacao,
      platform: parsed.data.plataforma,
    });

    return mobileJsonOk({ registrado });
  } catch (error) {
    logger.error(`[push] falha ao registrar aparelho: ${errorMessage(error)}`);

    return mobileJsonError('INTERNAL_ERROR', 'Não foi possível ativar as notificações.');
  }
}

/**
 * DELETE /api/mobile/v1/aparelhos
 * Para de mandar notificações a este aparelho (saída da conta ou preferência desligada).
 */
export async function DELETE(request: Request) {
  const guard = await authenticateMobileRequest(request);
  if (!guard.ok) return guard.response;

  const parsed = removeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return mobileJsonError('INVALID_INPUT', 'Aparelho inválido.');

  try {
    return mobileJsonOk({
      removido: await removeDevice({ userId: guard.user.id, installationId: parsed.data.instalacao }),
    });
  } catch (error) {
    logger.error(`[push] falha ao remover aparelho: ${errorMessage(error)}`);

    return mobileJsonError('INTERNAL_ERROR', 'Não foi possível desativar as notificações.');
  }
}
