/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — A situação do evento acompanha o relógio (FASE 181)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O PROBLEMA
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A situação gravada era escolhida à mão e ficava para trás: o evento de ontem
 *  continuava "Inscrições abertas" no banco. A página pública e a API já mostravam a
 *  situação DERIVADA (`deriveEventStatus`), mas tudo o que filtra pela coluna — o
 *  diretório de eventos passados, o contador "em andamento", o formulário de dados —
 *  via o que estava gravado. A rotina `event-status` grava a situação que o relógio
 *  já sabe.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A REGRA: SÓ PARA A FRENTE, E SÓ O QUE A DATA DECLARA
 *  ─────────────────────────────────────────────────────────────────────────────
 *  `deriveEventStatus` responde "qual seria a situação pelas datas"; gravar essa
 *  resposta às cegas desfaria decisões da organização:
 *
 *    • quem ENCERROU antes da data (FINISHED com o evento ainda no futuro) voltaria
 *      a "Em andamento";
 *    • quem FECHOU as inscrições antes do prazo voltaria a "Inscrições abertas";
 *    • quem ABRIU as inscrições antes da janela voltaria a "Publicado".
 *
 *  Por isso a rotina só AVANÇA na ordem do ciclo de vida, nunca recua. E abrir ou
 *  fechar inscrições só acontece quando a JANELA foi declarada: o evento publicado
 *  sem `registrationOpensAt` pode ser só vitrine, e abrir inscrições por conta
 *  própria seria decidir pela organização. Começar e terminar não precisam de
 *  declaração — todo evento tem início e fim.
 *
 *  Rascunho, cancelado e arquivado são decisões; o relógio não toca neles.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import type { EventStatus } from './event-rules';

/** A ordem do ciclo de vida que o relógio percorre. */
export const EVENT_STATUS_SEQUENCE = [
  'PUBLISHED',
  'REGISTRATION_OPEN',
  'REGISTRATION_CLOSED',
  'IN_PROGRESS',
  'FINISHED',
] as const satisfies readonly EventStatus[];

/** As situações que a rotina pode mover (FINISHED já é o fim da linha). */
export const CLOCK_DRIVEN_STATUSES = [
  'PUBLISHED',
  'REGISTRATION_OPEN',
  'REGISTRATION_CLOSED',
  'IN_PROGRESS',
] as const satisfies readonly EventStatus[];

function rank(status: EventStatus): number {
  return (EVENT_STATUS_SEQUENCE as readonly EventStatus[]).indexOf(status);
}

export interface EventClockInput {
  status: EventStatus;
  startsAt: Date;
  endsAt: Date;
  registrationOpensAt?: Date | null;
  registrationClosesAt?: Date | null;
}

/**
 * A situação que o relógio manda gravar AGORA — ou `null` quando não há nada a
 * fazer (já está certa, está à frente por decisão da organização, ou é uma
 * situação que o relógio não toca).
 */
export function scheduledEventStatus(event: EventClockInput, now: Date): EventStatus | null {
  const current = rank(event.status);
  if (current < 0 || event.status === 'FINISHED') return null;

  const t = now.getTime();
  let target: EventStatus | null = null;

  if (t > event.endsAt.getTime()) target = 'FINISHED';
  else if (t >= event.startsAt.getTime()) target = 'IN_PROGRESS';
  else if (event.registrationClosesAt && t > event.registrationClosesAt.getTime()) target = 'REGISTRATION_CLOSED';
  else if (event.registrationOpensAt && t >= event.registrationOpensAt.getTime()) target = 'REGISTRATION_OPEN';

  return target !== null && rank(target) > current ? target : null;
}

// ─── O que a organização escolhe à mão (F188 · S14) ──────────────────────────────
// Depois que a rotina passou a andar a situação pelo relógio, o formulário ainda
// oferecia as oito situações — e "Em andamento" escolhido à mão em março era desfeito
// pela rotina, ou desfazia o que ela tinha gravado. À mão ficam as DECISÕES; o resto
// (inscrições abertas e encerradas, em andamento, encerrado) vem das datas.
export const MANUAL_EVENT_STATUSES = ['DRAFT', 'PUBLISHED', 'CANCELED', 'ARCHIVED'] as const;
export type ManualEventStatus = (typeof MANUAL_EVENT_STATUSES)[number];

/** O que o formulário mostra escolhido: toda situação do ciclo do relógio é "Publicado". */
export function manualEventStatusOf(stored: EventStatus): ManualEventStatus {
  return stored === 'DRAFT' || stored === 'CANCELED' || stored === 'ARCHIVED' ? stored : 'PUBLISHED';
}

/**
 * A situação a gravar quando a organização salva o formulário. "Publicado" mantém a
 * posição gravada no ciclo (não desfaz o "Abrir inscrições agora", que não tem janela)
 * e a avança pelas datas recém-salvas com a MESMA regra da rotina — a tela já sai do
 * salvamento com a situação que a rotina gravaria quinze minutos depois.
 */
export function resolveManualEventStatus(
  choice: ManualEventStatus,
  stored: EventStatus,
  clock: Omit<EventClockInput, 'status'>,
  now: Date,
): EventStatus {
  if (choice !== 'PUBLISHED') return choice;
  const base: EventStatus = (EVENT_STATUS_SEQUENCE as readonly EventStatus[]).includes(stored)
    ? stored
    : 'PUBLISHED';
  return scheduledEventStatus({ ...clock, status: base }, now) ?? base;
}
