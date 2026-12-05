/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Opções da missão e "pronta para resgatar" (FASE 179 · ADR-629)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  TRÊS NÚMEROS PARA A MESMA PERGUNTA (defeito real, achado nesta fase)
 *  ─────────────────────────────────────────────────────────────────────────────
 *  "Quantas missões esperam resgate?" tinha três respostas: o painel contava TODA
 *  linha `COMPLETED` (inclusive a diária de ontem e a missão excluída), o sino da
 *  F178 filtrava missão ativa e visível, e Conquistas só oferecia o resgate da
 *  janela CORRENTE — porque `claimMission` procura o progresso pela chave de período
 *  de agora. O painel dizia "1 recompensa para resgatar" e Conquistas não tinha
 *  botão. A regra abaixo é a única: concluída, da missão ativa e visível, e da
 *  janela em que o resgate ainda é possível.
 */
import type { TaskProgressStatus } from '@/domain/gamification/types';
import { taskPeriodKey, type TaskSchedule } from '@/domain/gamification/task-rules';
import { pluralPt } from '@/domain/shared/text-rules';

export interface ClaimableCandidate {
  status: TaskProgressStatus;
  /** Nula em linha antiga: `claimMission` procura pela chave de agora, então nunca casa. */
  periodKey: string | null;
  schedule: TaskSchedule;
  isActive: boolean;
  isVisible: boolean;
  deleted: boolean;
}

/** O resgate desta linha é possível AGORA? É o mesmo teste que `claimMission` faz. */
export function isClaimableNow(candidate: ClaimableCandidate, now: Date, timeZone: string): boolean {
  if (candidate.status !== 'COMPLETED') return false;
  if (candidate.deleted || !candidate.isActive || !candidate.isVisible) return false;
  return candidate.periodKey === taskPeriodKey(candidate.schedule, now, timeZone);
}

/**
 * O lembrete do topo do painel: "2 missões prontas para resgatar". `null` com zero —
 * aviso que diz "0 prontas" ensina a ignorar o lugar em que ele aparece.
 */
export function claimReminderTitle(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  return `${pluralPt(count, 'missão pronta', 'missões prontas')} para resgatar`;
}

// ───────────────────────────────────────────────────────────────────────────────
//  Opções gravadas em `task_definitions.metadata` (sem migração)
// ───────────────────────────────────────────────────────────────────────────────
export interface MissionOptions {
  /**
   * Resgatar sozinha ao concluir. O resgate explícito é o PADRÃO (o momento da
   * recompensa — ver `mission-list.tsx`); a opção existe para a missão que é só um
   * marco ("inscrição confirmada") e que ninguém precisa resgatar à mão.
   */
  autoClaim: boolean;
}

export const DEFAULT_MISSION_OPTIONS: MissionOptions = { autoClaim: false };

export function parseMissionOptions(metadata: unknown): MissionOptions {
  const record = metadata && typeof metadata === 'object' ? (metadata as Record<string, unknown>) : {};
  return { autoClaim: record.autoClaim === true };
}

/**
 * Grava as opções SEM apagar o resto do `metadata` — a coluna é de vários donos, e
 * regravar o objeto inteiro apagaria em silêncio o que outra fase pôs ali.
 */
export function mergeMissionOptions(metadata: unknown, options: MissionOptions): Record<string, unknown> {
  const record = metadata && typeof metadata === 'object' ? { ...(metadata as Record<string, unknown>) } : {};
  if (options.autoClaim) record.autoClaim = true;
  else delete record.autoClaim;
  return record;
}
