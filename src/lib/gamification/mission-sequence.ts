import type { TxClient } from '@/lib/db/tenant-client';
import { PREREQUISITE_DONE_STATUSES } from '@/domain/gamification/mission-sequence-rules';

/**
 * As missões que a pessoa já concluiu (em qualquer janela), entre as que são
 * anteriores de alguma outra (FASE 180 · ADR-636). Uma consulta para a lista
 * inteira: quem avança o progresso e quem desenha a tela usam a MESMA leitura, e
 * por isso não podem discordar sobre o que está travado.
 */
export async function loadCompletedPrerequisites(
  tx: TxClient,
  input: { tenantId: string; userId: string; prerequisiteIds: readonly string[] },
): Promise<Set<string>> {
  const ids = [...new Set(input.prerequisiteIds)];
  if (ids.length === 0) return new Set();
  const rows = await tx.userTaskProgress.findMany({
    where: {
      tenantId: input.tenantId,
      userId: input.userId,
      taskDefinitionId: { in: ids },
      status: { in: [...PREREQUISITE_DONE_STATUSES] },
    },
    select: { taskDefinitionId: true },
    distinct: ['taskDefinitionId'],
  });
  return new Set(rows.map((row) => row.taskDefinitionId));
}
