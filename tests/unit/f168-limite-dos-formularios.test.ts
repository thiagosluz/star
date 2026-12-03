/**
 * FASE 168 · ADR-582 — limite de tentativas nos formulários de identidade.
 *
 * O limitador do Better Auth mora no roteador HTTP; as Server Actions passam ao lado.
 * Aqui se prova a regra das duas chaves e, por CATRACA, que nenhuma chamada sensível
 * nova entra em `src/app` sem o limite na mesma função.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { AUTH_LIMIT_RULES, isAuthLimitEnabled } from '../../src/domain/identity/auth-limit-rules';
import { consumeAuthLimit } from '../../src/lib/auth/auth-limit';

/** Um proxy declarado: é o que torna o IP do cabeçalho confiável (FASE 169). */
const PROD = { NODE_ENV: 'production', TRUSTED_PROXY_HOPS: '1' } as NodeJS.ProcessEnv;

function memoryStorage() {
  const counts = new Map<string, number>();
  return {
    counts,
    async get() {
      return null;
    },
    async set() {},
    async consume(key: string, rule: { window: number; max: number }) {
      const next = (counts.get(key) ?? 0) + 1;
      counts.set(key, next);
      return { allowed: next <= rule.max, retryAfter: next <= rule.max ? null : rule.window };
    },
  };
}

const from = (ip: string) => new Headers({ 'x-forwarded-for': ip });

describe('limite por conta e por IP', () => {
  it('a 11ª tentativa na MESMA conta é recusada mesmo trocando de IP a cada vez', async () => {
    const storage = memoryStorage() as never;
    const attempt = (n: number) =>
      consumeAuthLimit(
        { operation: 'SIGN_IN', account: 'Alvo@exemplo.test ', headers: from(`203.0.113.${n}`) },
        { storage, env: PROD },
      );

    for (let n = 1; n <= 10; n += 1) expect(await attempt(n)).toBe(true);
    expect(await attempt(11)).toBe(false);
  });

  it('varrer muitas contas a partir de um IP esbarra no limite do IP', async () => {
    const storage = memoryStorage() as never;
    const max = AUTH_LIMIT_RULES.SIGN_IN.ip.max;
    const attempt = (n: number) =>
      consumeAuthLimit(
        { operation: 'SIGN_IN', account: `p${n}@exemplo.test`, headers: from('203.0.113.9') },
        { storage, env: PROD },
      );

    for (let n = 1; n <= max; n += 1) expect(await attempt(n)).toBe(true);
    expect(await attempt(max + 1)).toBe(false);
  });

  it('maiúscula e espaço não abrem um balde novo, e o e-mail não vai em claro', async () => {
    const storage = memoryStorage();
    for (const account of ['a@b.test', ' A@B.TEST ']) {
      await consumeAuthLimit(
        { operation: 'SIGN_IN', account, headers: new Headers() },
        { storage: storage as never, env: PROD },
      );
    }
    expect([...storage.counts.values()]).toEqual([2]);
    expect([...storage.counts.keys()].join()).not.toContain('a@b');
  });

  it('operações diferentes não dividem a cota', async () => {
    const storage = memoryStorage();
    for (const operation of ['SIGN_IN', 'TWO_FACTOR'] as const) {
      await consumeAuthLimit(
        { operation, account: 'a@b.test', headers: new Headers() },
        { storage: storage as never, env: PROD },
      );
    }
    expect(storage.counts.size).toBe(2);
  });

  it('só vale em produção e só o "false" explícito desliga', () => {
    expect(isAuthLimitEnabled({ NODE_ENV: 'production' })).toBe(true);
    expect(isAuthLimitEnabled({ NODE_ENV: 'production', RATE_LIMIT_ENABLED: '' })).toBe(true);
    expect(isAuthLimitEnabled({ NODE_ENV: 'production', RATE_LIMIT_ENABLED: 'false' })).toBe(false);
    expect(isAuthLimitEnabled({ NODE_ENV: 'test' })).toBe(false);
  });
});

/**
 * Não conferem segredo nem disparam e-mail: exigem sessão viva e nada a adivinhar.
 * Entrar nesta lista é uma DECISÃO — por isso ela é fechada.
 */
const SEM_SEGREDO = new Set([
  'getSession',
  'listSessions',
  'updateUser',
  'setPassword',
  'revokeSession',
  'revokeOtherSessions',
  'signOut',
]);

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe('catraca: `auth.api.*` sensível em src/app passa pelo limite', () => {
  const calls = files('src/app').flatMap((path) => {
    const source = readFileSync(path, 'utf8');
    return [...source.matchAll(/await auth\.api\.(\w+)\(/g)].map((match) => {
      const before = source.slice(0, match.index);
      const start = Math.max(
        before.lastIndexOf('\nexport async function '),
        before.lastIndexOf('\nasync function '),
        0,
      );
      return { path, method: match[1]!, body: before.slice(start) };
    });
  });

  it('a varredura enxerga as chamadas (a catraca não pode passar por estar vazia)', () => {
    expect(calls.length).toBeGreaterThanOrEqual(15);
  });

  it('cada chamada sensível tem o limite ANTES, na mesma função', () => {
    const loose = calls
      .filter((call) => !SEM_SEGREDO.has(call.method))
      .filter((call) => !/await (consumeAuthLimit|limitSecretCheck)\(/.test(call.body))
      .map((call) => `${call.path}: ${call.method}`);

    expect(loose).toEqual([]);
  });
});
