/**
 * A missão e o evento dela: quando o fim do evento encerra a missão.
 *
 * Missão sem prazo próprio ficava "em aberto" para sempre depois do evento. Só encerram as
 * que pedem algo que acontece NO evento: certificado, pesquisa, parecer e resgate de outra
 * missão ainda podem vir depois, e dizer "encerrada" ali seria mentira.
 *
 * Como a expiração por prazo, isto é DERIVADO na leitura: presença lançada com atraso ainda
 * conclui a missão, e a concluída continua resgatável.
 */
import type { EventMoment } from '@/domain/events/event-moment-rules';

import type { ProgressState } from './task-rules';
import type { XpSourceKind } from './types';

const ONLY_AT_THE_EVENT: ReadonlySet<XpSourceKind> = new Set<XpSourceKind>([
  'CHECKIN',
  'ACTIVITY_ATTENDANCE',
  'MINI_COURSE_COMPLETION',
  'REGISTRATION_CONFIRMED',
  'SPONSOR_QR',
  'RAFFLE_WON',
]);

export function isEventOver(moment: EventMoment): boolean {
  return moment === 'AFTER' || moment === 'CANCELED';
}

/** `moment` nulo = missão da instituição, sem evento. */
export function closesWithEvent(trigger: XpSourceKind, moment: EventMoment | null): boolean {
  if (moment === 'CANCELED') return true;
  return moment === 'AFTER' && ONLY_AT_THE_EVENT.has(trigger);
}

/** O evento como a lista de missões o recebe (`MissionView.event`). */
export interface MissionEventRef {
  id: string;
  title: string;
  startsAt: Date;
  endsAt: Date;
  over: boolean;
}

export interface MissionEventGroup<T> {
  /** `null` = missões da instituição, sem evento. */
  event: MissionEventRef | null;
  over: boolean;
  missions: T[];
}

/**
 * Agrupa as missões por evento, na ordem em que interessam: os eventos que ainda não
 * acabaram (o que começa antes vem primeiro), depois as da instituição, e por fim os
 * eventos encerrados (o que acabou por último vem primeiro). Dentro de cada grupo fica a
 * ordem que a lista já tinha. É a mesma ordem do app.
 */
export function groupMissionsByEvent<T extends { event: MissionEventRef | null }>(
  missions: readonly T[],
): MissionEventGroup<T>[] {
  const byId = new Map<string | null, MissionEventGroup<T>>();
  for (const mission of missions) {
    const key = mission.event?.id ?? null;
    const group = byId.get(key);
    if (group) group.missions.push(mission);
    else byId.set(key, { event: mission.event, over: mission.event?.over ?? false, missions: [mission] });
  }

  const rank = (group: MissionEventGroup<T>) => (group.over ? 2 : group.event ? 0 : 1);
  return [...byId.values()].sort((a, b) => {
    const byRank = rank(a) - rank(b);
    if (byRank !== 0) return byRank;
    if (!a.event || !b.event) return 0;
    return a.over
      ? b.event.endsAt.getTime() - a.event.endsAt.getTime()
      : a.event.startsAt.getTime() - b.event.startsAt.getTime();
  });
}

export function withEventClosure(
  state: ProgressState,
  trigger: XpSourceKind,
  moment: EventMoment | null,
): ProgressState {
  if (state.status === 'CLAIMED' || state.status === 'COMPLETED') return state;
  return closesWithEvent(trigger, moment) ? { ...state, status: 'EXPIRED' } : state;
}
