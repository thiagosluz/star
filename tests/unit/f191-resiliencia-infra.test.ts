/**
 * F191 (Fatia 5) — Endurecimento de infraestrutura, observabilidade, boot e rate limits.
 *
 * Cobre:
 * 1. Teto de cardinalidade (`MAX_SERIES`) em counters, gauges e histograms + escape Prometheus.
 * 2. Colapso de rotas desconhecidas / sondas 404 em `routeLabel` (curinga raiz e de tenant).
 * 3. Políticas de e-mail em produção na subida (`decideBoot` / `findBootSecurityProblems`).
 * 4. Regras de rate limit `SELF_CHECKIN`, `AGENDA_ICS` e `CERTIFICATE_DOWNLOAD` em `consumePublicFormLimit`.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  decideBoot,
  type BootEnv,
} from '@/domain/platform/boot-security-rules';
import { createRedisRateLimitStorage } from '@/lib/auth/rate-limit-storage';
import { consumePublicFormLimit } from '@/lib/http/public-form-limit';
import {
  MAX_SERIES,
  incCounter,
  observeDuration,
  renderMetrics,
  resetMetrics,
  setGauge,
} from '@/lib/observability/metrics';
import { routeLabel } from '@/lib/observability/route-label';

function memoryRedis() {
  const counts = new Map<string, number>();

  return {
    status: 'ready',
    async incr(key: string) {
      const next = (counts.get(key) ?? 0) + 1;
      counts.set(key, next);
      return next;
    },
    async pexpire() {
      return 1;
    },
    async eval(_script: string, _numKeys: number, key: string) {
      const next = (counts.get(String(key)) ?? 0) + 1;
      counts.set(String(key), next);
      return [next, 60_000];
    },
  };
}

describe('F191 · métricas Prometheus e cardinalidade', () => {
  beforeEach(() => resetMetrics());
  afterEach(() => resetMetrics());

  it('respeita MAX_SERIES em gauges e histograms, mas permite atualizar séries existentes', () => {
    setGauge('gauge_fixo', 1, { queue: 'certificates' });
    observeDuration('duracao_fixa', 50, { route: '/eventos' });

    for (let i = 0; i < MAX_SERIES + 30; i += 1) {
      setGauge('gauge_livre', i, { id: String(i) });
      observeDuration('duracao_livre', 10, { id: String(i) });
    }

    // Atualizar séries já registradas antes do teto continua funcionando.
    setGauge('gauge_fixo', 99, { queue: 'certificates' });
    observeDuration('duracao_fixa', 150, { route: '/eventos' });

    const out = renderMetrics();
    const gaugeLivreLines = out
      .split('\n')
      .filter((l) => l.startsWith('gauge_livre{'));
    const duracaoLivreCounts = out
      .split('\n')
      .filter((l) => l.startsWith('duracao_livre_count{'));

    expect(gaugeLivreLines.length + duracaoLivreCounts.length).toBeLessThanOrEqual(MAX_SERIES);
    expect(out).toContain('gauge_fixo{queue="certificates"} 99');
    expect(out).toContain('duracao_fixa_count{route="/eventos"} 2');
  });

  it('escapa aspas, barras e quebras de linha nos rótulos Prometheus', () => {
    incCounter('escape_teste_total', { route: '/t/"x"\\y\nz' });
    const out = renderMetrics();

    expect(out).toContain('escape_teste_total{route="/t/\\"x\\"\\\\y\\nz"} 1');
  });

  it('colapsa rotas arbitrárias ou sondas 404 para /* e /t/*/*', () => {
    expect(routeLabel('/wp-login.php')).toBe('/*');
    expect(routeLabel('/.env')).toBe('/*');
    expect(routeLabel('/t/ufba-demo/robo-scanner-xyz')).toBe('/t/*/*');

    expect(routeLabel('/t/ufba-demo/credenciamento/crachas')).toBe('/t/*/credenciamento');
    expect(routeLabel('/t/ufba-demo/eventos/congresso')).toBe('/t/*/eventos');
    expect(routeLabel('/validar/ABCD-1234')).toBe('/validar');
  });
});

