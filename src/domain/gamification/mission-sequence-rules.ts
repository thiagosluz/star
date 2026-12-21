/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Missões em sequência (FASE 180 · ADR-636)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 *  A missão pode ter UMA anterior (`prerequisiteTaskId`): ela só começa a contar
 *  depois que a pessoa concluiu a anterior. É assim que "Primeira presença → Três
 *  presenças → Todas as manhãs" vira uma trilha, em vez de três metas soltas que a
 *  mesma presença avança de uma vez.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  TRÊS DECISÕES
 *  ─────────────────────────────────────────────────────────────────────────────
 *  • "Concluiu" é `COMPLETED` OU `CLAIMED`, em QUALQUER janela: concluir a anterior
 *    e ainda não ter resgatado não pode travar a próxima — o resgate é sobre o
 *    prêmio, não sobre o percurso.
 *  • O fato que conclui a anterior NÃO conta para a próxima: a próxima "aparece
 *    quando a anterior termina", e começa do zero. Sem isso, a presença que fecha
 *    "Primeira presença" já valeria 1 em "Três presenças", e a sequência seria só
 *    um rótulo.
 *  • Anterior excluída ou desativada DESTRAVA (fail-open): a organização tirou o
 *    degrau, e a pessoa não pode ficar presa numa missão que nunca mais conclui.
 */
export interface MissionPrerequisite {
  id: string;
  name: string;
  isActive: boolean;
  deletedAt: Date | null;
}

export function isMissionUnlocked(
  prerequisite: MissionPrerequisite | null,
  completedDefinitionIds: ReadonlySet<string>,
): boolean {
  if (!prerequisite) return true;
  if (!prerequisite.isActive || prerequisite.deletedAt !== null) return true;
  return completedDefinitionIds.has(prerequisite.id);
}

/** Status que contam como "a anterior terminou". */
export const PREREQUISITE_DONE_STATUSES = ['COMPLETED', 'CLAIMED'] as const;

export function missionLockedLabel(prerequisiteName: string): string {
  return `Libera ao concluir “${prerequisiteName}”`;
}

/**
 * A ordem da lista: o que ainda dá para fazer (ou resgatar) primeiro, depois as travadas
 * — prévia do que vem —, e por fim o que já acabou (resgatada ou encerrada). Dentro de cada
 * faixa fica a ordem cadastrada. É a mesma ordem do app.
 */
export function orderLockedAfterOpen<T extends { lockedBy: string | null; status: string }>(
  missions: readonly T[],
): T[] {
  const rank = (mission: T) =>
    mission.status === 'CLAIMED' || mission.status === 'EXPIRED' ? 2 : mission.lockedBy ? 1 : 0;
  return missions
    .map((mission, index) => ({ mission, index }))
    .sort((a, b) => rank(a.mission) - rank(b.mission) || a.index - b.index)
    .map(({ mission }) => mission);
}

export interface MissionLink {
  id: string;
  prerequisiteTaskId: string | null;
}

/**
 * Recusa a anterior que faria a sequência dar a volta: A depois de B depois de A
 * travaria as duas para sempre. Confere o caminho a partir da anterior escolhida
 * — se ele chega à própria missão, é ciclo. A missão nova (sem `id`) não pode estar
 * num ciclo, só apontar para si mesma, que também é recusado.
 */
export function missionSequenceError(
  input: { id: string | null; prerequisiteTaskId: string | null },
  all: readonly MissionLink[],
): string | null {
  if (!input.prerequisiteTaskId) return null;
  if (input.id && input.prerequisiteTaskId === input.id) {
    return 'A missão não pode vir depois dela mesma.';
  }
  const byId = new Map(all.map((link) => [link.id, link.prerequisiteTaskId]));
  if (!byId.has(input.prerequisiteTaskId)) return 'A missão anterior não foi encontrada.';
  if (!input.id) return null;

  const seen = new Set<string>();
  let cursor: string | null = input.prerequisiteTaskId;
  while (cursor && !seen.has(cursor)) {
    if (cursor === input.id) {
      return 'Essa ordem faria as missões esperarem uma pela outra para sempre. Escolha outra anterior.';
    }
    seen.add(cursor);
    cursor = byId.get(cursor) ?? null;
  }
  return null;
}
