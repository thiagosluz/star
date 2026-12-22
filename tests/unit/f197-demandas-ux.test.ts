/**
 * FASE 197 — o que a tela de demandas mostra primeiro: atalhos cuja contagem é igual ao
 * resultado, cartão sem fato repetido, e as atrasadas que o período à vista esconderia.
 */
import { describe, expect, it } from 'vitest';

import {
  collapsedFilterCount,
  demandCardFacts,
  demandShortcuts,
  hasActiveFilters,
  matchesAssigneeFilter,
  matchesSituationFilter,
  type DemandScreenFilters,
} from '../../src/domain/events/demand-screen-rules';
import { UNASSIGNED_KEY, boardSummary, demandSituation } from '../../src/domain/events/demand-rules';
import {
  calendarMonth,
  dayKeyLabel,
  ganttLayout,
  timelineWindow,
  type TimelineDemand,
} from '../../src/domain/events/demand-timeline-rules';

const FUSO = 'America/Bahia';
const agora = new Date('2026-12-22T15:00:00.000Z');
const dia = (key: string) => new Date(`${key}T15:00:00.000Z`);

const QUADRO = [
  { id: '1', dueAt: dia('2026-12-10'), completedAt: null, assigneeIds: ['ana'] },
  { id: '2', dueAt: dia('2026-12-22'), completedAt: null, assigneeIds: [] },
  { id: '3', dueAt: null, completedAt: null, assigneeIds: ['ana', 'bia'] },
  { id: '4', dueAt: dia('2026-12-10'), completedAt: dia('2026-12-11'), assigneeIds: ['ana'] },
  { id: '5', dueAt: null, completedAt: dia('2026-12-11'), assigneeIds: [] },
].map((item) => ({ ...item, teamId: null }));

const situacao = (item: (typeof QUADRO)[number]) =>
  demandSituation(item, agora, FUSO);

const atalhos = (filters: DemandScreenFilters = {}, userId: string | null = 'ana') =>
  demandShortcuts({ summary: boardSummary(QUADRO, agora, FUSO), userId, filters });

describe('F197 · atalhos do quadro', () => {
  it('a contagem de cada atalho é o número de demandas que o filtro dele mostra', () => {
    for (const atalho of atalhos()) {
      const visiveis = QUADRO.filter(
        (item) =>
          (!atalho.filters.situacao || matchesSituationFilter(atalho.filters.situacao, situacao(item))) &&
          (!atalho.filters.responsavel || matchesAssigneeFilter(atalho.filters.responsavel, item.assigneeIds)),
      );
      expect(visiveis, atalho.label).toHaveLength(atalho.count);
    }
    expect(atalhos().map((item) => [item.key, item.count])).toEqual([
      ['open', 3],
      ['overdue', 1],
      ['dueToday', 1],
      ['unassigned', 1],
      ['mine', 2],
    ]);
  });

  it('"Minhas" só existe para quem pode ser responsável', () => {
    expect(atalhos({}, null).map((item) => item.key)).not.toContain('mine');
  });

  it('acende só quando o filtro é exatamente o dele', () => {
    const acesos = (filters: DemandScreenFilters) =>
      atalhos(filters).filter((item) => item.active).map((item) => item.key);

    expect(acesos({})).toEqual([]);
    expect(acesos({ situacao: 'PENDING', equipe: '', busca: ' ' })).toEqual(['open']);
    expect(acesos({ responsavel: UNASSIGNED_KEY, situacao: 'PENDING' })).toEqual(['unassigned']);
    expect(acesos({ situacao: 'OVERDUE', busca: 'som' })).toEqual([]);
  });

  it('a busca é filtro ativo, mas não entra na conta do bloco recolhido', () => {
    expect(hasActiveFilters({ busca: 'som' })).toBe(true);
    expect(collapsedFilterCount({ busca: 'som', equipe: 'x' })).toBe(1);
    expect(hasActiveFilters({ busca: '  ', equipe: '' })).toBe(false);
  });
});

describe('F197 · o que o cartão diz', () => {
  const cartao = { priority: 'NORMAL', priorityLabel: 'Normal', dueLabel: null, situation: 'OPEN' as const };

  it('prioridade só quando é alta ou urgente', () => {
    expect(demandCardFacts(cartao, false).priority).toBeNull();
    expect(demandCardFacts({ ...cartao, priority: 'LOW' }, false).priority).toBeNull();
    expect(demandCardFacts({ ...cartao, priority: 'HIGH', priorityLabel: 'Alta' }, false).priority?.tone).toBe('warning');
    expect(demandCardFacts({ ...cartao, priority: 'URGENT', priorityLabel: 'Urgente' }, false).priority?.tone).toBe('danger');
  });

  it('concluída não mostra prazo nem prioridade, e só diz "Concluída" fora da coluna que conclui', () => {
    const feita = { priority: 'URGENT', priorityLabel: 'Urgente', dueLabel: 'x', situation: 'DONE' as const };
    expect(demandCardFacts(feita, true)).toEqual({ priority: null, due: null, situation: null });
    expect(demandCardFacts(feita, false).situation).toBe('Concluída');
  });
});

describe('F197 · atrasadas de antes do período', () => {
  const demanda = (id: string, dueAt: string, situation: TimelineDemand['situation']): TimelineDemand =>
    ({
      id,
      title: id,
      startAt: null,
      dueAt: dia(dueAt),
      createdAt: dia('2026-10-01'),
      completedAt: null,
      situation,
      situationLabel: '',
      assignees: [],
    }) as unknown as TimelineDemand;

  const demands = [
    demanda('nov', '2026-11-20', 'OVERDUE'),
    demanda('out', '2026-10-20', 'OVERDUE'),
    demanda('feita', '2026-10-25', 'DONE'),
    demanda('hoje', '2026-12-22', 'DUE_TODAY'),
  ];

  it('Gantt e calendário as nomeiam, da mais antiga para a mais nova, sem as concluídas', () => {
    const gantt = ganttLayout({ demands, window: timelineWindow({ anchorKey: '2026-12-19' }), timeZone: FUSO });
    const mes = calendarMonth({ demands, monthKey: '2026-12', timeZone: FUSO, now: agora });

    expect(gantt.overdueBefore.map((item) => item.id)).toEqual(['out', 'nov']);
    expect(mes.overdueBefore.map((item) => item.id)).toEqual(['out', 'nov']);
    expect(gantt.outside).toBe(3);
  });

  it('a data aparece como se lê no Brasil', () => {
    expect(dayKeyLabel('2026-12-05')).toBe('05/12/2026');
  });
});
