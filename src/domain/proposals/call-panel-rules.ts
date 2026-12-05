/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  O PAINEL DE CHAMADAS — situação, próximo passo e resumo de cada chamada
 *
 *  A tela abria TUDO para TODA chamada: o editor de resultado inteiro (texto,
 *  passos, lista, prévia) aparecia até na chamada encerrada sem nenhuma proposta, e
 *  as propostas — o que o organizador mais consulta — ficavam fechadas no fim. Esta
 *  regra diz em que pé cada chamada está e o que fazer agora; a tela só desenha.
 *
 *  O caminho tem ORDEM: publicar a chamada → receber propostas → o comitê decide →
 *  publicar o resultado. O próximo passo é o primeiro que falta nessa ordem.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import type { CallState } from './call-rules';
import type { CallResultState } from './call-result-rules';
import { dateTimeFormat } from '../shared/intl-format';

export type CallNextStep =
  | 'PUBLISH_CALL'
  | 'AWAIT_OPENING'
  | 'RECEIVING'
  | 'NO_PROPOSALS'
  | 'AWAIT_DECISIONS'
  | 'PUBLISH_RESULT'
  | 'DONE';

/** O status de submissão que ainda espera o comitê (não decidida e não retirada). */
export const PENDING_DECISION_STATUSES = ['SUBMITTED', 'UNDER_REVIEW', 'REVISION_REQUESTED'] as const;

export function isPendingDecision(status: string): boolean {
  return (PENDING_DECISION_STATUSES as readonly string[]).includes(status);
}

export type CallProposalGroupKey = 'pendentes' | 'aceitas' | 'outras';

const PROPOSAL_GROUP_LABELS: Record<CallProposalGroupKey, string> = {
  pendentes: 'Aguardando decisão',
  aceitas: 'Aceitas',
  outras: 'Recusadas ou retiradas',
};

/**
 * As propostas na ordem do trabalho: o que espera decisão primeiro, depois o que
 * entrou, e por fim o que saiu (recusada, retirada, cancelada) — que continua na
 * lista porque a proposta EXISTIU (FASE 74 · fatia 6), mas não pede nada. Grupo
 * vazio não aparece. A ordem dentro de cada grupo é a que chegou.
 */
export function groupCallProposals<T extends { status: string }>(
  proposals: readonly T[],
): { key: CallProposalGroupKey; label: string; items: T[] }[] {
  const keys: CallProposalGroupKey[] = ['pendentes', 'aceitas', 'outras'];
  const groups = keys.map((key) => ({ key, label: PROPOSAL_GROUP_LABELS[key], items: [] as T[] }));
  for (const proposal of proposals) {
    const key: CallProposalGroupKey = isPendingDecision(proposal.status)
      ? 'pendentes'
      : proposal.status === 'ACCEPTED'
        ? 'aceitas'
        : 'outras';
    groups.find((group) => group.key === key)?.items.push(proposal);
  }
  return groups.filter((group) => group.items.length > 0);
}

export function countPendingDecisions(proposals: readonly { status: string }[]): number {
  return proposals.filter((proposal) => isPendingDecision(proposal.status)).length;
}

export interface CallPanelInput {
  state: CallState;
  isPublished: boolean;
  /** Propostas ENVIADAS (o mesmo número do selo). */
  proposals: number;
  /** Quantas ainda esperam decisão do comitê. */
  pendingDecisions: number;
  resultState: CallResultState | null;
  countdown: string | null;
}

export interface CallPanelStatus {
  next: CallNextStep;
  nextLabel: string;
  /** O passo pede ação da organização (e não só esperar o relógio ou o comitê). */
  actionable: boolean;
  /**
   * Mostrar o editor do resultado aberto no cartão. Fechado (atrás de um botão) só
   * quando não há proposta nem resultado: ali não há o que publicar, mas um aviso
   * sem lista continua possível — o editor não some, só deixa de ocupar a tela.
   */
  showResultEditor: boolean;
}

export function callPanelStatus(input: CallPanelInput): CallPanelStatus {
  const resultExists = input.resultState !== null && input.resultState !== 'SEM_RESULTADO';
  const next = nextStepOf(input, resultExists);
  return {
    next,
    nextLabel: nextLabelOf(next, input),
    actionable: next === 'PUBLISH_CALL' || next === 'PUBLISH_RESULT',
    showResultEditor: input.proposals > 0 || resultExists,
  };
}

function nextStepOf(input: CallPanelInput, resultExists: boolean): CallNextStep {
  if (input.resultState === 'FINAL') return 'DONE';
  /**
   * Despublicar uma chamada que já recebeu propostas não apaga o trabalho do comitê:
   * o passo dela continua sendo decidir e publicar o resultado. Só a chamada SEM
   * nada recebido é "rascunho a publicar".
   */
  if (!input.isPublished && input.proposals === 0 && !resultExists) return 'PUBLISH_CALL';
  if (input.isPublished && input.state === 'SCHEDULED') return 'AWAIT_OPENING';
  if (input.isPublished && input.state === 'OPEN') return 'RECEIVING';
  if (input.proposals === 0 && !resultExists) return 'NO_PROPOSALS';
  if (input.pendingDecisions > 0) return 'AWAIT_DECISIONS';
  return 'PUBLISH_RESULT';
}

