/**
 * FASE 169 · ADR-588 a 591 — o que vem de fora só vale quando alguém confiável atesta:
 * o IP, a instituição do cabeçalho, o envio sem sessão e a própria sessão.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { clientIpFromForwarded, parseTrustedProxyHops } from '../../src/domain/platform/client-ip-rules';
import { PUBLIC_FORM_LIMIT_RULES } from '../../src/domain/platform/public-form-limit-rules';
import { withTrustedIp } from '../../src/lib/http/trusted-request';
import { consumePublicFormLimit } from '../../src/lib/http/public-form-limit';

vi.mock('../../src/lib/tenancy/tenant-resolver', () => ({ lookupTenant: async () => ({ kind: 'not-found' }) }));

const { allowsForcedTenant, proxy, stripInternalHeaders } = await import('../../src/proxy');
const { NextRequest } = await import('next/server');

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

describe('IP do cliente', () => {
  it('o que o cliente escreve no começo da lista nunca vence', () => {
    expect(clientIpFromForwarded('6.6.6.6, 203.0.113.7', 1)).toBe('203.0.113.7');
    expect(clientIpFromForwarded('6.6.6.6, 203.0.113.7, 10.0.0.1', 2)).toBe('203.0.113.7');
  });

  it('sem proxy declarado, com a lista curta ou com lixo, não há IP', () => {
    expect(clientIpFromForwarded('203.0.113.7', 0)).toBeNull();
    expect(clientIpFromForwarded('203.0.113.7', 2)).toBeNull();
    expect(clientIpFromForwarded('203.0.113.7, <script>', 1)).toBeNull();
    expect(clientIpFromForwarded(null, 1)).toBeNull();
  });

  it('IPv6 vale', () => {
    expect(clientIpFromForwarded('2001:db8::1', 1)).toBe('2001:db8::1');
  });

  it('configuração torta vale zero', () => {
    for (const value of [undefined, '', ' ', '-1', '1.5', 'sim', '99']) {
      expect(parseTrustedProxyHops(value)).toBe(0);
    }
    expect(parseTrustedProxyHops(' 2 ')).toBe(2);
  });
});

describe('requisição entregue ao Better Auth', () => {
  it('aceita o Proxy que o Next põe no lugar da requisição e descarta o IP forjado', async () => {
    const original = new Request('http://localhost/api/auth/sign-in/email', {
      method: 'POST',
      body: '{"a":1}',
      headers: { 'x-ef-client-ip': '6.6.6.6', 'x-forwarded-for': '6.6.6.6, 203.0.113.7' },
    });
    const wrapped = new Proxy(original, {
      get: (target, key) => {
        const value = Reflect.get(target, key, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });

    const trusted = withTrustedIp(wrapped, 'x-ef-client-ip', { TRUSTED_PROXY_HOPS: '1' });
    expect(trusted.headers.get('x-ef-client-ip')).toBe('203.0.113.7');
    expect(await trusted.json()).toEqual({ a: 1 });
    const semProxy = new Request('http://localhost/', { headers: { 'x-ef-client-ip': '6.6.6.6' } });
    expect(withTrustedIp(semProxy, 'x-ef-client-ip', {}).headers.get('x-ef-client-ip')).toBeNull();
  });
});

describe('cabeçalhos internos', () => {
  it('nenhum x-ef-* de fora atravessa', () => {
    const clean = stripInternalHeaders(
      new Headers({ 'X-EF-Tenant-Id': 'a', 'x-ef-tenant': 'b', 'x-ef-client-ip': '1.1.1.1', accept: '*/*' }),
    );
    expect([...clean.keys()]).toEqual(['accept']);
  });

  it('a resposta do Proxy em rota de plataforma sai sem o cabeçalho forjado', async () => {
    const response = await proxy(
      new NextRequest('http://localhost:3000/login', {
        headers: { host: 'localhost:3000', 'x-ef-tenant-slug': 'alheia' },
      }),
    );
    expect(response.headers.get('x-middleware-request-x-ef-tenant-slug')).toBeNull();
  });

  it('o override só existe fora de produção ou na bancada local declarada', () => {
    expect(allowsForcedTenant({ NODE_ENV: 'development' })).toBe(true);
    expect(allowsForcedTenant({ NODE_ENV: 'production' })).toBe(false);
    expect(allowsForcedTenant({ NODE_ENV: 'production', ALLOW_INSECURE_LOCAL: 'true', APP_URL: 'https://koveno.com' })).toBe(false);
    expect(allowsForcedTenant({ NODE_ENV: 'production', ALLOW_INSECURE_LOCAL: 'true', APP_URL: 'http://localhost:3000' })).toBe(true);
  });
});

