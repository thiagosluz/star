/**
 * Os aparelhos que recebem notificação: celulares com o app e navegadores. Tabela de
 * PLATAFORMA: a pessoa é global e pode ter várias instituições no mesmo aparelho, então
 * quem alcança é só a conexão de plataforma.
 */
import { createHash } from 'node:crypto';

import {
  MAX_DEVICES_PER_USER,
  type BrowserAlertStatus,
  type PushPlatform,
} from '@/domain/communication/push-rules';
import { adminPrisma } from '@/lib/db/admin-client';
import { isPushConfigured } from '@/lib/platform/push/fcm-client';
import {
  isBrowserSubscription,
  webPushPublicKey,
  type BrowserSubscription,
} from '@/lib/platform/push/web-push-client';

/**
 * O ID de instalação é do APARELHO, não da pessoa: quando outra conta entra no mesmo celular, a
 * linha antiga sai — senão o aviso de uma pessoa tocaria no bolso da outra. Apagar e
 * recriar também zera `createdAt`, e a conta nova não recebe fato de antes dela.
 */
async function saveDevice(input: {
  userId: string;
  sessionId: string;
  installationId: string;
  platform: PushPlatform | 'web';
  web?: { webEndpoint: string; webP256dh: string; webAuth: string };
}): Promise<void> {
  const { userId, sessionId, installationId, platform, web } = input;

  await adminPrisma.$transaction(async (tx) => {
    // Dois registros do mesmo aparelho ao mesmo tempo entram em fila aqui.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`aparelho:${installationId}`}, 0))`;
    await tx.mobileDevice.deleteMany({ where: { installationId, userId: { not: userId } } });
    await tx.mobileDevice.upsert({
      where: { installationId },
      create: { userId, sessionId, installationId, platform, ...web },
      update: { sessionId, platform, ...web },
    });

    const extra = await tx.mobileDevice.findMany({
      where: { userId },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      skip: MAX_DEVICES_PER_USER,
      select: { id: true },
    });
    if (extra.length > 0) {
      await tx.mobileDevice.deleteMany({ where: { id: { in: extra.map((row) => row.id) } } });
    }
  });
}

/**
 * Registra (ou renova) o aparelho da sessão. Devolve `false` com as notificações
 * desligadas no servidor: sem envio, guardar o endereço do aparelho seria coletar à toa.
 */
export async function registerDevice(input: {
  userId: string;
  sessionId: string;
  installationId: string;
  platform: PushPlatform;
}): Promise<boolean> {
  if (!isPushConfigured()) return false;
  await saveDevice(input);

  return true;
}

/** Só o dono remove: o `userId` vem da sessão. Zero linhas também é resposta. */
export async function removeDevice(input: { userId: string; installationId: string }): Promise<boolean> {
  const result = await adminPrisma.mobileDevice.deleteMany({
    where: { installationId: input.installationId, userId: input.userId },
  });

  return result.count > 0;
}

const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const browserId = (endpoint: string) => `web-${digest(endpoint)}`;

export async function registerBrowser(input: {
  userId: string;
  sessionId: string;
  subscription: BrowserSubscription;
}): Promise<boolean> {
  const { userId, sessionId, subscription } = input;
  if (!webPushPublicKey() || !isBrowserSubscription(subscription)) return false;

  await saveDevice({
    userId,
    sessionId,
    installationId: browserId(subscription.endpoint),
    platform: 'web',
    web: {
      webEndpoint: subscription.endpoint,
      webP256dh: subscription.p256dh,
      webAuth: subscription.auth,
    },
  });

  return true;
}

export async function removeBrowser(input: { userId: string; endpoint: string }): Promise<boolean> {
  return removeDevice({ userId: input.userId, installationId: browserId(input.endpoint) });
}

/**
 * A situação deste navegador para quem está com a sessão aberta NELE. Se o registro é de
 * outra conta, ela não está mais aqui: a linha sai, e o aviso dela para de aparecer.
 */
export async function readBrowserAlertStatus(input: {
  userId: string;
  endpoint: string | null;
}): Promise<BrowserAlertStatus> {
  const { userId, endpoint } = input;
  const publicKey = webPushPublicKey();
  const person = digest(`avisos:${userId}`).slice(0, 16);

  if (endpoint) {
    await adminPrisma.mobileDevice.deleteMany({
      where: { installationId: browserId(endpoint), userId: { not: userId } },
    });
  }
  if (!publicKey) return { publicKey, person, on: false, appActive: false };

  const devices = await adminPrisma.mobileDevice.findMany({
    where: { userId, session: { expiresAt: { gt: new Date() } } },
    select: { installationId: true, platform: true },
  });

  return {
    publicKey,
    person,
    on: endpoint !== null && devices.some((device) => device.installationId === browserId(endpoint)),
    appActive: isPushConfigured() && devices.some((device) => device.platform !== 'web'),
  };
}
