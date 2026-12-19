'use server';

/**
 * Avisos no navegador (Web Push). O dono sai sempre da sessão conferida no banco; o
 * navegador só manda o próprio endereço de entrega.
 */
import { z } from 'zod';

import type { BrowserAlertStatus } from '@/domain/communication/push-rules';
import { getAuthenticatedSession } from '@/lib/auth/session';
import { errorMessage } from '@/lib/db/prisma-errors';
import { logger } from '@/lib/observability/logger';
import { readBrowserAlertStatus, registerBrowser, removeBrowser } from '@/lib/platform/push/device-service';

const endpointSchema = z.string().max(2048);
const subscriptionSchema = z.object({
  endpoint: endpointSchema,
  p256dh: z.string().max(128),
  auth: z.string().max(64),
});

export async function browserAlertStatusAction(endpoint: string | null): Promise<BrowserAlertStatus | null> {
  const parsed = endpointSchema.nullable().safeParse(endpoint);
  const session = await getAuthenticatedSession();
  if (!parsed.success || !session) return null;

  try {
    return await readBrowserAlertStatus({ userId: session.userId, endpoint: parsed.data });
  } catch (error) {
    logger.error(`[push] falha ao ler os avisos do navegador: ${errorMessage(error)}`);

    return null;
  }
}

export async function enableBrowserAlertsAction(subscription: unknown): Promise<{ ok: boolean }> {
  const parsed = subscriptionSchema.safeParse(subscription);
  const session = await getAuthenticatedSession();
  if (!parsed.success || !session) return { ok: false };

  try {
    return { ok: await registerBrowser({ ...session, subscription: parsed.data }) };
  } catch (error) {
    logger.error(`[push] falha ao registrar navegador: ${errorMessage(error)}`);

    return { ok: false };
  }
}

export async function disableBrowserAlertsAction(endpoint: string): Promise<{ ok: boolean }> {
  const parsed = endpointSchema.safeParse(endpoint);
  const session = await getAuthenticatedSession();
  if (!parsed.success || !session) return { ok: false };

  try {
    await removeBrowser({ userId: session.userId, endpoint: parsed.data });

    return { ok: true };
  } catch (error) {
    logger.error(`[push] falha ao remover navegador: ${errorMessage(error)}`);

    return { ok: false };
  }
}
