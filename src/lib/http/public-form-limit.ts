/**
 * Aplicação do limite dos formulários sem sessão (FASE 169 · ADR-590). As regras e o
 * porquê das duas chaves estão em `src/domain/platform/public-form-limit-rules.ts`.
 */
import { createHash } from 'node:crypto';

import { isAuthLimitEnabled } from '@/domain/identity/auth-limit-rules';
import {
  PUBLIC_FORM_LIMIT_RULES,
  type PublicFormOperation,
} from '@/domain/platform/public-form-limit-rules';
import { createRedisRateLimitStorage, type RateLimitStorage } from '@/lib/auth/rate-limit-storage';
import { extractClientIp } from '@/lib/http/request-meta';

const defaultStorage = createRedisRateLimitStorage({ prefix: 'ef:rl:publico:' });

function fingerprint(value: string): string {
  return createHash('sha256').update(value).digest('hex').slice(0, 32);
}

/** `true` = pode seguir. */
export async function consumePublicFormLimit(
  input: {
    operation: PublicFormOperation;
    /** O evento, a instituição ou o token: o que este envio atinge. */
    target: string;
    headers: Pick<Headers, 'get'>;
  },
  deps: { storage?: RateLimitStorage; env?: NodeJS.ProcessEnv } = {},
): Promise<boolean> {
  const env = deps.env ?? process.env;
  if (!isAuthLimitEnabled(env)) return true;

  const storage = deps.storage ?? defaultStorage;
  const rules = PUBLIC_FORM_LIMIT_RULES[input.operation];
  const ip = extractClientIp(input.headers, env);

  /**
   * O IP vem ANTES, e quem estourou a própria cota não gasta a de todos: contar as duas
   * juntas deixaria uma só pessoa fechar o formulário do evento para os outros.
   */
  if (ip) {
    const decision = await storage.consume(`${input.operation}:ip:${fingerprint(ip)}`, rules.ip);
    if (!decision.allowed) return false;
  }

  if (!rules.target) return true;

  const decision = await storage.consume(
    `${input.operation}:alvo:${fingerprint(input.target)}`,
    rules.target,
  );
  return decision.allowed;
}
