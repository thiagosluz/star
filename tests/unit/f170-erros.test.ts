/** FASE 170 — o que um erro conta para fora. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  buildErrorReport,
  parseErrorDsn,
  parseFrames,
  scrubText,
} from '../../src/domain/observability/error-report-rules';
import { reportLoggedErrors } from '../../src/lib/observability/error-sink';
import { flushErrorReports, reportError, reportException } from '../../src/lib/observability/error-tracking';
import { logger, setErrorSink } from '../../src/lib/observability/logger';
import { POST } from '../../src/app/api/erros/route';

const DSN = 'https://chave@erros.exemplo.org/42';
const env = { ERROR_TRACKING_DSN: DSN, NODE_ENV: 'test' } as NodeJS.ProcessEnv;
const input = { origin: 'web' as const, name: 'Error', message: 'falhou' };

function resetTracker() {
  delete (globalThis as { __kovenoErrorTracker?: unknown }).__kovenoErrorTracker;
}
beforeEach(resetTracker);
afterEach(() => {
  setErrorSink(null);
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('limpeza', () => {
  const SENSITIVE = [
    'ana.souza@ufba.br',
    'Maria da Silva',
    '123.456.789-00',
    '71 99999-8888',
    'eyJhbGciOiJIUzI1NiJ9abcdefghijkl',
    '0b9cd435-aaaa-bbbb-cccc-1234567890ab',
    'postgresql://u:senha@host/db',
  ];

  it('nada do que foi plantado sobrevive', () => {
    const message =
      `Participante "Maria da Silva" <ana.souza@ufba.br> cpf 123.456.789-00 fone 71 99999-8888 ` +
      `token eyJhbGciOiJIUzI1NiJ9abcdefghijkl id 0b9cd435-aaaa-bbbb-cccc-1234567890ab em postgresql://u:senha@host/db`;
    const text = JSON.stringify(buildErrorReport({ ...input, message, route: '/t/x?email=ana.souza@ufba.br' }));
    for (const value of SENSITIVE) expect(text).not.toContain(value);
  });

  it('o valor da linha que o PostgreSQL cita sai', () => {
    expect(scrubText('Key (nome, cidade)=(João Pereira, Salvador) already exists')).not.toMatch(/João|Salvador/);
  });

  it('do ORM fica só o código', () => {
    const report = buildErrorReport({
      ...input,
      name: 'PrismaClientKnownRequestError',
      message: 'Invalid create() { data: { name: Maria, idade: 33 } } P2002 Unique constraint',
    });
    expect(report.message).toBe('erro do banco P2002');
  });

  it('erro do motor mantém o identificador, que é o que localiza o defeito', () => {
    const message = "Cannot read properties of undefined (reading 'tenantId')";
    expect(buildErrorReport({ ...input, name: 'TypeError', message }).message).toBe(message);
    expect(buildErrorReport({ ...input, message: "pessoa 'Maria'" }).message).not.toContain('Maria');
  });
});

describe('pilha', () => {
  it('lê V8 e Firefox, corta o caminho da máquina e a busca, e não lê a mensagem', () => {
    const frames = parseFrames(
      [
        'Error: ana@ufba.br falhou',
        '    at save (C:\\Users\\thiago\\projeto\\src\\lib\\a.ts:10:5)',
        '    at async /home/x/app/.next/server/b.js:1:2',
        'click@https://koveno.org/_next/static/c.js?token=segredo:3:4',
      ].join('\n'),
    );
    expect(frames.map((frame) => frame.filename)).toEqual(['src/lib/a.ts', '.next/server/b.js', '_next/static/c.js']);
    expect(JSON.stringify(frames)).not.toMatch(/thiago|segredo|ufba/);
  });

  it('pilha enorme não vira relatório enorme', () => {
    expect(parseFrames('    at f (src/a.ts:1:1)\n'.repeat(5_000))).toHaveLength(30);
  });
});

describe('destino', () => {
  it('aceita o formato do Sentry, com ou sem subcaminho, e recusa o resto', () => {
    expect(parseErrorDsn(DSN)).toEqual({ url: 'https://erros.exemplo.org/api/42/envelope/', publicKey: 'chave' });
    expect(parseErrorDsn('https://k@h.org/sub/7')?.url).toBe('https://h.org/sub/api/7/envelope/');
    for (const bad of [undefined, '', 'x', 'https://h.org/42', 'https://k@h.org/', 'ftp://k@h.org/1']) {
      expect(parseErrorDsn(bad)).toBeNull();
    }
  });
});

describe('envio', () => {
  it('sem destino nada sai', () => {
    const fetchMock = vi.fn();
    expect(reportError(input, { env: {} as NodeJS.ProcessEnv, fetch: fetchMock })).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('um por minuto do mesmo defeito, e no máximo 30 por minuto', async () => {
    const fetchMock = vi.fn(async () => new Response('{}'));
    const now = new Date();
    expect(reportError(input, { env, fetch: fetchMock, now })).toBe(true);
    expect(reportError(input, { env, fetch: fetchMock, now })).toBe(false);
    for (let index = 0; index < 100; index += 1) {
      reportError({ ...input, name: `Erro${index}` }, { env, fetch: fetchMock, now });
      await flushErrorReports();
    }
    expect(fetchMock).toHaveBeenCalledTimes(30);
    expect(reportError(input, { env, fetch: fetchMock, now: new Date(now.getTime() + 61_000) })).toBe(true);
  });

  it('coletor fora do ar não lança nem retém', async () => {
    const down = vi.fn(async () => Promise.reject(new Error('fora')));
    expect(reportError(input, { env, fetch: down })).toBe(true);
    await expect(flushErrorReports()).resolves.toBeUndefined();
    expect(() => reportException(Symbol('x'), { origin: 'worker', route: null })).not.toThrow();
  });

  it('o `logger.error` é relatado com a causa, sem os outros campos', async () => {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response('{}'));
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('ERROR_TRACKING_DSN', DSN);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    reportLoggedErrors('worker');
    logger.error('worker: rotina falhou', { error: 'disco cheio', nome: 'Maria', userId: 'u-1' });
    logger.warn('aviso', { error: 'não conta' });
    await flushErrorReports();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = String(fetchMock.mock.calls[0]?.[1].body);
    expect(body).toContain('disco cheio');
    expect(body).not.toMatch(/Maria|u-1/);
  });
});

describe('porta do navegador', () => {
  const post = (body: string, headers: Record<string, string> = { 'sec-fetch-site': 'same-origin' }) =>
    POST(new Request('https://koveno.org/api/erros', { method: 'POST', body, headers }));
  const good = JSON.stringify({ name: 'TypeError', message: 'x', stack: null, path: '/t/ufba/eventos/segredo' });

  it('responde 204 a tudo e só relata o que é da própria origem e tem forma', async () => {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response('{}'));
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('ERROR_TRACKING_DSN', DSN);
    vi.stubEnv('RATE_LIMIT_ENABLED', 'false');

    for (const [body, headers] of [
      [good, { 'sec-fetch-site': 'cross-site' }],
      [good, {}],
      ['{', undefined],
      ['null', undefined],
      [JSON.stringify({ name: 1 }), undefined],
      [JSON.stringify({ ...JSON.parse(good), message: 'a'.repeat(20_000) }), undefined],
    ] as [string, Record<string, string> | undefined][]) {
      expect((await post(body, headers)).status).toBe(204);
    }
    expect(fetchMock).not.toHaveBeenCalled();

    expect((await post(good)).status).toBe(204);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const sent = String(fetchMock.mock.calls[0]?.[1].body);
    expect(sent).toContain('"origin":"browser"');
    expect(sent).not.toMatch(/ufba|segredo/);
  });
});
