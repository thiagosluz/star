/**
 * FASE 168 · ADR-585 — produção não sobe com segredo publicado no repositório.
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  decideBoot,
  findBootSecurityProblems,
  isLocalDeployment,
  KNOWN_DEV_SECRETS,
  type BootEnv,
} from '../../src/domain/platform/boot-security-rules';

const STRONG: BootEnv = {
  NODE_ENV: 'production',
  APP_URL: 'https://koveno.example',
  BETTER_AUTH_SECRET: 'q'.repeat(40),
  CERTIFICATE_HMAC_SECRET: 'w'.repeat(32),
  S3_SECRET_KEY: 'e'.repeat(20),
  APP_DB_PASSWORD: 'r'.repeat(20),
  PLATFORM_DATABASE_URL: `postgresql://plat:${'t'.repeat(20)}@db:5432/k`,
  REDIS_URL: `redis://:${'y'.repeat(20)}@redis:6379`,
};

describe('decisão de subida', () => {
  it('produção com segredos próprios sobe', () => {
    expect(decideBoot(STRONG, 'web')).toEqual({ action: 'ALLOW' });
    expect(decideBoot(STRONG, 'worker')).toEqual({ action: 'ALLOW' });
  });

  it.each([
    ['BETTER_AUTH_SECRET', undefined],
    ['BETTER_AUTH_SECRET', 'curto'],
    ['BETTER_AUTH_SECRET', 'dev-only-secret-change-me-in-production-min-32-chars'],
    ['CERTIFICATE_HMAC_SECRET', 'dev-hmac-secret-change-me'],
    ['CERTIFICATE_HMAC_SECRET', '   '],
    ['S3_SECRET_KEY', 'eventflow_minio_secret'],
    ['S3_SECRET_KEY', 'minioadmin'],
    ['APP_DB_PASSWORD', 'eventflow_app_password'],
    ['PLATFORM_DATABASE_URL', undefined],
    ['PLATFORM_DATABASE_URL', 'postgresql://a:eventflow_platform_password@db:5432/k'],
    ['PLATFORM_DATABASE_URL', 'não é url'],
    ['REDIS_URL', undefined],
    ['REDIS_URL', 'redis://redis:6379'],
    // FASE 169: credencial de superusuário não entra em processo que atende gente.
    ['MIGRATE_DATABASE_URL', `postgresql://adm:${'z'.repeat(20)}@db:5432/k`],
    ['DATABASE_URL', `postgresql://adm:${'z'.repeat(20)}@db:5432/k`],
    ['POSTGRES_PASSWORD', 'z'.repeat(20)],
    ['APP_DATABASE_URL', 'postgresql://a:eventflow_app_password@db:5432/k'],
    ['RATE_LIMIT_ENABLED', 'false'],
  ])('recusa %s = %s', (name, value) => {
    expect(decideBoot({ ...STRONG, [name]: value }, 'web').action).toBe('REFUSE');
  });

  it('lista TODOS os problemas e nunca escreve o valor do segredo', () => {
    const problems = findBootSecurityProblems({ NODE_ENV: 'production', RATE_LIMIT_ENABLED: 'false' }, 'web');
    expect(problems).toHaveLength(7);
    const leaked = findBootSecurityProblems(
      { ...STRONG, S3_SECRET_KEY: 'eventflow_minio_secret' },
      'web',
    ).join();
    expect(leaked).not.toContain('eventflow_minio_secret');
  });

  it('o worker não exige o segredo de sessão nem o limite de login', () => {
    const env = { ...STRONG, BETTER_AUTH_SECRET: undefined, RATE_LIMIT_ENABLED: 'false' };
    expect(decideBoot(env, 'worker').action).toBe('ALLOW');
  });

  it('desenvolvimento, teste e build não são barrados', () => {
    expect(decideBoot({ NODE_ENV: 'development' }, 'web').action).toBe('ALLOW');
    expect(decideBoot({ NODE_ENV: 'production', NEXT_PHASE: 'phase-production-build' }, 'web').action).toBe('ALLOW');
  });
});

describe('a exceção local', () => {
  const dev: BootEnv = { NODE_ENV: 'production', ALLOW_INSECURE_LOCAL: 'true' };

  it.each(['http://localhost:3000', 'http://127.0.0.1:3000', 'http://ufba.lvh.me:3000'])('vale em %s', (url) => {
    expect(decideBoot({ ...dev, APP_URL: url }, 'web').action).toBe('ALLOW_INSECURE_LOCAL');
  });

  it.each([
    undefined,
    '',
    'https://koveno.com.br',
    'https://localhost.koveno.com.br',
    'https://lvh.me.atacante.com',
    'https://xlvh.me',
  ])('NÃO vale em %s', (url) => {
    expect(decideBoot({ ...dev, APP_URL: url }, 'web').action).toBe('REFUSE');
  });

  it('um único endereço público de verdade derruba a exceção', () => {
    expect(isLocalDeployment({ APP_URL: 'http://localhost:3000', BETTER_AUTH_URL: 'https://koveno.com.br' })).toBe(false);
    expect(isLocalDeployment({ APP_URL: 'http://localhost:3000', ROOT_DOMAIN: 'koveno.com.br' })).toBe(false);
  });

  it('sem a declaração, nem localhost sobe', () => {
    expect(decideBoot({ NODE_ENV: 'production', APP_URL: 'http://localhost:3000' }, 'web').action).toBe('REFUSE');
  });
});

describe('os valores publicados e a lista não divergem', () => {
  const example = readFileSync('.env.example', 'utf8');

  it('todo segredo do .env.example está na lista de conhecidos', () => {
    for (const name of ['BETTER_AUTH_SECRET', 'CERTIFICATE_HMAC_SECRET', 'POSTGRES_PASSWORD', 'APP_DB_PASSWORD', 'PLATFORM_DB_PASSWORD', 'MINIO_ROOT_PASSWORD']) {
      const value = new RegExp(`^${name}=(.+)$`, 'm').exec(example)?.[1]?.trim();
      expect(value, name).toBeTruthy();
      expect(KNOWN_DEV_SECRETS.has(value!), name).toBe(true);
    }
  });

  it('web e worker conferem na subida', () => {
    expect(readFileSync('src/instrumentation.ts', 'utf8')).toContain("enforceBootSecurity('web')");
    expect(readFileSync('src/workers/index.ts', 'utf8')).toMatch(
      /enforceBootSecurity\('worker'\);[\s\S]*new Redis\(/,
    );
  });
});
