/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  APLICAÇÃO — O que é novo no sino vira notificação no celular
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
 *  Primeiro uma consulta barata por instituição acha QUEM teve fato recente; o sino
 *  completo só é lido para essas pessoas.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { DECIDED_SUBMISSION_STATUSES } from '@/domain/communication/notification-bell-rules';
import {
  PUSH_DELIVERY_RETENTION_MS,
  PUSH_WINDOW_MS,
  pushContent,
  pushableItems,
} from '@/domain/communication/push-rules';
import { readNotificationFeed } from '@/lib/communication/notification-feed-service';
import { adminPrisma } from '@/lib/db/admin-client';
import { errorMessage } from '@/lib/db/prisma-errors';
import { withTenant } from '@/lib/db/tenant-client';
import { logger } from '@/lib/observability/logger';
import { incCounter } from '@/lib/observability/metrics';
import { PushCredentialError, sendPush } from '@/lib/platform/push/fcm-client';

/** Pessoas tratadas ao mesmo tempo: cabe no pool do worker sem tomar o lugar dos e-mails. */
const PARALLEL_PEOPLE = 5;

export interface PushSweepResult {
  tenants: number;
  /** Notificações aceitas pelo Firebase. */
  sent: number;
  /** Aparelhos que não existem mais. */
  removed: number;
  failures: number;
}

type Device = { id: string; userId: string; installationId: string; createdAt: Date };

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
  input: { tenantId: string; userId: string; devices: Device[]; now: Date },
  send: typeof sendPush,
  result: PushSweepResult,
): Promise<void> {
  const feed = await readNotificationFeed({ tenantId: input.tenantId, userId: input.userId, now: input.now });
  if (!feed.ok) {
    result.failures += 1;
    return;
  }

  for (const device of input.devices) {
    const items = pushableItems(feed.items, { now: input.now, deviceSince: device.createdAt });
    if (items.length === 0) continue;

    const claimed = await adminPrisma.pushDelivery.createManyAndReturn({
      data: items.map((item) => ({ deviceId: device.id, factKey: item.id })),
      skipDuplicates: true,
      select: { factKey: true },
    });
    const keys = new Set(claimed.map((row) => row.factKey));
    const content = pushContent(items.filter((item) => keys.has(item.id)));
    if (!content) continue;

    const release = () =>
      adminPrisma.pushDelivery.deleteMany({ where: { deviceId: device.id, factKey: { in: [...keys] } } });

    try {
      const outcome = await send({ installationId: device.installationId, tenantId: input.tenantId, content });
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
      throw error;
    }
  }
}

export async function runPushSweep(
  input: {
    now?: Date;
    /** Restringe a passada (teste e operação pontual). */
    userIds?: readonly string[];
    send?: typeof sendPush;
  } = {},
): Promise<PushSweepResult> {
  const now = input.now ?? new Date();
  const send = input.send ?? sendPush;
  const result: PushSweepResult = { tenants: 0, sent: 0, removed: 0, failures: 0 };

  await adminPrisma.pushDelivery.deleteMany({
    where: { createdAt: { lt: new Date(now.getTime() - PUSH_DELIVERY_RETENTION_MS) } },
  });

  const devices: Device[] = await adminPrisma.mobileDevice.findMany({
    where: {
      session: { expiresAt: { gt: now } },
      ...(input.userIds ? { userId: { in: [...input.userIds] } } : {}),
    },
    select: { id: true, userId: true, installationId: true, createdAt: true },
  });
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
    select: { userId: true, tenantId: true },
  });
  const peopleOf = new Map<string, string[]>();
  for (const row of memberships) peopleOf.set(row.tenantId, [...(peopleOf.get(row.tenantId) ?? []), row.userId]);

  for (const [tenantId, userIds] of peopleOf) {
    result.tenants += 1;

    try {
      const people = await peopleWithRecentFacts(tenantId, userIds, new Date(now.getTime() - PUSH_WINDOW_MS));

      for (let start = 0; start < people.length; start += PARALLEL_PEOPLE) {
        const outcomes = await Promise.allSettled(
          people
            .slice(start, start + PARALLEL_PEOPLE)
            .map((userId) =>
              notifyPerson({ tenantId, userId, devices: devicesOf.get(userId) ?? [], now }, send, result),
            ),
        );
        for (const outcome of outcomes) if (outcome.status === 'rejected') throw outcome.reason;
      }
    } catch (error) {
      // Credencial recusada: nenhum outro envio daria certo. A rotina sai como FALHOU no painel.
      if (error instanceof PushCredentialError) throw error;

      result.failures += 1;
      logger.error(`[push] falha na instituição ${tenantId}: ${errorMessage(error)}`);
    }
  }

  return result;
}
