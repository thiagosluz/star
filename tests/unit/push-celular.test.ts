import { generateKeyPairSync } from 'node:crypto';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { NotificationItem } from '../../src/domain/communication/notification-bell-rules';
import { PUSH_WINDOW_MS, pushContent, pushableItems } from '../../src/domain/communication/push-rules';
import {
  PushCredentialError,
  isPushConfigured,
  parseFirebaseAccount,
  resetPushToken,
  sendPush,
} from '../../src/lib/platform/push/fcm-client';

const NOW = new Date('2026-12-18T12:00:00Z');
const item = (minutesAgo: number, isNew = true, kind: NotificationItem['kind'] = 'CARD') => ({
  id: `carta:${minutesAgo}`,
  kind,
  title: 'Você ganhou a carta Segredo',
  detail: 'Detalhe particular',
  path: '/cartas',
  at: new Date(NOW.getTime() - minutesAgo * 60_000),
  isNew,
});

describe('o que vira aviso', () => {
  const deviceSince = new Date(NOW.getTime() - 24 * 3_600_000);

  it('só o que é novo no sino e está dentro da janela', () => {
    const items = [item(1), item(5, false), item(PUSH_WINDOW_MS / 60_000 + 1)];
    expect(pushableItems(items, { now: NOW, deviceSince }).map((row) => row.id)).toEqual(['carta:1']);
  });

  it('nada de antes de o aparelho ser registrado', () => {
    const since = new Date(NOW.getTime() - 10 * 60_000);
    expect(pushableItems([item(5), item(30)], { now: NOW, deviceSince: since })).toHaveLength(1);
  });
});

describe('o texto do aviso', () => {
  it('nunca leva o conteúdo do fato', () => {
    const content = pushContent([item(1)]);
    expect(content).toEqual({ title: 'Você ganhou uma carta', body: 'Abra o Koveno para revelar.', kind: 'CARD' });
    expect(JSON.stringify(content)).not.toMatch(/Segredo|particular/);
  });

  it('vários fatos viram um aviso só', () => {
    expect(pushContent([item(1), item(2, true, 'MISSION')])).toMatchObject({
      title: 'Você tem 2 novidades',
      kind: 'SUMMARY',
    });
    expect(pushContent([item(1), item(2)])?.kind).toBe('CARD');
    expect(pushContent([])).toBeNull();
  });

  it('resultado de trabalho manda ao site; decisão de proposta abre no app', () => {
    const decision = { kind: 'DECISION' as const };
    expect(pushContent([{ ...decision, path: '/submissoes/1' }])).toMatchObject({ kind: 'SUBMISSION' });
    expect(pushContent([{ ...decision, path: '/minhas-mensagens' }])).toMatchObject({ kind: 'DECISION' });
  });
});

describe('cliente do Firebase', () => {
  const { privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  const account = (key: string = privateKey) =>
    Buffer.from(
      JSON.stringify({
        project_id: 'koveno-teste',
        client_email: 'x@koveno-teste.iam.gserviceaccount.com',
        private_key: key,
        token_uri: 'https://malicioso.example/token',
      }),
    ).toString('base64');
  const env = { FIREBASE_SERVICE_ACCOUNT: account() } as unknown as NodeJS.ProcessEnv;
  const content = { title: 'Você ganhou uma carta', body: 'Abra', kind: 'CARD' as const };
  const push = { installationId: 'aparelho', tenantId: 'inst', content };

  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const fakeFetch = (reply: () => Response) =>
    vi.fn(async (url: string | URL | Request, _init?: RequestInit) =>
      String(url).includes('oauth2') ? json({ access_token: 'acesso', expires_in: 3600 }) : reply(),
    );

  beforeEach(() => resetPushToken());

  it('sem credencial válida, fica desligado', () => {
    expect(isPushConfigured({} as NodeJS.ProcessEnv)).toBe(false);
    expect(parseFirebaseAccount('isto não é json')).toBeNull();
    expect(isPushConfigured(env)).toBe(true);
  });

  it('envia ao projeto certo, reaproveita o token e ignora o token_uri do arquivo', async () => {
    const doFetch = fakeFetch(() => json({ name: 'ok' }));
    expect(await sendPush(push, { env, fetch: doFetch })).toEqual({ status: 'SENT' });
    expect(await sendPush(push, { env, fetch: doFetch })).toEqual({ status: 'SENT' });

    const urls = doFetch.mock.calls.map(([url]) => String(url));
    expect(urls).toEqual([
      'https://oauth2.googleapis.com/token',
      'https://fcm.googleapis.com/v1/projects/koveno-teste/messages:send',
      'https://fcm.googleapis.com/v1/projects/koveno-teste/messages:send',
    ]);
    const body = JSON.parse(String(doFetch.mock.calls[1]?.[1]?.body));
    expect(body.message.fid).toBe('aparelho');
    expect(body.message.data).toEqual({ kind: 'CARD', tenantId: 'inst' });
  });

  it.each([
    [404, 'UNREGISTERED', 'UNREGISTERED'],
    [403, 'SENDER_ID_MISMATCH', 'UNREGISTERED'],
    [503, 'UNAVAILABLE', 'RETRY'],
    [429, 'QUOTA_EXCEEDED', 'RETRY'],
    [400, 'INVALID_ARGUMENT', 'REJECTED'],
  ])('HTTP %i %s vira %s', async (status, errorCode, expected) => {
    const doFetch = fakeFetch(() => json({ error: { details: [{ errorCode }] } }, status));
    expect((await sendPush(push, { env, fetch: doFetch })).status).toBe(expected);
  });

  it('rede fora é tentar de novo; credencial recusada para a rotina', async () => {
    const offline = fakeFetch(() => {
      throw new TypeError('fetch failed');
    });
    expect((await sendPush(push, { env, fetch: offline })).status).toBe('RETRY');

    const denied = fakeFetch(() => json({ error: {} }, 403));
    await expect(sendPush(push, { env, fetch: denied })).rejects.toBeInstanceOf(PushCredentialError);
  });

  it('chave inválida não aparece na mensagem de erro', async () => {
    const broken = { FIREBASE_SERVICE_ACCOUNT: account('chave-secreta') } as unknown as NodeJS.ProcessEnv;
    const error = await sendPush(push, { env: broken, fetch: fakeFetch(() => json({})) }).catch((e: Error) => e);
    expect(error).toBeInstanceOf(PushCredentialError);
    expect(String(error)).not.toContain('chave-secreta');
  });
});
