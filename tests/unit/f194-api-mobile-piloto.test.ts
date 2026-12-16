/**
 * Preparação do piloto do app (API Mobile v1):
 *
 *   1. Portão de versão mínima: abaixo de `MOBILE_MIN_APP_BUILD`, 426 `APP_UPDATE_REQUIRED`
 *      antes de olhar a sessão; sem o cabeçalho ou sem a variável, passa.
 *   2. Porta dos erros do app (`/api/mobile/v1/erros`): pública, responde 202 a tudo e
 *      relata com origem `mobile`, versão do app e a pilha do Dart lida.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

const getSession = vi.hoisted(() => vi.fn(async () => null));
vi.mock('../../src/lib/auth/auth', () => ({ auth: { api: { getSession } } }));
vi.mock('../../src/lib/db/admin-client', () => ({ adminPrisma: {} }));
vi.mock('../../src/lib/auth/session', () => ({ loadPrincipal: vi.fn() }));
vi.mock('../../src/lib/tenancy/membership', () => ({ readLiveMembership: vi.fn() }));

import {
  evaluateMobileAppBuild,
  httpStatusForMobileError,
} from '../../src/domain/mobile/mobile-api-rules';
import {
  buildErrorEnvelope,
  buildErrorReport,
  parseFrames,
} from '../../src/domain/observability/error-report-rules';
import { authenticateMobileRequest } from '../../src/lib/auth/guard-mobile-api';
import { flushErrorReports } from '../../src/lib/observability/error-tracking';
import { POST } from '../../src/app/api/mobile/v1/erros/route';

const DSN = 'https://chave@erros.exemplo.org/42';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  getSession.mockClear();
});

describe('versão mínima do app', () => {
  it('só barra build numérica abaixo de um mínimo válido', () => {
    expect(evaluateMobileAppBuild('3', '5')).toEqual({ ok: false, build: 3, minimum: 5 });
    expect(evaluateMobileAppBuild('5', '5')).toEqual({ ok: true });
    expect(evaluateMobileAppBuild('12', '5')).toEqual({ ok: true });
    // Sem cabeçalho: builds anteriores ao portão e outros clientes passam.
    expect(evaluateMobileAppBuild(null, '5')).toEqual({ ok: true });
    expect(evaluateMobileAppBuild('abc', '5')).toEqual({ ok: true });
    // Sem mínimo configurado (ou inválido): portão desligado.
    expect(evaluateMobileAppBuild('1', undefined)).toEqual({ ok: true });
    expect(evaluateMobileAppBuild('1', '')).toEqual({ ok: true });
    expect(evaluateMobileAppBuild('1', '0')).toEqual({ ok: true });
    expect(evaluateMobileAppBuild('1', 'x')).toEqual({ ok: true });
  });

  it('responde 426 antes de consultar a sessão', async () => {
    vi.stubEnv('MOBILE_MIN_APP_BUILD', '4');
    const result = await authenticateMobileRequest(
      new Request('https://koveno.test/api/mobile/v1/me', {
        headers: { 'x-koveno-app-build': '3', authorization: 'Bearer qualquer' },
      }),
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.response.status).toBe(426);
    expect(httpStatusForMobileError('APP_UPDATE_REQUIRED')).toBe(426);
    const body = (await result.response.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe('APP_UPDATE_REQUIRED');
    expect(body.error.message).toMatch(/Atualize o aplicativo/);
    expect(getSession).not.toHaveBeenCalled();
  });

  it('com build atual segue para a sessão de sempre', async () => {
    vi.stubEnv('MOBILE_MIN_APP_BUILD', '4');
    const result = await authenticateMobileRequest(
      new Request('https://koveno.test/api/mobile/v1/me', {
        headers: { 'x-koveno-app-build': '4' },
      }),
    );
    expect(getSession).toHaveBeenCalledTimes(1);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(401);
  });
});

describe('pilha do Dart', () => {
  const stack = [
    '#0      AgendaTab._build (package:koveno_mobile/features/participant/presentation/tabs/agenda_tab.dart:120:7)',
    '#1      StatelessElement.build (package:flutter/src/widgets/framework.dart:5729:49)',
    '<asynchronous suspension>',
    '#2      _rootRun (dart:async/zone.dart:1525:13)',
  ].join('\n');

  it('lê os quadros e põe o arquivo do app sob lib/', () => {
    const frames = parseFrames(stack);
    expect(frames).toHaveLength(3);
    expect(frames[0]).toEqual({
      function: 'AgendaTab._build',
      filename: 'lib/features/participant/presentation/tabs/agenda_tab.dart',
      lineno: 120,
      colno: 7,
    });
    expect(frames[2]?.filename).toBe('dart:async/zone.dart');
  });

  it('relata como dart, com a versão do app nas etiquetas', () => {
    const report = buildErrorReport({
      origin: 'mobile',
      name: 'StateError',
      message: 'Bad state: ana@exemplo.org sem crachá',
      stack,
      route: 'app:/participante',
      appVersion: '1.0.0+3',
    });
    expect(report.message).not.toContain('ana@exemplo.org');
    expect(report.appVersion).toBe('1.0.0+3');
    expect(buildErrorReport({ origin: 'mobile', name: 'E', message: 'x', appVersion: 'a b' }).appVersion).toBeNull();

    const envelope = buildErrorEnvelope(report, {
      eventId: 'e'.repeat(32),
      now: new Date('2026-12-16T12:00:00Z'),
      environment: 'test',
      release: null,
    });
    expect(envelope).toContain('"platform":"dart"');
    expect(envelope).toContain('"app_version":"1.0.0+3"');
    expect(envelope).toContain('"origin":"mobile"');
  });
});

describe('porta dos erros do app', () => {
  const post = (body: string) =>
    POST(new Request('https://koveno.test/api/mobile/v1/erros', { method: 'POST', body }));
  const good = JSON.stringify({
    name: 'StateError',
    message: 'quebrou na agenda',
    stack: '#0      AgendaTab._build (package:koveno_mobile/x.dart:1:2)',
    route: '/participante?aba=agenda',
    appVersion: '1.0.0+3',
  });

  it('responde 202 a tudo e relata só o que tem forma, sem cabeçalho de navegador', async () => {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response('{}'));
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('ERROR_TRACKING_DSN', DSN);
    vi.stubEnv('RATE_LIMIT_ENABLED', 'false');

    for (const body of ['{', 'null', JSON.stringify({ name: 1 }), JSON.stringify({ name: 'E', message: 'a'.repeat(5_000) })]) {
      expect((await post(body)).status).toBe(202);
    }
    await flushErrorReports();
    expect(fetchMock).not.toHaveBeenCalled();

    const res = await post(good);
    expect(res.status).toBe(202);
    expect(((await res.json()) as { ok: boolean }).ok).toBe(true);
    await flushErrorReports();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const sent = String(fetchMock.mock.calls[0]?.[1].body);
    expect(sent).toContain('"origin":"mobile"');
    expect(sent).toContain('"route":"app:/participante"');
    expect(sent).toContain('"app_version":"1.0.0+3"');
    expect(sent).not.toContain('aba=agenda');
  });

  it('sem rastreador configurado, responde igual e não envia nada', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('ERROR_TRACKING_DSN', '');
    expect((await post(good)).status).toBe(202);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
