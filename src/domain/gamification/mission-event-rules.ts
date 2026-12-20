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

export function withEventClosure(
  state: ProgressState,
  trigger: XpSourceKind,
  moment: EventMoment | null,
): ProgressState {
  if (state.status === 'CLAIMED' || state.status === 'COMPLETED') return state;
  return closesWithEvent(trigger, moment) ? { ...state, status: 'EXPIRED' } : state;
}