function nextLabelOf(next: CallNextStep, input: CallPanelInput): string {
  switch (next) {
    case 'PUBLISH_CALL':
      return 'Rascunho: publique a chamada para receber propostas';
    case 'AWAIT_OPENING':
      return 'Publicada — abre para propostas no início do prazo';
    case 'RECEIVING':
      return input.countdown ? `Recebendo propostas (${input.countdown})` : 'Recebendo propostas';
    case 'NO_PROPOSALS':
      return 'Encerrada sem propostas: não há resultado a publicar';
    case 'AWAIT_DECISIONS':
      return `${input.pendingDecisions} ${input.pendingDecisions === 1 ? 'proposta aguardando' : 'propostas aguardando'} decisão do comitê`;
    case 'PUBLISH_RESULT':
      return input.resultState === 'PARCIAL'
        ? 'Resultado parcial no ar: publique o final quando quiser travar'
        : 'Pronta para publicar o resultado';
    case 'DONE':
      return 'Resultado final publicado';
  }
}

export type CallFilter = 'todas' | 'abertas' | 'encerradas' | 'rascunhos';

export const CALL_FILTER_LABELS: Record<CallFilter, string> = {
  todas: 'Todas',
  abertas: 'Abertas',
  encerradas: 'Encerradas',
  rascunhos: 'Rascunhos',
};

export function parseCallFilter(raw: string | null | undefined): CallFilter {
  return raw === 'abertas' || raw === 'encerradas' || raw === 'rascunhos' ? raw : 'todas';
}

/**
 * Em que filtro a chamada cai. Rascunho = não publicada (o estado da chamada já é
 * DRAFT nesse caso, qualquer que seja o prazo). "Abertas" inclui a agendada: está
 * no ar e ainda vai receber propostas.
 */
export function callFilterOf(call: { state: CallState; isPublished: boolean }): Exclude<CallFilter, 'todas'> {
  if (!call.isPublished) return 'rascunhos';
  if (call.state === 'CLOSED') return 'encerradas';
  return 'abertas';
}

/** "4 chamadas · 1 aberta · 2 aguardando resultado · 1 com resultado final" */
export function callPanelSummary(
  calls: readonly { state: CallState; isPublished: boolean; status: CallPanelStatus }[],
): string {
  const total = calls.length;
  const open = calls.filter((call) => callFilterOf(call) === 'abertas').length;
  const drafts = calls.filter((call) => callFilterOf(call) === 'rascunhos').length;
  const waiting = calls.filter(
    (call) => call.status.next === 'AWAIT_DECISIONS' || call.status.next === 'PUBLISH_RESULT',
  ).length;
  const done = calls.filter((call) => call.status.next === 'DONE').length;

  const parts = [`${total} ${total === 1 ? 'chamada' : 'chamadas'}`];
  parts.push(`${open} ${open === 1 ? 'aberta' : 'abertas'}`);
  if (drafts > 0) parts.push(`${drafts} ${drafts === 1 ? 'rascunho' : 'rascunhos'}`);
  if (waiting > 0) parts.push(`${waiting} aguardando resultado`);
  if (done > 0) parts.push(`${done} com resultado final`);
  return parts.join(' · ');
}

/**
 * O prazo curto do cartão: "27/11 → 05/12/2026, 11:53". O ano aparece uma vez
 * (quando os dois lados são do mesmo ano) e a hora só no fechamento — é o horário
 * que importa para quem envia. O rótulo longo continua no `title`.
 */
export function callWindowShortLabel(input: {
  opensAt: Date | null;
  closesAt: Date | null;
  timeZone: string;
}): string {
  const day = (date: Date, withYear: boolean) =>
    dateTimeFormat('pt-BR', {
      timeZone: input.timeZone,
      day: '2-digit',
      month: '2-digit',
      ...(withYear ? { year: 'numeric' } : {}),
    }).format(date);
  const time = (date: Date) =>
    dateTimeFormat('pt-BR', { timeZone: input.timeZone, hour: '2-digit', minute: '2-digit' }).format(date);
  const year = (date: Date) => dateTimeFormat('pt-BR', { timeZone: input.timeZone, year: 'numeric' }).format(date);

  const { opensAt, closesAt } = input;
  if (opensAt && closesAt) {
    const sameYear = year(opensAt) === year(closesAt);
    return `${day(opensAt, !sameYear)} → ${day(closesAt, true)}, ${time(closesAt)}`;
  }
  if (closesAt) return `até ${day(closesAt, true)}, ${time(closesAt)}`;
  if (opensAt) return `a partir de ${day(opensAt, true)}`;
  return 'sem prazo definido';
}
