/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  APLICAÇÃO — O que é novo no sino vira aviso no celular ou no navegador
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE UMA ROTINA, E NÃO UM ENVIO EM CADA FLUXO
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O sino não tem tabela: ele LÊ os fatos onde eles nascem (FASE 176). Disparar o aviso
 *  em cada fluxo criaria a lista paralela que aquela fase evitou, e o primeiro fluxo novo
 *  que esquecesse do disparo ficaria mudo no celular. A rotina usa a MESMA leitura do
 *  sino: o que aparece lá chega aqui, com até dois minutos de atraso.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  COMO NÃO REPETIR NEM PERDER
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Cada par aparelho + fato é gravado em `push_deliveries` ANTES do envio, e só quem
 *  conseguiu inserir envia. Se o envio falha por instabilidade, a linha sai e a próxima
 *  passada tenta de novo. Se o processo morre no meio, o aviso se perde: melhor faltar um
 *  (o sino ainda o mostra) do que tocar duas vezes.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  DOIS CANAIS, UM TOQUE SÓ
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Quem recebe no app não recebe também no navegador. E a credencial do Firebase recusada
 *  não cala quem só usa o site: a passada termina, e só então a rotina sai como FALHOU.
 *
 *  Primeiro uma consulta barata por instituição acha QUEM teve fato recente; o sino
 *  completo só é lido para essas pessoas.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { DECIDED_SUBMISSION_STATUSES } from '@/domain/communication/notification-bell-rules';
import {
  PUSH_DELIVERY_RETENTION_MS,
  PUSH_WINDOW_MS,
  browserPayload,
  pushContent,
  pushableItems,
} from '@/domain/communication/push-rules';
import { readNotificationFeed } from '@/lib/communication/notification-feed-service';
import { adminPrisma } from '@/lib/db/admin-client';
import { errorMessage } from '@/lib/db/prisma-errors';
import { withTenant } from '@/lib/db/tenant-client';
import { logger } from '@/lib/observability/logger';
import { incCounter } from '@/lib/observability/metrics';
import {
  PushCredentialError,
  isPushConfigured,
  sendPush,
  type PushOutcome,
} from '@/lib/platform/push/fcm-client';
import { sendWebPush, webPushPublicKey } from '@/lib/platform/push/web-push-client';

/** Pessoas tratadas ao mesmo tempo: cabe no pool do worker sem tomar o lugar dos e-mails. */
const PARALLEL_PEOPLE = 5;

export interface PushSweepResult {
  tenants: number;
  /** Notificações aceitas pelo serviço de entrega. */
  sent: number;
  /** Aparelhos que não existem mais. */
  removed: number;
  failures: number;
}

interface Device {
  id: string;
  userId: string;
  installationId: string;
  platform: string;
  webEndpoint: string | null;
  webP256dh: string | null;
  webAuth: string | null;
  createdAt: Date;
}

interface Senders {
  app: typeof sendPush;
  web: typeof sendWebPush;
  /** Preenchido quando o Firebase recusa a credencial: os próximos celulares esperam. */
  appDown: PushCredentialError | null;
}

const isWeb = (device: Device) => device.platform === 'web';

/** Pelo menos um canal de envio configurado neste processo. */
export const isAnyPushConfigured = () => isPushConfigured() || webPushPublicKey() !== null;

async function peopleWithRecentFacts(tenantId: string, userIds: string[], since: Date): Promise<string[]> {
  return withTenant(tenantId, async (tx) => {
    const userId = { in: userIds };
    const select = { userId: true } as const;

    const messages = await tx.participantMessage.findMany({
      where: { tenantId, userId, direction: 'OUTBOUND', sentAt: { gte: since } },
      distinct: ['userId'],
      select,
    });
    const cards = await tx.userCard.findMany({
      where: { tenantId, userId, grantedAt: { gte: since } },
      distinct: ['userId'],
      select,
    });
    const certificates = await tx.certificate.findMany({
      where: { tenantId, userId, status: 'ISSUED', issuedAt: { gte: since } },
      distinct: ['userId'],
      select,
    });
    const missions = await tx.userTaskProgress.findMany({
      where: { tenantId, userId, status: 'COMPLETED', completedAt: { gte: since } },
      distinct: ['userId'],
      select,
    });
    const decisions = await tx.submission.findMany({
      where: {
        tenantId,
        submittedById: { in: userIds },
        status: { in: [...DECIDED_SUBMISSION_STATUSES] },
        decisionAt: { gte: since },
      },
      distinct: ['submittedById'],
      select: { submittedById: true },
    });

    return [
      ...new Set(
        [
          ...[...messages, ...cards, ...certificates, ...missions].map((row) => row.userId),
          ...decisions.map((row) => row.submittedById),
        ].filter((id): id is string => id !== null),
      ),
    ];
  });
}

