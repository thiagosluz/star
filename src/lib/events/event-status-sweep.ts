/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  APLICAÇÃO — A situação dos eventos acompanha o relógio (FASE 181)
 *
 *  A regra (só para a frente, só o que a data declara) é pura e mora em
 *  `event-status-schedule.ts`. Aqui fica o que depende do banco:
 *
 *    • cross-tenant como as outras varreduras: o `systemClient` lista as
 *      instituições ativas e cada uma é lida e escrita DENTRO de `withTenant` — a
 *      RLS continua sendo a última linha;
 *    • a escrita é CONDICIONAL à situação que a passada leu (`updateMany` com
 *      `status` no `where`): se a organização trocou a situação no meio da passada,
 *      a troca dela vence e a rotina conta zero linhas — resposta de negócio, não
 *      erro (invariante 5);
 *    • cada troca entra na trilha de auditoria sem autor (`userId` nulo) e com
 *      `origem: rotina`, na MESMA transação da troca: quem pergunta "quem encerrou o
 *      meu evento?" encontra a resposta;
 *    • depois do commit, as projeções públicas da instituição são invalidadas
 *      (o diretório de eventos passados lê a coluna).
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { systemClient, withTenant } from '@/lib/db/tenant-client';
import { errorMessage } from '@/lib/db/prisma-errors';
import { recordAudit } from '@/lib/admin/audit';
import { invalidatePublicEventCache } from '@/lib/cache/public-read-cache';
import { logger } from '@/lib/observability/logger';
import type { EventStatus } from '@/domain/events/event-rules';
import { CLOCK_DRIVEN_STATUSES, scheduledEventStatus } from '@/domain/events/event-status-schedule';

export interface EventStatusSweepResult {
  tenants: number;
  /** Eventos cuja situação gravada mudou nesta passada. */
  changed: number;
  /** Quantos foram para cada situação — o log da rotina conta isto. */
  byStatus: Partial<Record<EventStatus, number>>;
  /** Instituições cuja passada falhou (as outras seguem). */
  failures: number;
}

/** Teto por instituição numa passada: a rotina roda de 15 em 15 minutos. */
const SWEEP_BATCH = 500;

export async function runEventStatusSweep(
  input: {
    now?: Date;
    /** Restringe a passada (teste e operação pontual); sem ele, todas as ativas. */
    tenantIds?: readonly string[];
  } = {},
): Promise<EventStatusSweepResult> {
  const now = input.now ?? new Date();
  const result: EventStatusSweepResult = { tenants: 0, changed: 0, byStatus: {}, failures: 0 };

  const tenants = await systemClient().tenant.findMany({
    where: {
      status: 'ACTIVE',
      deletedAt: null,
      ...(input.tenantIds ? { id: { in: [...input.tenantIds] } } : {}),
    },
    select: { id: true },
  });

  for (const tenant of tenants) {
    result.tenants += 1;

    try {
      const changes = await withTenant(tenant.id, async (tx) => {
        const events = await tx.event.findMany({
          where: {
            tenantId: tenant.id,
            deletedAt: null,
            status: { in: [...CLOCK_DRIVEN_STATUSES] },
            /** Só quem tem algum marco já vencido pode ter o que avançar. */
            OR: [
              { startsAt: { lte: now } },
              { registrationOpensAt: { lte: now } },
              { registrationClosesAt: { lt: now } },
            ],
          },
          orderBy: { startsAt: 'asc' },
          take: SWEEP_BATCH,
          select: {
            id: true,
            slug: true,
            status: true,
            startsAt: true,
            endsAt: true,
            registrationOpensAt: true,
            registrationClosesAt: true,
          },
        });

        const applied: { id: string; slug: string; from: EventStatus; to: EventStatus }[] = [];

        for (const event of events) {
          const target = scheduledEventStatus({ ...event, status: event.status as EventStatus }, now);
          if (!target) continue;

          const updated = await tx.event.updateMany({
            where: { id: event.id, tenantId: tenant.id, status: event.status },
            data: { status: target },
          });
          if (updated.count === 0) continue;

          await recordAudit(
            {
              tenantId: tenant.id,
              userId: null,
              action: 'UPDATE',
              entityType: 'event',
              entityId: event.id,
              changes: { status: { from: event.status, to: target }, origem: { from: null, to: 'rotina' } },
            },
            tx,
          );
          applied.push({ id: event.id, slug: event.slug, from: event.status as EventStatus, to: target });
        }

        return applied;
      });

      for (const change of changes) {
        result.changed += 1;
        result.byStatus[change.to] = (result.byStatus[change.to] ?? 0) + 1;
      }

      if (changes.length > 0) {
        await invalidatePublicEventCache({ tenantId: tenant.id, includeDirectory: true }).catch((error) =>
          logger.warn(`[event-status] cache público não invalidado: ${errorMessage(error)}`),
        );
      }
    } catch (error) {
      result.failures += 1;
      logger.error(`[event-status] falha na instituição ${tenant.id}: ${errorMessage(error)}`);
    }
  }

  return result;
}
