import type { TxClient } from '@/lib/db/tenant-client';
import { isClaimableNow } from '@/domain/gamification/mission-options-rules';

/**
 * As missões que esperam resgate AGORA (FASE 179 · ADR-629) — a fonte única do
 * painel, do sino e da contagem do perfil. Ver o cabeçalho de
 * `mission-options-rules.ts` para os três números que ela substitui.
 *
 * Lê as linhas `COMPLETED` da pessoa (poucas: cada uma é uma missão concluída e não
 * resgatada) e decide em memória pela chave de período, que depende do fuso.
 */
export interface ClaimableMission {
  progressId: string;
  taskDefinitionId: string;
  name: string;
  completedAt: Date | null;
}

export async function listClaimableMissions(
  tx: TxClient,
  input: { tenantId: string; userId: string; now?: Date },
): Promise<ClaimableMission[]> {
  const now = input.now ?? new Date();
  const [rows, tenant] = await Promise.all([
    tx.userTaskProgress.findMany({
      where: { tenantId: input.tenantId, userId: input.userId, status: 'COMPLETED' },
      orderBy: [{ completedAt: 'desc' }, { id: 'desc' }],
      take: 200,
      select: {
        id: true,
        status: true,
        periodKey: true,
        completedAt: true,
        taskDefinition: {
          select: {
            id: true,
            name: true,
            kind: true,
            repeatEveryHours: true,
            startsAt: true,
            endsAt: true,
            isActive: true,
            isVisible: true,
            deletedAt: true,
          },
        },
      },
    }),
    tx.tenant.findUnique({ where: { id: input.tenantId }, select: { timezone: true } }),
  ]);
  const timeZone = tenant?.timezone ?? 'UTC';

  return rows
    .filter((row) =>
      isClaimableNow(
        {
          status: row.status,
          periodKey: row.periodKey,
          schedule: {
            kind: row.taskDefinition.kind,
            repeatEveryHours: row.taskDefinition.repeatEveryHours,
            startsAt: row.taskDefinition.startsAt,
            endsAt: row.taskDefinition.endsAt,
          },
          isActive: row.taskDefinition.isActive,
          isVisible: row.taskDefinition.isVisible,
          deleted: row.taskDefinition.deletedAt !== null,
        },
        now,
        timeZone,
      ),
    )
    .map((row) => ({
      progressId: row.id,
      taskDefinitionId: row.taskDefinition.id,
      name: row.taskDefinition.name,
      completedAt: row.completedAt,
    }));
}
