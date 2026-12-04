/**
 * FASE 177 — a conta do movimento otimista do quadro é a mesma do serviço: o índice
 * é o da coluna de destino SEM o cartão, e índice ausente ou fora do intervalo vai
 * para a ponta. Se a tela e o banco contassem diferente, o cartão pularia duas vezes.
 */
import { describe, expect, it } from 'vitest';

import { applyOptimisticDemandMove } from '@/domain/events/demand-optimistic-rules';

const quadro = () => [
  { id: 'a', totalCards: 5, cards: [{ id: '1' }, { id: '2' }, { id: '3' }] },
  { id: 'b', totalCards: 1, cards: [{ id: '4' }] },
];

const ids = (colunas: ReturnType<typeof quadro>) =>
  Object.fromEntries(colunas.map((coluna) => [coluna.id, coluna.cards.map((card) => card.id)]));

describe('F177 · movimento otimista do quadro', () => {
  it('dentro da coluna, o índice é contado sem o próprio cartão', () => {
    expect(ids(applyOptimisticDemandMove(quadro(), { demandId: '1', toColumnId: 'a', toIndex: 1 }))).toEqual({
      a: ['2', '1', '3'],
      b: ['4'],
    });
    expect(ids(applyOptimisticDemandMove(quadro(), { demandId: '3', toColumnId: 'a', toIndex: 0 }))).toEqual({
      a: ['3', '1', '2'],
      b: ['4'],
    });
  });

  it('entre colunas, sai de uma, entra na outra e o total de cada uma acompanha', () => {
    const depois = applyOptimisticDemandMove(quadro(), { demandId: '2', toColumnId: 'b', toIndex: 0 });

    expect(ids(depois)).toEqual({ a: ['1', '3'], b: ['2', '4'] });
    expect(depois.map((coluna) => coluna.totalCards)).toEqual([4, 2]);
  });

  it('mover dentro da mesma coluna não muda o total', () => {
    const depois = applyOptimisticDemandMove(quadro(), { demandId: '1', toColumnId: 'a', toIndex: 2 });
    expect(depois.map((coluna) => coluna.totalCards)).toEqual([5, 1]);
  });

  it('sem índice, ou com índice além do fim, o cartão vai para o fim; negativo vai para o começo', () => {
    expect(ids(applyOptimisticDemandMove(quadro(), { demandId: '1', toColumnId: 'b' })).b).toEqual(['4', '1']);
    expect(ids(applyOptimisticDemandMove(quadro(), { demandId: '1', toColumnId: 'b', toIndex: 99 })).b).toEqual(['4', '1']);
    expect(ids(applyOptimisticDemandMove(quadro(), { demandId: '1', toColumnId: 'b', toIndex: -3 })).b).toEqual(['1', '4']);
    expect(ids(applyOptimisticDemandMove(quadro(), { demandId: '1', toColumnId: 'b', toIndex: Number.NaN })).b).toEqual(['4', '1']);
  });

  it('cartão fora da janela ou coluna desconhecida: nada muda (a tela espera o servidor)', () => {
    const antes = quadro();

    expect(applyOptimisticDemandMove(antes, { demandId: '99', toColumnId: 'b' })).toEqual(antes);
    expect(applyOptimisticDemandMove(antes, { demandId: '1', toColumnId: 'zz' })).toEqual(antes);
  });

  it('não altera o quadro recebido (o React compara pelo valor anterior)', () => {
    const antes = quadro();
    const copia = structuredClone(antes);

    applyOptimisticDemandMove(antes, { demandId: '1', toColumnId: 'b', toIndex: 0 });

    expect(antes).toEqual(copia);
  });
});
