/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  INFRAESTRUTURA — Web Push (o aviso que chega ao navegador com o site fechado)
 *
 *  Padrão aberto, sem conta em serviço nenhum: o próprio navegador dá um endereço de
 *  entrega (Google, Mozilla, Microsoft ou Apple) e duas chaves. O servidor cifra o aviso
 *  para aquele navegador (RFC 8291) e assina o pedido com a chave dele (VAPID, RFC 8292):
 *  quem entrega não lê o texto.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O ENDEREÇO VEM DO NAVEGADOR, ENTÃO NÃO É DE CONFIANÇA
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Quem registra manda a URL para onde o servidor fará um POST. Sem lista fechada, isso
 *  seria uma porta para a rede interna. Só passam os serviços dos navegadores, por HTTPS,
 *  sem porta nem credencial, e redirecionamento não é seguido.
 *
 *  Sem `WEB_PUSH_PRIVATE_KEY`, fica desligado.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import {
  createCipheriv,
  createECDH,
  createPrivateKey,
  createSign,
  hkdfSync,
  randomBytes,
  type KeyObject,
} from 'node:crypto';

import type { BrowserPushPayload } from '@/domain/communication/push-rules';
import type { PushOutcome } from '@/lib/platform/push/fcm-client';

const TIMEOUT_MS = 10_000;
const TTL_SECONDS = 86_400;
const RECORD_SIZE = 4096;
/** Os serviços de entrega aceitam até 24 h de validade na assinatura. */
const TOKEN_SECONDS = 12 * 3600;

const PUSH_HOSTS = ['fcm.googleapis.com', 'jmt17.google.com', 'updates.push.services.mozilla.com'];
const PUSH_HOST_SUFFIXES = ['.push.services.mozilla.com', '.notify.windows.com', '.push.apple.com'];

export interface BrowserSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}

interface WebPushKey {
  publicKey: string;
  signingKey: KeyObject;
}

interface Deps {
  env?: NodeJS.ProcessEnv;
  fetch?: typeof fetch;
  now?: () => number;
}

export function isPushServiceUrl(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.port || url.username || url.password) return false;

  return PUSH_HOSTS.includes(url.hostname) || PUSH_HOST_SUFFIXES.some((suffix) => url.hostname.endsWith(suffix));
}

/** A chave pública P-256 (65 bytes) e o segredo (16 bytes) que o navegador gerou. */
export function isBrowserSubscription(value: BrowserSubscription): boolean {
  const point = Buffer.from(value.p256dh, 'base64url');
  if (point.length !== 65 || point[0] !== 4 || Buffer.from(value.auth, 'base64url').length !== 16) return false;
  if (!isPushServiceUrl(value.endpoint)) return false;

  try {
    // Recusa ponto fora da curva aqui, e não na hora de enviar.
    const ecdh = createECDH('prime256v1');
    ecdh.generateKeys();
    ecdh.computeSecret(point);
    return true;
  } catch {
    return false;
  }
}

/** A chave privada: 32 bytes em base64url. A pública sai dela, então há uma variável só. */
export function parseWebPushKey(raw: string | undefined): WebPushKey | null {
  const secret = Buffer.from(raw?.trim() ?? '', 'base64url');
  if (secret.length !== 32) return null;

  try {
    const ecdh = createECDH('prime256v1');
    ecdh.setPrivateKey(secret);
    const point = ecdh.getPublicKey();

    return {
      publicKey: point.toString('base64url'),
      signingKey: createPrivateKey({
        format: 'jwk',
        key: {
          kty: 'EC',
          crv: 'P-256',
          d: secret.toString('base64url'),
          x: point.subarray(1, 33).toString('base64url'),
          y: point.subarray(33).toString('base64url'),
        },
      }),
    };
  } catch {
    return null;
  }
}

/** A chave que o navegador usa para se inscrever; `null` = desligado no servidor. */
export function webPushPublicKey(env: NodeJS.ProcessEnv = process.env): string | null {
  return parseWebPushKey(env.WEB_PUSH_PRIVATE_KEY)?.publicKey ?? null;
}

