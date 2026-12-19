import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, verify } from 'node:crypto';

import { describe, expect, it, vi } from 'vitest';

import { browserPayload, pushContent } from '../../src/domain/communication/push-rules';
import {
  encryptForBrowser,
  isBrowserSubscription,
  isPushServiceUrl,
  sendWebPush,
  webPushPublicKey,
} from '../../src/lib/platform/push/web-push-client';

const browser = createECDH('prime256v1');
const p256dh = browser.generateKeys('base64url');
const auth = randomBytes(16).toString('base64url');
const endpoint = 'https://fcm.googleapis.com/fcm/send/abc';
const subscription = { endpoint, p256dh, auth };
const payload = { title: 'Novo recado', body: 'Clique para ler.', url: '/t/ufba/minhas-mensagens' };

const server = createECDH('prime256v1');
server.generateKeys();
const env = {
  WEB_PUSH_PRIVATE_KEY: server.getPrivateKey().toString('base64url').padStart(43, 'A'),
  APP_URL: 'https://koveno.test/qualquer',
} as unknown as NodeJS.ProcessEnv;

describe('cifra do aviso', () => {
  it('bate com o exemplo da RFC 8291', () => {
    const body = encryptForBrowser(
      'When I grow up, I want to be a watermelon',
      {
        p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
        auth: 'BTBZMqHH6r4Tts7J_aSIgg',
      },
      {
        salt: Buffer.from('DGv6ra1nlYgDCS1FRnbzlw', 'base64url'),
        privateKey: Buffer.from('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', 'base64url'),
      },
    );
    expect(body.toString('base64url')).toBe(
      'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
    );
  });

  it('só o navegador de destino consegue ler', () => {
    const body = encryptForBrowser('olá', subscription);
    const [salt, serverKey, sealed] = [body.subarray(0, 16), body.subarray(21, 86), body.subarray(86)];
    const info = Buffer.concat([Buffer.from('WebPush: info\0'), browser.getPublicKey(), serverKey]);
    const ikm = Buffer.from(
      hkdfSync('sha256', browser.computeSecret(serverKey), Buffer.from(auth, 'base64url'), info, 32),
    );
    const part = (name: string, size: number) =>
      Buffer.from(hkdfSync('sha256', ikm, salt, `Content-Encoding: ${name}\0`, size));
    const decipher = createDecipheriv('aes-128-gcm', part('aes128gcm', 16), part('nonce', 12));
    decipher.setAuthTag(sealed.subarray(-16));
    const text = Buffer.concat([decipher.update(sealed.subarray(0, -16)), decipher.final()]);
    expect(text.toString('utf8')).toBe('olá\u0002');
  });
});

describe('endereço de entrega', () => {
  it.each([
    'https://fcm.googleapis.com/fcm/send/x',
    'https://updates.push.services.mozilla.com/wpush/v2/x',
    'https://wns2-par02p.notify.windows.com/w/?token=x',
    'https://web.push.apple.com/x',
  ])('aceita %s', (url) => expect(isPushServiceUrl(url)).toBe(true));

  it.each([
    'http://fcm.googleapis.com/x',
    'https://fcm.googleapis.com:8443/x',
    'https://a:b@fcm.googleapis.com/x',
    'https://fcm.googleapis.com.malicioso.test/x',
    'https://push.apple.com.malicioso.test/x',
    'https://localhost/x',
    'https://169.254.169.254/latest',
    'não é url',
  ])('recusa %s', (url) => expect(isPushServiceUrl(url)).toBe(false));

  it('recusa chave malformada ou fora da curva', () => {
    expect(isBrowserSubscription(subscription)).toBe(true);
    expect(isBrowserSubscription({ ...subscription, auth: 'curto' })).toBe(false);
    const fake = Buffer.alloc(65, 1);
    fake[0] = 4;
    expect(isBrowserSubscription({ ...subscription, p256dh: fake.toString('base64url') })).toBe(false);
  });
});

describe('envio', () => {
  const reply = (status: number) =>
    vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => new Response(null, { status }));

  it('assina para o serviço certo, sem o texto em claro', async () => {
    const doFetch = reply(201);
    expect(await sendWebPush({ subscription, payload }, { env, fetch: doFetch })).toEqual({ status: 'SENT' });

    const [url, init] = doFetch.mock.calls[0]!;
    expect(url).toBe(endpoint);
    expect(init?.redirect).toBe('manual');
    expect(Buffer.from(init?.body as Uint8Array).toString('utf8')).not.toContain('recado');

    const header = (init?.headers as Record<string, string>).authorization!;
    const [, head, claims, signature, key] = header.match(/^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/)!;
    expect(key).toBe(webPushPublicKey(env));
    expect(JSON.parse(Buffer.from(claims!, 'base64url').toString())).toMatchObject({
      aud: 'https://fcm.googleapis.com',
      sub: 'https://koveno.test',
    });
    const point = Buffer.from(key!, 'base64url');
    const publicKey = createPublicKey({
      format: 'jwk',
      key: {
        kty: 'EC',
        crv: 'P-256',
        x: point.subarray(1, 33).toString('base64url'),
        y: point.subarray(33).toString('base64url'),
      },
    });
    const valid = verify(
      'sha256',
      Buffer.from(`${head}.${claims}`),
      { key: publicKey, dsaEncoding: 'ieee-p1363' },
      Buffer.from(signature!, 'base64url'),
    );
    expect(valid).toBe(true);
  });

  it.each([
    [410, 'UNREGISTERED'],
    [404, 'UNREGISTERED'],
    [429, 'RETRY'],
    [503, 'RETRY'],
    [403, 'REJECTED'],
    [302, 'REJECTED'],
  ])('HTTP %i vira %s', async (status, expected) => {
    expect((await sendWebPush({ subscription, payload }, { env, fetch: reply(status) })).status).toBe(expected);
  });

  it('sem chave, fica desligado; endereço estranho nunca recebe pedido', async () => {
    expect(webPushPublicKey({} as NodeJS.ProcessEnv)).toBeNull();
    expect(webPushPublicKey({ WEB_PUSH_PRIVATE_KEY: 'curta' } as unknown as NodeJS.ProcessEnv)).toBeNull();

    const doFetch = reply(201);
    const inside = { ...subscription, endpoint: 'https://localhost/admin' };
    expect((await sendWebPush({ subscription: inside, payload }, { env, fetch: doFetch })).status).toBe('UNREGISTERED');
    expect(doFetch).not.toHaveBeenCalled();
  });
});

describe('o que o navegador mostra', () => {
  const card = { kind: 'CARD' as const, path: '/cartas/1' };
  const mission = { kind: 'MISSION' as const, path: '/missoes' };
  const build = (items: (typeof card | typeof mission)[]) => browserPayload(pushContent(items)!, items, 'ufba');

  it('um fato abre a página dele; vários, o painel', () => {
    expect(build([card])).toEqual({
      title: 'Você ganhou uma carta',
      body: 'Clique para revelar.',
      url: '/t/ufba/cartas/1',
    });
    expect(build([card, mission]).url).toBe('/t/ufba/dashboard');
  });
});