describe('F191 · boot security para configuração de e-mail em produção', () => {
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

  it('permite omitir EMAIL_DRIVER (compatibilidade), mas recusa resend sem RESEND_API_KEY válida', () => {
    expect(decideBoot(STRONG, 'web').action).toBe('ALLOW');

    expect(decideBoot({ ...STRONG, EMAIL_DRIVER: 'resend' }, 'web').action).toBe('REFUSE');
    expect(
      decideBoot({ ...STRONG, EMAIL_DRIVER: 'resend', RESEND_API_KEY: 're_curta' }, 'web').action,
    ).toBe('REFUSE');
    expect(
      decideBoot({ ...STRONG, EMAIL_DRIVER: 'resend', RESEND_API_KEY: 're_live_1234567890abcdef' }, 'web')
        .action,
    ).toBe('ALLOW');
  });

  it('recusa EMAIL_DRIVER=log e driver desconhecido em produção (salvo ALLOW_INSECURE_LOCAL local)', () => {
    expect(decideBoot({ ...STRONG, EMAIL_DRIVER: 'log' }, 'web').action).toBe('REFUSE');
    expect(decideBoot({ ...STRONG, EMAIL_DRIVER: 'smtp' }, 'web').action).toBe('REFUSE');
    expect(
      decideBoot(
        {
          ...STRONG,
          APP_URL: 'http://localhost:3000',
          ALLOW_INSECURE_LOCAL: 'true',
          EMAIL_DRIVER: 'log',
        },
        'web',
      ).action,
    ).toBe('ALLOW_INSECURE_LOCAL');
  });
});

describe('F191 · rate limits de SELF_CHECKIN, AGENDA_ICS e CERTIFICATE_DOWNLOAD', () => {
  it('aplica limites por IP e por alvo sob NODE_ENV=production', async () => {
    const storage = createRedisRateLimitStorage({ redis: memoryRedis() });
    const env = {
      NODE_ENV: 'production',
      TRUSTED_PROXY_HOPS: '1',
    } as NodeJS.ProcessEnv;
    const headers = new Headers({ 'x-forwarded-for': '203.0.113.10' });

    // SELF_CHECKIN tem teto de 15 por alvo na janela de 60s.
    for (let i = 0; i < 15; i += 1) {
      expect(
        await consumePublicFormLimit(
          { operation: 'SELF_CHECKIN', target: 'u1:qr1', headers },
          { storage, env },
        ),
      ).toBe(true);
    }
    expect(
      await consumePublicFormLimit(
        { operation: 'SELF_CHECKIN', target: 'u1:qr1', headers },
        { storage, env },
      ),
    ).toBe(false);

    // CERTIFICATE_DOWNLOAD limita em 60/min por IP.
    const certHeaders = new Headers({ 'x-forwarded-for': '203.0.113.11' });
    for (let i = 0; i < 60; i += 1) {
      expect(
        await consumePublicFormLimit(
          { operation: 'CERTIFICATE_DOWNLOAD', target: 'certificados', headers: certHeaders },
          { storage, env },
        ),
      ).toBe(true);
    }
    expect(
      await consumePublicFormLimit(
        { operation: 'CERTIFICATE_DOWNLOAD', target: 'certificados', headers: certHeaders },
        { storage, env },
      ),
    ).toBe(false);

    // AGENDA_ICS limita em 60/min por IP.
    const icsHeaders = new Headers({ 'x-forwarded-for': '203.0.113.12' });
    for (let i = 0; i < 60; i += 1) {
      expect(
        await consumePublicFormLimit(
          { operation: 'AGENDA_ICS', target: 'tenant-1', headers: icsHeaders },
          { storage, env },
        ),
      ).toBe(true);
    }
    expect(
      await consumePublicFormLimit(
        { operation: 'AGENDA_ICS', target: 'tenant-1', headers: icsHeaders },
        { storage, env },
      ),
    ).toBe(false);
  });
});