describe('formulários sem sessão', () => {
  const env = { NODE_ENV: 'production', TRUSTED_PROXY_HOPS: '1' } as NodeJS.ProcessEnv;
  const semProxy = { NODE_ENV: 'production' } as NodeJS.ProcessEnv;

  function memory() {
    const counts = new Map<string, number>();
    return {
      counts,
      async consume(key: string, rule: { window: number; max: number }) {
        const next = (counts.get(key) ?? 0) + 1;
        counts.set(key, next);
        return { allowed: next <= rule.max, retryAfter: null };
      },
    };
  }

  const send = (storage: ReturnType<typeof memory>, ip: string, target: string, e = env) =>
    consumePublicFormLimit(
      { operation: 'MEDIA_KIT_INQUIRY', target, headers: new Headers({ 'x-forwarded-for': ip }) },
      { storage, env: e },
    );

  it('um IP para no próprio limite e não gasta a cota do evento', async () => {
    const storage = memory();
    const { max } = PUBLIC_FORM_LIMIT_RULES.MEDIA_KIT_INQUIRY.ip;

    for (let n = 0; n < max; n += 1) expect(await send(storage, '203.0.113.1', 'evento')).toBe(true);
    for (let n = 0; n < 100; n += 1) expect(await send(storage, '203.0.113.1', 'evento')).toBe(false);

    expect(await send(storage, '203.0.113.2', 'evento')).toBe(true);
  });

  it('sem proxy declarado, o evento tem teto mesmo com o IP trocando', async () => {
    const storage = memory();
    const { max } = PUBLIC_FORM_LIMIT_RULES.MEDIA_KIT_INQUIRY.target;

    for (let n = 0; n < max; n += 1) expect(await send(storage, `203.0.113.${n}`, 'evento', semProxy)).toBe(true);
    expect(await send(storage, '198.51.100.1', 'evento', semProxy)).toBe(false);
    expect(await send(storage, '198.51.100.1', 'outro', semProxy)).toBe(true);
  });

  it('o token não vai em claro para o Redis', async () => {
    const storage = memory();
    await consumePublicFormLimit(
      { operation: 'UNSUBSCRIBE', target: 'token-secreto', headers: new Headers() },
      { storage, env: semProxy },
    );
    expect([...storage.counts.keys()].join()).not.toContain('token-secreto');
  });

  /**
   * Catraca: toda action exportada chega a uma guarda, a um limite ou está na lista do
   * que não toca banco. Segue as funções do próprio arquivo, porque várias actions
   * delegam a um ajudante local.
   */
  it('nenhuma action fica sem guarda e sem limite', () => {
    const COOKIE_ONLY = new Set(['setThemeModeAction', 'toggleNavModeAction', 'setNavViewAction', 'signOutAction']);
    const GATE =
      /\b(guard\w*Action|getAuthenticatedUser|getAuthenticatedSession|getRequestContext|getPlatformContext|requirePlatformPermission|consumeAuthLimit|consumePublicFormLimit|authorizeDataExport)\s*(<[^(]*>)?\(/;
    const orphans: string[] = [];

    for (const file of readdirSync(join(process.cwd(), 'src/app/actions'))) {
      if (!file.endsWith('.ts')) continue;
      const parts = read(`src/app/actions/${file}`).split(/^(?=(?:export )?(?:async )?function |const \w+ = async)/m);
      const bodies = new Map<string, string>();
      for (const part of parts) {
        const name = /^(?:export )?(?:async )?function (\w+)|^const (\w+) = async/.exec(part);
        if (name) bodies.set((name[1] ?? name[2])!, part);
      }
      const reaches = (name: string, seen = new Set<string>()): boolean => {
        const body = bodies.get(name);
        if (!body || seen.has(name)) return false;
        seen.add(name);
        if (GATE.test(body)) return true;
        return [...bodies.keys()].some((other) => other !== name && new RegExp(`\\b${other}\\b\\s*(<[^(]*>)?\\(`).test(body) && reaches(other, seen));
      };
      for (const [name, body] of bodies) {
        if (!/^export async function/.test(body) || COOKIE_ONLY.has(name)) continue;
        if (!reaches(name)) orphans.push(`${file}:${name}`);
      }
    }

    expect(orphans).toEqual([]);
  });
});

describe('sessão revogada', () => {
  it('toda leitura de sessão fora das páginas ignora o cookie em cache', () => {
    const session = read('src/lib/auth/session.ts');
    const body = /export async function getAuthenticatedUser[\s\S]*?\n}/.exec(session)![0];
    expect(body).toContain('readFreshSession()');
    // `disableRefresh`: sem ele a leitura grava cookie, e o Next refaz a página após a action.
    expect(session).toContain('disableCookieCache: true, disableRefresh: true');
    expect(read('src/lib/auth/guard-mobile-api.ts')).toContain('disableCookieCache: true');

    for (const file of readdirSync(join(process.cwd(), 'src/app/actions'))) {
      expect(read(`src/app/actions/${file}`), file).not.toMatch(/await (getRequestContext|getCurrentSession)\(/);
    }
  });
});
