/**
 * O momento do evento e a coerência do período (FASE 172 · ADR-605, ADR-606)
 *
 * O status é escolhido à mão e fica para trás: evento de ontem costuma continuar "Inscrições
 * abertas". Por isso o momento combina os dois — o status decide o que a data não sabe (rascunho,
 * cancelado, encerrado antes da hora) e a data decide o resto, no DIA do fuso do evento: às 7h do
 * primeiro dia a equipe já está no balcão, mesmo que a abertura seja às 9h.
 */
import { instantToZonedWallTime } from '@/domain/events/scheduling-rules';
import type { EventAreaGroup } from '@/domain/events/event-areas';

export type EventMoment = 'DRAFT' | 'BEFORE' | 'DURING' | 'AFTER' | 'CANCELED';

const dayIn = (instant: Date, timeZone: string) => instantToZonedWallTime(instant, timeZone).slice(0, 10);

export function eventMoment(input: {
  status: string;
  startsAt: Date;
  endsAt: Date;
  timezone: string;
  now: Date;
}): EventMoment {
  if (input.status === 'CANCELED') return 'CANCELED';
  if (input.status === 'DRAFT') return 'DRAFT';
  if (input.status === 'FINISHED' || input.status === 'ARCHIVED') return 'AFTER';

  const today = dayIn(input.now, input.timezone);
  if (today > dayIn(input.endsAt, input.timezone)) return 'AFTER';
  if (input.status === 'IN_PROGRESS') return 'DURING';
  return today < dayIn(input.startsAt, input.timezone) ? 'BEFORE' : 'DURING';
}

/** A ordem das áreas por momento. Todas aparecem sempre: o momento muda a ordem, não o acesso. */
export const AREA_GROUP_ORDER: Readonly<Record<EventMoment, readonly EventAreaGroup[]>> = {
  DRAFT: ['CONFIGURAR', 'VITRINE', 'OPERAR', 'RESULTADO'],
  BEFORE: ['CONFIGURAR', 'VITRINE', 'OPERAR', 'RESULTADO'],
  DURING: ['OPERAR', 'CONFIGURAR', 'VITRINE', 'RESULTADO'],
  AFTER: ['RESULTADO', 'OPERAR', 'VITRINE', 'CONFIGURAR'],
  CANCELED: ['OPERAR', 'CONFIGURAR', 'VITRINE', 'RESULTADO'],
};

export function orderGroupsForMoment<T extends { group: EventAreaGroup }>(
  groups: readonly T[],
  moment: EventMoment,
): T[] {
  const order = AREA_GROUP_ORDER[moment];
  return [...groups].sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
}

/** O que a seção de pendências pergunta em cada momento. */
export const MOMENT_HEADING: Readonly<Record<EventMoment, { title: string; description: string }>> = {
  DRAFT: {
    title: 'O que falta para este evento ficar pronto',
    description: 'Pendências que atrapalham o fluxo, com o caminho para resolver cada uma.',
  },
  BEFORE: {
    title: 'O que falta para este evento ficar pronto',
    description: 'Pendências que atrapalham o fluxo, com o caminho para resolver cada uma.',
  },
  DURING: {
    title: 'O que precisa de atenção agora',
    description: 'O evento está acontecendo: o que resolver hoje e os atalhos da equipe.',
  },
  AFTER: {
    title: 'O que falta para encerrar',
    description: 'O evento terminou: o que ainda deve a quem participou.',
  },
  CANCELED: {
    title: 'Evento cancelado',
    description: 'Só aparece aqui o que ainda precisa de resposta.',
  },
};

/** Áreas em destaque no momento (ids do catálogo). Vazio quando as pendências já bastam. */
export const MOMENT_SHORTCUTS: Readonly<Record<EventMoment, readonly string[]>> = {
  DRAFT: [],
  BEFORE: [],
  DURING: ['participantes', 'crachas', 'confirmacoes', 'demandas'],
  AFTER: ['participantes', 'certificados', 'pesquisa', 'financeiro'],
  CANCELED: [],
};

/** O guia de partida serve a quem ainda está partindo. */
export function showsLaunchPath(moment: EventMoment, path: { completed: number; total: number }): boolean {
  return (moment === 'DRAFT' || moment === 'BEFORE') && path.completed < path.total;
}

/** Quando os 4 passos de partida terminam antes do início do evento, celebra a entrada no ar. */
export function showsEventLiveBanner(moment: EventMoment, path: { completed: number; total: number }): boolean {
  return moment === 'BEFORE' && path.total > 0 && path.completed >= path.total;
}

// ─── Período do evento × atividades ──────────────────────────────────────────────────
export interface Period {
  startsAt: Date;
  endsAt: Date;
}

/**
 * Comparado por MINUTO: o formulário não tem segundos, e salvar sem mudar nada cortaria até 59 s do
 * fim do evento — o bastante para acusar uma atividade que termina junto com ele.
 */
const minute = (date: Date) => Math.floor(date.getTime() / 60_000);

export function fitsPeriod(activity: Period, event: Period): boolean {
  return minute(activity.startsAt) >= minute(event.startsAt) && minute(activity.endsAt) <= minute(event.endsAt);
}

/**
 * Atividades que a mudança DEIXARIA de fora. As que já estavam fora não contam: cobrá-las
 * impediria justamente a correção do período que as trouxe até aqui.
 */
export function activitiesLeftOutside<T extends Period>(
  activities: readonly T[],
  before: Period,
  after: Period,
): T[] {
  return activities.filter((activity) => fitsPeriod(activity, before) && !fitsPeriod(activity, after));
}

const MAX_LISTED = 5;

export function periodConflictMessage(titles: readonly string[]): string {
  const listed = titles.slice(0, MAX_LISTED).map((title) => `"${title}"`).join(', ');
  const rest = titles.length > MAX_LISTED ? ` e mais ${titles.length - MAX_LISTED}` : '';
  return titles.length === 1
    ? `A atividade ${listed} ficaria fora do novo período. Mude o horário dela na Programação antes.`
    : `${titles.length} atividades ficariam fora do novo período: ${listed}${rest}. Mude os horários delas na Programação antes.`;
}

// ─── Contagem ────────────────────────────────────────────────────────────────────────
/** Situações que ocupam lugar no evento: cancelada e lista de espera não ocupam. */
export const SEAT_HOLDING_STATUSES = ['PENDING', 'CONFIRMED', 'ATTENDED'] as const;

/**
 * Quantas inscrições o evento tem — o número que cabeçalho, cartão e lista mostram (ADR-604).
 * O contador e as linhas divergem só em dado antigo, de inscrição em atividade sem a do evento.
 */
export function eventRegistrationTotal(input: { confirmedCount: number; seatRows: number }): number {
  return Math.max(0, input.confirmedCount, input.seatRows);
}
