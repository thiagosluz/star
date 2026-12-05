import type { TxClient } from '@/lib/db/tenant-client';
import { taskPeriodKey } from '@/domain/gamification/task-rules';
import { parseMissionOptions } from '@/domain/gamification/mission-options-rules';
import {
  isOneActionAway,
  rankCardOwnership,
  type CardOwnership,
  type MissionFunnelCounts,
} from '@/domain/gamification/engagement-rules';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  FUNIL DE ENGAJAMENTO (FASE 179 · ADR-631)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 *  Leitura para o organizador (`task:manage`), dentro da transação da página. Conta
 *  PESSOAS, não linhas de progresso — ver o cabeçalho de `engagement-rules.ts`.
 *
 *  As contagens saem de `groupBy` (uma linha por missão × pessoa × estado, não uma
 *  por janela), e "a uma ação" lê só as linhas `IN_PROGRESS` — que são o que ainda
 *  está em jogo, não o histórico.
 */
export interface MissionFunnelRow extends MissionFunnelCounts {
  id: string;
  name: string;
  autoClaim: boolean;
  /** Quem está a um passo de concluir, na janela corrente (nomes, até o limite). */
  oneActionAway: { userId: string; name: string }[];
  /** O total, mesmo quando a lista de nomes foi cortada. */
  oneActionAwayTotal: number;
}

export interface GamificationEngagement {
  missions: MissionFunnelRow[];
  cards: { most: CardOwnership[]; least: CardOwnership[]; total: number };
}

/** Nomes por missão: a tela é para agir (mandar um recado), não para exportar. */
export const ONE_ACTION_AWAY_NAMES_LIMIT = 10;

export async function readGamificationEngagement(
  tx: TxClient,
  input: { tenantId: string; now?: Date },
): Promise<GamificationEngagement> {
  const now = input.now ?? new Date();
  const { tenantId } = input;

  const [definitions, tenant, statusGroups, inProgress, templates, ownerGroups] = await Promise.all([
    tx.taskDefinition.findMany({
      where: { tenantId, deletedAt: null },
      orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
      select: {
        id: true,
        name: true,
        kind: true,
        repeatEveryHours: true,
        startsAt: true,
        endsAt: true,
        metadata: true,
      },
    }),
    tx.tenant.findUnique({ where: { id: tenantId }, select: { timezone: true } }),
    tx.userTaskProgress.groupBy({
      by: ['taskDefinitionId', 'userId', 'status'],
      where: { tenantId, status: { not: 'NOT_STARTED' } },
    }),
    tx.userTaskProgress.findMany({
      where: { tenantId, status: 'IN_PROGRESS' },
      select: {
        taskDefinitionId: true,
        userId: true,
        status: true,
        progress: true,
        target: true,
        periodKey: true,
        user: { select: { name: true } },
      },
      orderBy: [{ updatedAt: 'desc' }],
      take: 5000,
    }),
    tx.cardTemplate.findMany({
      where: { tenantId, deletedAt: null, isActive: true },
      select: { id: true, name: true },
    }),
    tx.userCard.groupBy({
      by: ['cardTemplateId', 'userId'],
      where: { tenantId, quantity: { gt: 0 } },
    }),
  ]);

  const timeZone = tenant?.timezone ?? 'UTC';

  /** Pessoa distinta por degrau: a mesma pessoa em 4 janelas diárias conta uma vez. */
  const started = new Map<string, Set<string>>();
  const completed = new Map<string, Set<string>>();
  const claimed = new Map<string, Set<string>>();
  const add = (map: Map<string, Set<string>>, key: string, userId: string) => {
    const set = map.get(key) ?? new Set<string>();
    set.add(userId);
    map.set(key, set);
  };
  for (const group of statusGroups) {
    add(started, group.taskDefinitionId, group.userId);
    if (group.status === 'COMPLETED' || group.status === 'CLAIMED') add(completed, group.taskDefinitionId, group.userId);
    if (group.status === 'CLAIMED') add(claimed, group.taskDefinitionId, group.userId);
  }

  const missions: MissionFunnelRow[] = definitions.map((definition) => {
    const currentKey = taskPeriodKey(
      {
        kind: definition.kind,
        repeatEveryHours: definition.repeatEveryHours,
        startsAt: definition.startsAt,
        endsAt: definition.endsAt,
      },
      now,
      timeZone,
    );
    /** Só a janela CORRENTE: o passo que faltava ontem numa diária já não vale. */
    const away = inProgress.filter(
      (row) => row.taskDefinitionId === definition.id && row.periodKey === currentKey && isOneActionAway(row),
    );

    return {
      id: definition.id,
      name: definition.name,
      autoClaim: parseMissionOptions(definition.metadata).autoClaim,
      started: started.get(definition.id)?.size ?? 0,
      completed: completed.get(definition.id)?.size ?? 0,
      claimed: claimed.get(definition.id)?.size ?? 0,
      oneActionAway: away
        .slice(0, ONE_ACTION_AWAY_NAMES_LIMIT)
        .map((row) => ({ userId: row.userId, name: row.user.name })),
      oneActionAwayTotal: away.length,
    };
  });

  /** Dono distinto por carta: a foil e a comum da mesma pessoa são uma pessoa. */
  const owners = new Map<string, Set<string>>();
  for (const group of ownerGroups) add(owners, group.cardTemplateId, group.userId);
  const ownership = templates.map((template) => ({
    id: template.id,
    name: template.name,
    owners: owners.get(template.id)?.size ?? 0,
  }));

  return { missions, cards: { ...rankCardOwnership(ownership), total: ownership.length } };
}
