/**
 * O que a tela de demandas mostra primeiro (FASE 197): atalhos que filtram, o que um
 * cartão precisa dizer e o que é filtro ativo. Regras puras, lidas pelas três vistas.
 */
import {
  DEMAND_SITUATION_LABELS,
  UNASSIGNED_KEY,
  type DemandSituation,
  type DemandSummary,
} from '@/domain/events/demand-rules';

// ─── Filtro por situação ─────────────────────────────────────────────────────

/**
 * "Tudo que falta fazer". Não é uma situação do cartão: é a soma das três que não são
 * `DONE`, a mesma conta do número "Em aberto". Filtrar por `OPEN` deixaria as atrasadas
 * de fora, e o atalho "2 em aberto" abriria uma lista com uma demanda só.
 */
export const PENDING_FILTER = 'PENDING';

export const DEMAND_SITUATION_FILTERS: readonly { value: string; label: string }[] = [
  { value: PENDING_FILTER, label: 'Em aberto' },
  { value: 'OPEN', label: 'No prazo' },
  { value: 'DUE_TODAY', label: DEMAND_SITUATION_LABELS.DUE_TODAY },
  { value: 'OVERDUE', label: DEMAND_SITUATION_LABELS.OVERDUE },
  { value: 'DONE', label: DEMAND_SITUATION_LABELS.DONE },
];

export function matchesSituationFilter(filter: string, situation: DemandSituation): boolean {
  if (filter === PENDING_FILTER) return situation !== 'DONE';

  return filter === situation;
}

export function matchesAssigneeFilter(filter: string, assigneeIds: readonly string[]): boolean {
  if (filter === UNASSIGNED_KEY) return assigneeIds.length === 0;

  return assigneeIds.includes(filter);
}

// ─── Filtros da tela ─────────────────────────────────────────────────────────

/** Os filtros como vêm da URL. A vista e o período não são filtro: não escondem demanda. */
export interface DemandScreenFilters {
  responsavel?: string;
  equipe?: string;
  situacao?: string;
  busca?: string;
}

const filled = (value: string | undefined): boolean => (value ?? '').trim().length > 0;

export function hasActiveFilters(filters: DemandScreenFilters): boolean {
  return (
    filled(filters.busca) ||
    filled(filters.responsavel) ||
    filled(filters.equipe) ||
    filled(filters.situacao)
  );
}

/** Quantos filtros estão dentro do bloco recolhido: a busca fica à vista e não conta. */
export function collapsedFilterCount(filters: DemandScreenFilters): number {
  return [filters.responsavel, filters.equipe, filters.situacao].filter(filled).length;
}

// ─── Atalhos ─────────────────────────────────────────────────────────────────

export type DemandShortcutKey = 'open' | 'overdue' | 'dueToday' | 'unassigned' | 'mine';

export interface DemandShortcut {
  key: DemandShortcutKey;
  label: string;
  count: number;
  /** O filtro que o atalho aplica, substituindo o que estiver ativo. */
  filters: DemandScreenFilters;
  active: boolean;
}

/**
 * Os números do topo, cada um com o filtro que mostra exatamente aquelas demandas.
 *
 * O atalho SUBSTITUI os filtros em vez de somar: a contagem é do quadro inteiro, e só
 * assim o número clicado é o número de cartões que aparece.
 */
export function demandShortcuts(input: {
  summary: Pick<DemandSummary, 'open' | 'overdue' | 'dueToday' | 'byAssignee'>;
  /** Quem está olhando, se puder ser responsável por demandas. */
  userId: string | null;
  filters: DemandScreenFilters;
}): DemandShortcut[] {
  const openOf = (key: string): number =>
    input.summary.byAssignee.find((row) => row.userId === key)?.open ?? 0;

  const options: Omit<DemandShortcut, 'active'>[] = [
    { key: 'open', label: 'Em aberto', count: input.summary.open, filters: { situacao: PENDING_FILTER } },
    { key: 'overdue', label: 'Atrasadas', count: input.summary.overdue, filters: { situacao: 'OVERDUE' } },
    { key: 'dueToday', label: 'Vencem hoje', count: input.summary.dueToday, filters: { situacao: 'DUE_TODAY' } },
    {
      key: 'unassigned',
      label: 'Sem responsável',
      count: openOf(UNASSIGNED_KEY),
      filters: { responsavel: UNASSIGNED_KEY, situacao: PENDING_FILTER },
    },
  ];

  if (input.userId) {
    options.push({
      key: 'mine',
      label: 'Minhas',
      count: openOf(input.userId),
      filters: { responsavel: input.userId, situacao: PENDING_FILTER },
    });
  }

  return options.map((option) => ({ ...option, active: sameFilters(option.filters, input.filters) }));
}

function sameFilters(left: DemandScreenFilters, right: DemandScreenFilters): boolean {
  const keys = ['responsavel', 'equipe', 'situacao', 'busca'] as const;

  return keys.every((key) => (left[key] ?? '').trim() === (right[key] ?? '').trim());
}

// ─── O cartão ────────────────────────────────────────────────────────────────

export interface DemandCardFacts {
  /** Só `HIGH` e `URGENT`: a prioridade comum não ajuda a escolher o que fazer. */
  priority: { label: string; tone: 'warning' | 'danger' } | null;
  /** O prazo, já com a situação dentro ("atrasada há 2 dias"). */
  due: string | null;
  /** A situação por extenso, só quando nem o prazo nem a coluna a dizem. */
  situation: string | null;
}

/**
 * O que o cartão diz além do título e das pessoas.
 *
 * Cada fato aparece uma vez: "atrasada há 79 dias" já diz que está atrasada, e a coluna
 * que conclui já diz que está concluída.
 */
export function demandCardFacts(
  card: { priority: string; priorityLabel: string; dueLabel: string | null; situation: DemandSituation },
  columnIsDone: boolean,
): DemandCardFacts {
  const done = card.situation === 'DONE';

  return {
    priority:
      !done && (card.priority === 'URGENT' || card.priority === 'HIGH')
        ? { label: card.priorityLabel, tone: card.priority === 'URGENT' ? 'danger' : 'warning' }
        : null,
    due: done ? null : card.dueLabel,
    situation: done && !columnIsDone ? DEMAND_SITUATION_LABELS.DONE : null,
  };
}