/** Cifra o aviso para UM navegador (`aes128gcm`). `fixed` existe para o vetor da RFC. */
export function encryptForBrowser(
  text: string,
  keys: Pick<BrowserSubscription, 'p256dh' | 'auth'>,
  fixed?: { salt: Buffer; privateKey: Buffer },
): Buffer {
  const browserKey = Buffer.from(keys.p256dh, 'base64url');
  const ecdh = createECDH('prime256v1');
  if (fixed) ecdh.setPrivateKey(fixed.privateKey);
  else ecdh.generateKeys();
  const serverKey = ecdh.getPublicKey();
  const salt = fixed?.salt ?? randomBytes(16);

  const derive = (secret: Buffer, saltBytes: Buffer, info: Buffer, length: number) =>
    Buffer.from(hkdfSync('sha256', secret, saltBytes, info, length));

  const inputKey = derive(
    ecdh.computeSecret(browserKey),
    Buffer.from(keys.auth, 'base64url'),
    Buffer.concat([Buffer.from('WebPush: info\0'), browserKey, serverKey]),
    32,
  );
  const contentKey = derive(inputKey, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
  const nonce = derive(inputKey, salt, Buffer.from('Content-Encoding: nonce\0'), 12);

  const header = Buffer.alloc(5);
  header.writeUInt32BE(RECORD_SIZE, 0);
  header.writeUInt8(serverKey.length, 4);

  const cipher = createCipheriv('aes-128-gcm', contentKey, nonce);

  return Buffer.concat([
    salt,
    header,
    serverKey,
    // O byte 2 marca o último (e único) registro.
    cipher.update(Buffer.concat([Buffer.from(text), Buffer.from([2])])),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
}

function authorization(key: WebPushKey, endpoint: string, contact: string | undefined, nowMs: number): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const unsigned = `${encode({ typ: 'JWT', alg: 'ES256' })}.${encode({
    aud: new URL(endpoint).origin,
    exp: Math.floor(nowMs / 1000) + TOKEN_SECONDS,
    // A Apple recusa contato em localhost.
    sub: contact?.startsWith('https://') ? new URL(contact).origin : 'mailto:contato@koveno.invalid',
  })}`;
  const signature = createSign('SHA256')
    .update(unsigned)
    .sign({ key: key.signingKey, dsaEncoding: 'ieee-p1363' }, 'base64url');

  return `vapid t=${unsigned}.${signature}, k=${key.publicKey}`;
}

/** Envia UM aviso a UM navegador. */
export async function sendWebPush(
  input: { subscription: BrowserSubscription; payload: BrowserPushPayload },
  deps: Deps = {},
): Promise<PushOutcome> {
  const env = deps.env ?? process.env;
  const key = parseWebPushKey(env.WEB_PUSH_PRIVATE_KEY);
  if (!key) return { status: 'RETRY', reason: 'WEB_PUSH_PRIVATE_KEY ausente ou inválida' };
  const { subscription, payload } = input;
  if (!isBrowserSubscription(subscription)) return { status: 'UNREGISTERED' };

  try {
    const response = await (deps.fetch ?? fetch)(subscription.endpoint, {
      method: 'POST',
      headers: {
        authorization: authorization(key, subscription.endpoint, env.APP_URL, (deps.now ?? Date.now)()),
        'content-type': 'application/octet-stream',
        'content-encoding': 'aes128gcm',
        ttl: String(TTL_SECONDS),
        urgency: 'high',
      },
      body: new Uint8Array(encryptForBrowser(JSON.stringify(payload), subscription)),
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    await response.body?.cancel();

    if (response.ok) return { status: 'SENT' };
    const reason = `HTTP_${response.status}`;
    if (response.status === 404 || response.status === 410) return { status: 'UNREGISTERED' };
    if (response.status === 429 || response.status >= 500) return { status: 'RETRY', reason };

    // 401/403 também caem aqui: é o navegador inscrito com uma chave antiga, e ele se
    // inscreve de novo sozinho na próxima visita.
    return { status: 'REJECTED', reason };
  } catch (error) {
    return { status: 'RETRY', reason: error instanceof Error ? error.name : 'erro desconhecido' };
  }
}
