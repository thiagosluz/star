/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — O que o formulário de missão aceita (FASE 178 · ADR-626)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 *  O formulário mostrava todos os campos para todo gatilho, e o servidor gravava o
 *  que viesse. Três defeitos saíam daí, todos silenciosos:
 *
 *    • "Repetir a cada N horas" numa missão DIÁRIA trocava o dia pelo bloco de N
 *      horas (`periodKey` olha a repetição ANTES do tipo) — a missão deixava de ser
 *      diária sem que a tela dissesse;
 *    • um filtro de tipo de atividade escolhido e depois esquecido ao trocar o
 *      gatilho para "Check-in" ficava gravado, e o check-in não carrega tipo de
 *      atividade: a missão nunca avançava;
 *    • "Ajuste administrativo" era gatilho de missão — o participante não tem como
 *      provocá-lo.
 *
 *  A tela esconde o que não se aplica (CSS, funciona sem JavaScript); ESTA regra é a
 *  que garante, porque campo escondido continua sendo enviado.
 */
import type { TaskKind, XpSourceKind } from '@/domain/gamification/types';
import { MISSION_TRIGGER_KINDS } from '@/domain/gamification/gamification-facts';

/** Tipos cuja janela vem do calendário: repetir a cada N horas os desfiguraria. */
export const CALENDAR_TASK_KINDS: readonly TaskKind[] = ['DAILY', 'WEEKLY'];

export function missionRepeatApplies(kind: string): boolean {
  return !(CALENDAR_TASK_KINDS as readonly string[]).includes(kind);
}

/** Quais filtros da meta o fato carrega — só esses podem ser exigidos. */
export const MISSION_FILTER_TRIGGERS = {
  activityType: ['ACTIVITY_ATTENDANCE', 'MINI_COURSE_COMPLETION'],
  minutes: ['ACTIVITY_ATTENDANCE', 'MINI_COURSE_COMPLETION'],
  trackId: ['SUBMISSION_SUBMITTED', 'SUBMISSION_ACCEPTED', 'REVIEW_COMPLETED'],
} as const satisfies Record<string, readonly XpSourceKind[]>;

export type MissionFilter = keyof typeof MISSION_FILTER_TRIGGERS;

export function missionFilterApplies(filter: MissionFilter, trigger: string): boolean {
  return (MISSION_FILTER_TRIGGERS[filter] as readonly string[]).includes(trigger);
}

/**
 * O que cada tipo FAZ, dito para quem escolhe. "Única" e "Conquista" confundiam porque
 * se comportam igual — uma vez por pessoa (`periodKey` só distingue diária, semanal e
 * a repetição em horas). A dica diz isso em vez de inventar uma diferença.
 */
export const MISSION_KIND_HINTS: Readonly<Record<TaskKind, string>> = {
  ONE_OFF: 'Vale uma vez por pessoa.',
  ACHIEVEMENT: 'Também vale uma vez por pessoa; o nome serve para marcar um marco (ex.: 10 presenças).',
  DAILY: 'Recomeça todo dia, no fuso da instituição.',
  WEEKLY: 'Recomeça toda semana.',
  EVENT_LONG: 'Vale uma vez por pessoa; escolha o evento e a janela para valer só durante ele.',
};

export interface MissionFormInput {
  kind: string;
  trigger: string;
  /** O gatilho gravado hoje, na edição — o legado continua salvável. */
  currentTrigger: string | null;
  repeatEveryHours: number;
  activityType: string | null;
  minutes: number | null;
  trackId: string | null;
  startsAt: Date | null;
  endsAt: Date | null;
  /** Data digitada que não pôde ser lida (texto inválido). */
  invalidDates: ('startsAt' | 'endsAt')[];
}

export type MissionFormResult =
  | {
      ok: true;
      repeatEveryHours: number;
      target: { activityType: string | null; minutes: number | null; trackId: string | null };
    }
  | { ok: false; errors: { field: string; message: string }[] };

/**
 * Normaliza e valida o que o formulário mandou.
 *
 * O gatilho fora da lista é aceito SÓ quando é o que já estava gravado: a missão
 * antiga com "Ajuste administrativo" continua editável (nome, prêmio, ordem) sem que
 * o organizador seja obrigado a trocá-la — a lista do cockpit avisa que ela não
 * avança por ação de quem participa.
 */
export function normalizeMissionForm(input: MissionFormInput): MissionFormResult {
  const errors: { field: string; message: string }[] = [];

  const allowed =
    (MISSION_TRIGGER_KINDS as readonly string[]).includes(input.trigger) ||
    (input.currentTrigger !== null && input.trigger === input.currentTrigger);
  if (!allowed) errors.push({ field: 'trigger', message: 'Escolha um gatilho da lista.' });

  for (const field of input.invalidDates) {
    errors.push({ field, message: 'Data inválida.' });
  }
  if (input.startsAt && input.endsAt && input.endsAt.getTime() <= input.startsAt.getTime()) {
    errors.push({ field: 'endsAt', message: 'O fim da missão precisa ser depois do início.' });
  }

  if (errors.length > 0) return { ok: false, errors };

  return {
    ok: true,
    repeatEveryHours: missionRepeatApplies(input.kind) ? Math.max(0, input.repeatEveryHours) : 0,
    target: {
      activityType: missionFilterApplies('activityType', input.trigger) ? input.activityType : null,
      minutes: missionFilterApplies('minutes', input.trigger) ? input.minutes : null,
      trackId: missionFilterApplies('trackId', input.trigger) ? input.trackId : null,
    },
  };
}

/** A missão gravada com um gatilho que quem participa não consegue provocar. */
export function missionTriggerIsLegacy(trigger: string): boolean {
  return !(MISSION_TRIGGER_KINDS as readonly string[]).includes(trigger);
}
