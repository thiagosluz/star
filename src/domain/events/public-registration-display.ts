/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  O QUE A PÁGINA PÚBLICA DIZ SOBRE INSCRIÇÃO (FASE 182 · ADR-642)
 * ─────────────────────────────────────────────────────────────────────────────
 *  A página do evento falava três línguas ao mesmo tempo: o topo dizia "o evento
 *  já começou, inscrições encerradas", o bloco do meio dizia "as inscrições estão
 *  abertas" e cada atividade (já passada) oferecia "Inscrever-se". E a atividade
 *  aberta a todos, em que a pessoa entra pela inscrição no evento, também pedia
 *  inscrição própria — que o servidor recusa.
 *
 *  Tudo o que a vitrine diz sobre inscrição sai daqui, e daqui sai a partir da
 *  MESMA regra que o servidor aplica (`evaluateRegistrationWindow`): o botão só
 *  existe quando a inscrição seria aceita. Funções puras, sem relógio próprio —
 *  o `now` vem de quem desenha, o mesmo instante para a página inteira.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import type { ActivityStatus, EventStatus } from '@/domain/events/event-rules';
import { deriveEventStatus, evaluateRegistrationWindow } from '@/domain/events/event-rules';

export interface PublicRegistrationEvent {
  status: EventStatus;
  startsAt: Date;
  endsAt: Date;
  registrationOpensAt?: Date | null;
  registrationClosesAt?: Date | null;
}

export interface PublicRegistrationActivity {
  status: ActivityStatus;
  startsAt: Date;
  endsAt: Date;
  requiresRegistration: boolean;
  remainingSeats: number | null;
  waitlistEnabled: boolean;
}

/**
 * O que o cartão da atividade mostra no lugar do botão.
 *
 * - `register`: há inscrição possível agora — o link leva ao formulário.
 * - `included`: a atividade é aberta; quem se inscreve no evento já está nela.
 * - `closed`: não há o que fazer agora; o rótulo diz por quê.
 */
export type PublicActivityAction =
  | { kind: 'register'; label: 'Inscrever-se' | 'Entrar na espera' }
  | { kind: 'included'; label: 'Incluída na inscrição do evento' }
  | {
      kind: 'closed';
      label: 'Cancelada' | 'Encerrada' | 'Em andamento' | 'Inscrições encerradas' | 'Inscrições em breve' | 'Lotada';
    };

export function publicActivityAction(input: {
  event: PublicRegistrationEvent;
  activity: PublicRegistrationActivity;
  now: Date;
}): PublicActivityAction {
  const { event, activity, now } = input;
  const t = now.getTime();

  if (activity.status === 'CANCELED') return { kind: 'closed', label: 'Cancelada' };
  if (activity.status === 'COMPLETED' || t >= activity.endsAt.getTime()) {
    return { kind: 'closed', label: 'Encerrada' };
  }
  if (t >= activity.startsAt.getTime()) return { kind: 'closed', label: 'Em andamento' };

  /**
   * A atividade aberta não tem inscrição própria em NENHUM momento — nem com a
   * janela do evento aberta. Dizer "Inscrições encerradas" nela sugeriria que um
   * dia houve; o rótulo é o mesmo sempre.
   */
  if (!activity.requiresRegistration) return { kind: 'included', label: 'Incluída na inscrição do evento' };

  const window = evaluateRegistrationWindow({
    now,
    eventStartsAt: event.startsAt,
    eventEndsAt: event.endsAt,
    eventStatus: deriveEventStatus(event, now),
    registrationOpensAt: event.registrationOpensAt ?? null,
    registrationClosesAt: event.registrationClosesAt ?? null,
    activity: { startsAt: activity.startsAt, endsAt: activity.endsAt, status: activity.status },
  });
  if (!window.open) {
    return { kind: 'closed', label: window.reason === 'NOT_STARTED' ? 'Inscrições em breve' : 'Inscrições encerradas' };
  }

  if (activity.remainingSeats === 0) {
    return activity.waitlistEnabled ? { kind: 'register', label: 'Entrar na espera' } : { kind: 'closed', label: 'Lotada' };
  }
  return { kind: 'register', label: 'Inscrever-se' };
}

/**
 * A frase ÚNICA que explica o modelo de inscrição, desenhada no topo da
 * programação e no bloco de chamada à ação. Ela depende só do que a programação
 * tem — e é por isso que não contradiz um FAQ escrito à mão sobre "cada
 * atividade": o FAQ é texto do organizador; esta é a regra do sistema.
 *
 * `null` quando não há atividade (nada a explicar).
 */
export function programRegistrationSentence(
  activities: readonly Pick<PublicRegistrationActivity, 'requiresRegistration' | 'status'>[],
): string | null {
  const vivas = activities.filter((activity) => activity.status !== 'CANCELED');
  if (vivas.length === 0) return null;

  const proprias = vivas.filter((activity) => activity.requiresRegistration).length;
  if (proprias === 0) {
    return 'Uma inscrição só: quem se inscreve no evento já está em todas as atividades.';
  }
  if (proprias === vivas.length) {
    return '1. Inscreva-se no evento · 2. Escolha as atividades — cada uma tem inscrição e vagas próprias.';
  }
  return '1. Inscreva-se no evento · 2. Escolha os minicursos e oficinas com vaga. As atividades abertas já estão incluídas na inscrição do evento.';
}

/**
 * O estado da inscrição no EVENTO, para o bloco "Garanta sua vaga".
 *
 * É a mesma decisão que o topo da página desenha (`event-landing.tsx`): quando
 * ela diz "fechado", o bloco do meio não pode dizer "abertas" — o título que o
 * organizador escreveu para a fase de inscrições dá lugar ao motivo.
 */
export type PublicEventRegistrationState =
  | { open: true }
  | { open: false; title: string; detail: string };

export function publicEventRegistrationState(event: PublicRegistrationEvent, now: Date): PublicEventRegistrationState {
  const window = evaluateRegistrationWindow({
    now,
    eventStartsAt: event.startsAt,
    eventEndsAt: event.endsAt,
    eventStatus: deriveEventStatus(event, now),
    registrationOpensAt: event.registrationOpensAt ?? null,
    registrationClosesAt: event.registrationClosesAt ?? null,
  });
  if (window.open) return { open: true };
  if (window.reason === 'NOT_STARTED') {
    return { open: false, title: 'As inscrições ainda não abriram', detail: 'Veja a programação enquanto isso.' };
  }
  if (window.reason === 'EVENT_CANCELED') {
    return { open: false, title: 'Este evento foi cancelado', detail: 'Não há inscrições abertas.' };
  }
  /** O título já diz "encerradas": o detalhe diz só o porquê, sem repetir. */
  const porque =
    window.reason === 'EVENT_STARTED'
      ? 'O evento já começou.'
      : window.reason === 'EVENT_FINISHED'
        ? 'O evento já foi encerrado.'
        : 'O período de inscrições terminou.';
  return { open: false, title: 'Inscrições encerradas', detail: `${porque} Veja a programação.` };
}
