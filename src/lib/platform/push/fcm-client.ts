/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  INFRAESTRUTURA — Firebase Cloud Messaging (API HTTP v1)
 *
 *  Duas chamadas HTTP: trocar a conta de serviço por um token de acesso (JWT RS256) e
 *  enviar a mensagem. O SDK de administração traria dezenas de pacotes para isso.
 *
 *  Os endereços são FIXOS aqui: o `token_uri` que vem no arquivo da conta de serviço é
 *  ignorado, para que a configuração não possa mandar a assinatura para outro lugar.
 *
 *  Sem `FIREBASE_SERVICE_ACCOUNT`, as notificações ficam desligadas e nada sai do
 *  processo.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { createSign } from 'node:crypto';

import { PUSH_ANDROID_CHANNEL, type PushContent } from '@/domain/communication/push-rules';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const TIMEOUT_MS = 10_000;

export interface FirebaseAccount {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

export type PushOutcome =
  | { status: 'SENT' }
  /** O app foi desinstalado ou deixou de aceitar avisos: o aparelho sai da lista. */
  | { status: 'UNREGISTERED' }
  /** Instabilidade ou cota: vale tentar de novo na próxima passada. */
  | { status: 'RETRY'; reason: string }
  /** Recusa definitiva desta mensagem: repetir daria no mesmo. */
  | { status: 'REJECTED'; reason: string };

/** A credencial não vale: nenhum envio daria certo, e quem opera precisa saber. */
export class PushCredentialError extends Error {}

interface Deps {
  env?: NodeJS.ProcessEnv;
  fetch?: typeof fetch;
  now?: () => number;
}

/** O JSON da conta de serviço, em base64 (uma linha, cabe no `.env`) ou cru. */
export function parseFirebaseAccount(raw: string | undefined): FirebaseAccount | null {
  const value = raw?.trim();
  if (!value) return null;

  try {
    const json = value.startsWith('{') ? value : Buffer.from(value, 'base64').toString('utf8');
    const data = JSON.parse(json) as Record<string, unknown>;
    const { project_id: projectId, client_email: clientEmail, private_key: privateKey } = data;
    if (typeof projectId !== 'string' || !/^[a-z0-9-]+$/.test(projectId)) return null;
    if (typeof clientEmail !== 'string' || typeof privateKey !== 'string') return null;

    return { projectId, clientEmail, privateKey };
  } catch {
    return null;
  }
}

export function isPushConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return parseFirebaseAccount(env.FIREBASE_SERVICE_ACCOUNT) !== null;
}

let cached: { clientEmail: string; token: string; expiresAt: number } | null = null;

export function resetPushToken(): void {
  cached = null;
}

async function accessToken(account: FirebaseAccount, doFetch: typeof fetch, nowMs: number): Promise<string> {
  if (cached && cached.clientEmail === account.clientEmail && cached.expiresAt > nowMs) return cached.token;

  const issuedAt = Math.floor(nowMs / 1000);
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const unsigned = `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode({
    iss: account.clientEmail,
    scope: SCOPE,
    aud: TOKEN_URL,
    iat: issuedAt,
    exp: issuedAt + 3600,
  })}`;

  let signature: string;
  try {
    signature = createSign('RSA-SHA256').update(unsigned).sign(account.privateKey, 'base64url');
  } catch {
    // A mensagem original pode citar a chave.
    throw new PushCredentialError('a chave privada de FIREBASE_SERVICE_ACCOUNT é inválida');
  }

  const response = await doFetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${signature}`,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (response.status >= 400 && response.status < 500 && response.status !== 429) {
    throw new PushCredentialError(`o Google recusou a conta de serviço (HTTP ${response.status})`);
  }
  if (!response.ok) throw new Error(`token do Google indisponível (HTTP ${response.status})`);

  const body = (await response.json()) as { access_token?: string; expires_in?: number };
  if (!body.access_token) throw new Error('token do Google sem conteúdo');

  cached = {
    clientEmail: account.clientEmail,
    token: body.access_token,
    // Um minuto antes de vencer, para não usar um token que morre no caminho.
    expiresAt: nowMs + ((body.expires_in ?? 3600) - 60) * 1000,
  };

  return cached.token;
}

/** Envia UM aviso a UM aparelho. Só lança quando a credencial não serve. */
export async function sendPush(
  input: { installationId: string; tenantId: string; content: PushContent },
  deps: Deps = {},
): Promise<PushOutcome> {
  const account = parseFirebaseAccount((deps.env ?? process.env).FIREBASE_SERVICE_ACCOUNT);
  if (!account) throw new PushCredentialError('FIREBASE_SERVICE_ACCOUNT ausente ou inválido');

  const doFetch = deps.fetch ?? fetch;
  const nowMs = (deps.now ?? Date.now)();

  try {
    const bearer = await accessToken(account, doFetch, nowMs);
    const response = await doFetch(`https://fcm.googleapis.com/v1/projects/${account.projectId}/messages:send`, {
      method: 'POST',
      headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        message: {
          fid: input.installationId,
          notification: { title: input.content.title, body: input.content.body },
          // O id da instituição é opaco; o nome e o endereço dela não saem daqui.
          data: { kind: input.content.kind, tenantId: input.tenantId },
          android: {
            priority: 'HIGH',
            ttl: '86400s',
            notification: { channel_id: PUSH_ANDROID_CHANNEL },
          },
          apns: { payload: { aps: { sound: 'default' } } },
        },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    if (response.ok) {
      await response.body?.cancel();
      return { status: 'SENT' };
    }

    const failure = (await response.json().catch(() => null)) as {
      error?: { details?: { errorCode?: string }[] };
    } | null;
    const code = failure?.error?.details?.find((detail) => detail.errorCode)?.errorCode ?? `HTTP_${response.status}`;

    // `SENDER_ID_MISMATCH` é 403, mas fala do APARELHO (registrado em outro projeto).
    if (code === 'UNREGISTERED' || code === 'SENDER_ID_MISMATCH') return { status: 'UNREGISTERED' };
    if (response.status === 401 || response.status === 403) {
      cached = null;
      throw new PushCredentialError(`o Firebase recusou a credencial (${code})`);
    }
    if (response.status === 429 || response.status >= 500) return { status: 'RETRY', reason: code };

    return { status: 'REJECTED', reason: code };
  } catch (error) {
    if (error instanceof PushCredentialError) throw error;

    return { status: 'RETRY', reason: error instanceof Error ? error.name : 'erro desconhecido' };
  }
}
