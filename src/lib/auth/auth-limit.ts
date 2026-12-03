/**
 * Aplicação do limite de tentativas nos formulários de identidade (FASE 168 · ADR-582).
 *
 * Chame ANTES de qualquer `auth.api.*` que confira segredo ou envie e-mail. As regras
 * e o porquê das duas chaves estão em `src/domain/identity/auth-limit-rules.ts`.
 */
import { createHash } from 'node:crypto';

import {
  AUTH_LIMIT_RULES,
  isAuthLimitEnabled,
  type AuthLimitOperation,
} from '@/domain/identity/auth-limit-rules';
import { createRedisRateLimitStorage, type RateLimitStorage } from '@/lib/auth/rate-limit-storage';
import { extractClientIp } from '@/lib/http/request-meta';

const defaultStorage = createRedisRateLimitStorage({ prefix: 'ef:rl:form:' });

/** E-mail e token não vão em claro para o Redis. */
function fingerprint(value: string): string {
  return createHash('sha256').update(value.trim().toLowerCase()).digest('hex').slice(0, 32);
}

export interface AuthLimitInput {
  operation: AuthLimitOperation;
  /** E-mail, id da conta ou segredo do desafio. `null` quando só o IP identifica. */
  account: string | null;
  headers: Pick<Headers, 'get'>;
}

/**
 * `true` = pode seguir. Conta as duas chaves mesmo quando a primeira já estourou, para
 * que insistir em uma conta bloqueada também consuma a cota do IP.
 */
export async function consumeAuthLimit(
  input: AuthLimitInput,
  deps: { storage?: RateLimitStorage; env?: NodeJS.ProcessEnv } = {},
): Promise<boolean> {
  if (!isAuthLimitEnabled(deps.env ?? process.env)) return true;

  const storage = deps.storage ?? defaultStorage;
  const rules = AUTH_LIMIT_RULES[input.operation];
  const ip = extractClientIp(input.headers, deps.env ?? process.env);

  const decisions = await Promise.all([
    input.account
      ? storage.consume(`${input.operation}:conta:${fingerprint(input.account)}`, rules.account)
      : null,
    ip ? storage.consume(`${input.operation}:ip:${fingerprint(ip)}`, rules.ip) : null,
  ]);

  return decisions.every((decision) => decision === null || decision.allowed);
}