async function notifyPerson(
  input: { tenantId: string; tenantSlug: string; userId: string; devices: Device[]; now: Date },
  senders: Senders,
  result: PushSweepResult,
): Promise<void> {
  const feed = await readNotificationFeed({ tenantId: input.tenantId, userId: input.userId, now: input.now });
  if (!feed.ok) {
    result.failures += 1;
    return;
  }

  for (const device of input.devices) {
    if (senders.appDown && !isWeb(device)) continue;

    const items = pushableItems(feed.items, { now: input.now, deviceSince: device.createdAt });
    if (items.length === 0) continue;

    const claimed = await adminPrisma.pushDelivery.createManyAndReturn({
      data: items.map((item) => ({ deviceId: device.id, factKey: item.id })),
      skipDuplicates: true,
      select: { factKey: true },
    });
    const keys = new Set(claimed.map((row) => row.factKey));
    const fresh = items.filter((item) => keys.has(item.id));
    const content = pushContent(fresh);
    if (!content) continue;

    const release = () =>
      adminPrisma.pushDelivery.deleteMany({ where: { deviceId: device.id, factKey: { in: [...keys] } } });

    try {
      const outcome: PushOutcome =
        device.webEndpoint && device.webP256dh && device.webAuth
          ? await senders.web({
              subscription: { endpoint: device.webEndpoint, p256dh: device.webP256dh, auth: device.webAuth },
              payload: browserPayload(content, fresh, input.tenantSlug),
            })
          : await senders.app({ installationId: device.installationId, tenantId: input.tenantId, content });
      incCounter('push_notifications_total', { status: outcome.status });

      if (outcome.status === 'SENT') {
        result.sent += 1;
      } else if (outcome.status === 'UNREGISTERED') {
        await adminPrisma.mobileDevice.deleteMany({ where: { id: device.id } });
        result.removed += 1;
      } else {
        result.failures += 1;
        if (outcome.status === 'RETRY') await release();
        logger.warn('[push] notificação não entregue', { status: outcome.status, reason: outcome.reason });
      }
    } catch (error) {
      await release();
      if (!(error instanceof PushCredentialError)) throw error;
      senders.appDown = error;
    }
  }
}

export async function runPushSweep(
  input: {
    now?: Date;
    /** Restringe a passada (teste e operação pontual). */
    userIds?: readonly string[];
    send?: typeof sendPush;
    sendWeb?: typeof sendWebPush;
  } = {},
): Promise<PushSweepResult> {
  const now = input.now ?? new Date();
  const senders: Senders = { app: input.send ?? sendPush, web: input.sendWeb ?? sendWebPush, appDown: null };
  const appOn = isPushConfigured();
  const webOn = webPushPublicKey() !== null;
  const result: PushSweepResult = { tenants: 0, sent: 0, removed: 0, failures: 0 };

  await adminPrisma.pushDelivery.deleteMany({
    where: { createdAt: { lt: new Date(now.getTime() - PUSH_DELIVERY_RETENTION_MS) } },
  });

  const registered: Device[] = await adminPrisma.mobileDevice.findMany({
    where: {
      session: { expiresAt: { gt: now } },
      ...(input.userIds ? { userId: { in: [...input.userIds] } } : {}),
    },
    select: {
      id: true,
      userId: true,
      installationId: true,
      platform: true,
      webEndpoint: true,
      webP256dh: true,
      webAuth: true,
      createdAt: true,
    },
  });
  const inApp = new Set(appOn ? registered.filter((device) => !isWeb(device)).map((device) => device.userId) : []);
  const devices = registered.filter((device) => (isWeb(device) ? webOn && !inApp.has(device.userId) : appOn));
  if (devices.length === 0) return result;

  const devicesOf = new Map<string, Device[]>();
  for (const device of devices) devicesOf.set(device.userId, [...(devicesOf.get(device.userId) ?? []), device]);

  const memberships = await adminPrisma.userTenantProfile.findMany({
    where: {
      userId: { in: [...devicesOf.keys()] },
      status: 'ACTIVE',
      deletedAt: null,
      tenant: { status: 'ACTIVE', deletedAt: null },
    },
    select: { userId: true, tenantId: true, tenant: { select: { slug: true } } },
  });
  const peopleOf = new Map<string, { tenantSlug: string; userIds: string[] }>();
  for (const row of memberships) {
    const entry = peopleOf.get(row.tenantId) ?? { tenantSlug: row.tenant.slug, userIds: [] };
    entry.userIds.push(row.userId);
    peopleOf.set(row.tenantId, entry);
  }

  for (const [tenantId, { tenantSlug, userIds }] of peopleOf) {
    result.tenants += 1;

    try {
      const people = await peopleWithRecentFacts(tenantId, userIds, new Date(now.getTime() - PUSH_WINDOW_MS));

      for (let start = 0; start < people.length; start += PARALLEL_PEOPLE) {
        const outcomes = await Promise.allSettled(
          people
            .slice(start, start + PARALLEL_PEOPLE)
            .map((userId) =>
              notifyPerson(
                { tenantId, tenantSlug, userId, devices: devicesOf.get(userId) ?? [], now },
                senders,
                result,
              ),
            ),
        );
        for (const outcome of outcomes) if (outcome.status === 'rejected') throw outcome.reason;
      }
    } catch (error) {
      result.failures += 1;
      logger.error(`[push] falha na instituição ${tenantId}: ${errorMessage(error)}`);
    }
  }

  // Credencial recusada: a rotina sai como FALHOU no painel, com o motivo.
  if (senders.appDown) throw senders.appDown;

  return result;
}
