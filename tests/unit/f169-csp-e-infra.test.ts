/**
 * FASE 169 · ADR-592 a 594 — o que o navegador executa, o que a máquina expõe e o que a
 * conexão de plataforma alcança.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { buildContentSecurityPolicy, originOf, reportTargetOf } from '../../src/domain/platform/csp-rules';
import { PLATFORM_ROLE_GRANTS } from '../../src/lib/db/schema-contract';

vi.mock('../../src/lib/tenancy/tenant-resolver', () => ({ lookupTenant: async () => ({ kind: 'not-found' }) }));

const { config, proxy } = await import('../../src/proxy');
const { NextRequest } = await import('next/server');

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8').replaceAll('\r\n', '\n');

const BASE = {
  nonce: 'abc',
  isDevelopment: false,
  storageOrigin: 'https://arquivos.example',
  rootDomain: 'koveno.example',
  reportUri: null,
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('política de conteúdo', () => {
  it('script só por nonce: sem inline, sem eval em produção', () => {
    const script = /script-src ([^;]+)/.exec(buildContentSecurityPolicy(BASE))![1];
    expect(script).toBe("'self' 'nonce-abc' 'strict-dynamic'");
  });

  it('o storage recebe envio e o formulário alcança o subdomínio', () => {
    const csp = buildContentSecurityPolicy(BASE);
    expect(csp).toMatch(/connect-src 'self' https:\/\/arquivos\.example/);
    expect(csp).toContain('https://*.koveno.example');
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
  });

  it('valor torto do ambiente não injeta diretiva', () => {
    expect(originOf("https://a.example/x; script-src *")).toBe('https://a.example');
    expect(originOf('javascript:alert(1)')).toBeNull();
    expect(reportTargetOf('https://a.example/x; script-src *')).toBeNull();
    expect(buildContentSecurityPolicy({ ...BASE, rootDomain: 'a; script-src *' })).not.toContain('script-src *');
  });

  const visit = (headers: Record<string, string> = {}) =>
    proxy(new NextRequest('http://localhost:3000/login', { headers: { host: 'localhost:3000', ...headers } }));
  const nonceOf = (value: string | null) => /'nonce-([^']+)'/.exec(value ?? '')?.[1];

  it('cada resposta tem um nonce novo, e o do cliente é descartado', async () => {
    const one = await visit({ 'content-security-policy': "script-src 'nonce-escolhido'" });
    const two = await visit();
    const first = nonceOf(one.headers.get('content-security-policy'));

    expect(first).toBeTruthy();
    expect(first).not.toBe('escolhido');
    expect(nonceOf(two.headers.get('content-security-policy'))).not.toBe(first);
    expect(nonceOf(one.headers.get('x-middleware-request-content-security-policy'))).toBe(first);
  });

  it('em modo relatório o cabeçalho é o que não bloqueia', async () => {
    vi.stubEnv('CSP_REPORT_ONLY', 'true');
    const response = await visit();
    expect(response.headers.get('content-security-policy')).toBeNull();
    expect(response.headers.get('content-security-policy-report-only')).toContain('nonce-');
  });

  it('HSTS só quando o endereço é HTTPS', async () => {
    vi.stubEnv('APP_URL', 'http://localhost:3000');
    expect((await visit()).headers.get('strict-transport-security')).toBeNull();
    vi.stubEnv('APP_URL', 'https://koveno.example');
    expect((await visit()).headers.get('strict-transport-security')).toBe('max-age=31536000');
  });

  it('página com ponto no endereço não escapa da política; arquivo estático sim', () => {
    const matcher = new RegExp(`^${config.matcher[0]}$`);
    for (const path of ['/validar/ABC.123', '/t/ufba.demo', '/apiario', '/u/nome.sobrenome']) {
      expect(matcher.test(path), path).toBe(true);
    }
    for (const path of ['/favicon.ico', '/sw.js', '/api/health', '/_next/static/x.js']) {
      expect(matcher.test(path), path).toBe(false);
    }
  });

  it('nenhuma página pede cache compartilhado, e o framework não se anuncia', () => {
    const next = read('next.config.ts');
    expect(next).not.toContain('s-maxage');
    expect(next).toContain('poweredByHeader: false');
  });
});

describe('infraestrutura', () => {
  const compose = read('docker-compose.yml');
  const production = read('docker-compose.prod.yml');

  it('só o web publica porta fora da máquina', () => {
    const published = [...compose.matchAll(/^ {6}- "([^"]+:\d+)"$/gm)].map((match) => match[1]!);
    const open = published.filter((entry) => !entry.startsWith('127.0.0.1:'));
    expect(published.length).toBeGreaterThan(4);
    expect(open).toHaveLength(1);
    expect(open[0]).toContain(':3000');
  });

  it('web e worker não recebem a credencial de superusuário', () => {
    const app = compose.slice(compose.search(/^ {2}web:/m));
    expect(app).not.toMatch(/MIGRATE_DATABASE_URL:|[^_]POSTGRES_PASSWORD/);
    expect(app.match(/PLATFORM_DATABASE_URL: postgresql:\/\/eventflow_platform:/g)).toHaveLength(2);
  });

  it('produção não tem segredo com valor padrão nem a exceção local', () => {
    expect(production).not.toMatch(/(PASSWORD|SECRET|KEY)\w*:-/);
    expect(production).not.toMatch(/ALLOW_INSECURE_LOCAL: "true"/);
    expect(production.match(/ports: !reset \[\]/g)).toHaveLength(6);
    expect(production).toMatch(/REDIS_PASSWORD:\?/);
  });

  it('reaplicar as roles não devolve a senha publicada', () => {
    const roles = read('docker/postgres/init/00-roles.sql');
    expect(roles).not.toMatch(/ALTER ROLE eventflow_app\s+WITH PASSWORD/);
    expect(read('docker/postgres/init/03-platform-role.sql')).not.toMatch(/ALTER ROLE eventflow_platform\s+WITH PASSWORD/);
    expect(read('prisma/scripts/apply-rls.mjs')).toContain('PLATFORM_DB_PASSWORD');
  });

  it('o CI recusa dependência com falha alta', () => {
    expect(read('.github/workflows/ci.yml')).toContain('npm audit --audit-level=high');
  });
});

describe('conexão de plataforma', () => {
  it('o SQL e o contrato concedem a MESMA lista', () => {
    const sql = read('docker/postgres/init/03-platform-role.sql');
    const granted = Object.fromEntries(
      [...sql.matchAll(/^ {6}\('(\w+)', '([A-Z, ]+)'\)/gm)].map((match) => [match[1]!, match[2]!.split(', ')]),
    );
    expect(granted).toEqual(PLATFORM_ROLE_GRANTS);
  });

  /**
   * Catraca: só DIMINUI. Quem precisa de dado de uma instituição conhecida usa
   * `withTenant`; `src/lib/platform/**` é a governança e fica fora da lista.
   */
  it('nenhum arquivo novo usa a conexão que atravessa instituições', () => {
    const FROZEN = [
      'src/app/actions/auth-actions.ts',
      'src/app/actions/context-actions.ts',
      'src/app/api/mobile/v1/me/route.ts',
      'src/lib/admin/audit.ts',
      'src/lib/auth/account-service.ts',
      'src/lib/auth/auth.ts',
      'src/lib/auth/guard-mobile-api.ts',
      'src/lib/auth/session.ts',
      'src/lib/auth/user-avatar-service.ts',
      'src/lib/cache/public-read-cache.ts',
      'src/lib/events/event-repository.ts',
      'src/lib/privacy/cookie-consent-service.ts',
      'src/lib/tenancy/operational-tenant.ts',
      'src/lib/tenancy/tenant-resolver.ts',
      'src/workers/index.ts',
    ];
    const users = (readdirSync(join(process.cwd(), 'src'), { recursive: true }) as string[])
      .map((path) => `src/${path.replaceAll('\\', '/')}`)
      .filter((path) => /\.tsx?$/.test(path) && !/generated|src\/lib\/platform\/|src\/lib\/db\//.test(path))
      .filter((path) => /(from|import\()\s*['"][^'"]*db\/admin-client['"]/.test(read(path)))
      .sort();

    expect(users).toEqual(FROZEN);
  });
});
