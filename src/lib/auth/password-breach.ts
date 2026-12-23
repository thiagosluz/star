import { createHash } from 'node:crypto';

import {
  isPasswordBreachCheckEnabled,
  isSuffixBreached,
  splitPasswordHash,
} from '@/domain/identity/password-breach-rules';
import { errorMessage } from '@/lib/db/prisma-errors';
import { logger } from '@/lib/observability/logger';
import { incCounter } from '@/lib/observability/metrics';

const RANGE_URL = 'https://api.pwnedpasswords.com/range/';
const TIMEOUT_MS = 2_000;

/**
 * `true` só quando o serviço RESPONDEU que a senha vazou.
 *
 * Falha aberta de propósito: serviço fora do ar não pode impedir cadastro nem troca de
 * senha. A métrica conta as falhas, para a proteção não sumir sem ninguém ver.
 */
export async function isPasswordBreached(
  password: string,
  deps: { env?: Record<string, string | undefined>; fetcher?: typeof fetch } = {},
): Promise<boolean> {
  if (!password || !isPasswordBreachCheckEnabled(deps.env ?? process.env)) return false;

  try {
    const { prefix, suffix } = splitPasswordHash(createHash('sha1').update(password, 'utf8').digest('hex'));
    const response = await (deps.fetcher ?? fetch)(`${RANGE_URL}${prefix}`, {
      headers: { 'Add-Padding': 'true', 'User-Agent': 'password-breach-check' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return isSuffixBreached(await response.text(), suffix);
  } catch (error) {
    incCounter('password_breach_check_failures_total');
    logger.warn(`[auth] a consulta de senha vazada falhou; a senha foi aceita: ${errorMessage(error)}`);
    return false;
  }
}
