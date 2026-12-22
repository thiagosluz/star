/** FASE 196 — quem está com o prêmio quando o sorteado não está na sala. */
import { describe, expect, it } from 'vitest';

import {
  absenceKey,
  canMarkAbsent,
  canUndoAbsence,
  openPrizes,
  prizeHolders,
  prizeSituations,
  situationLabel,
  splitResult,
  type PrizePosition,
} from '../../src/domain/raffles/absence-rules';
import { DEFAULT_ALTERNATES, drawResultText } from '../../src/domain/raffles/raffle-screen-rules';

const AGORA = new Date('2026-12-21T18:00:00.000Z');

/** `T` titular, `S` suplente; minúscula = ausente; `!` = prêmio entregue. */
function rodada(texto: string, primeira = 1): PrizePosition[] {
  return texto.split(' ').map((entrada, indice) => ({
    position: primeira + indice,
    kind: entrada[0]!.toUpperCase() === 'T' ? 'WINNER' : 'ALTERNATE',
    absentAt: /^[ts]/.test(entrada) ? AGORA : null,
    deliveredAt: entrada.endsWith('!') ? AGORA : null,
  }));
}

const posicoes = (lista: PrizePosition[]) => prizeHolders(lista).map((entrada) => entrada.position);

describe('F196 · quem está com o prêmio', () => {
  it('sem ausência, são os titulares', () => {
    expect(posicoes(rodada('T T S S'))).toEqual([1, 2]);
  });

  it('a ausência chama o próximo suplente, em ordem', () => {
    expect(posicoes(rodada('t T S S'))).toEqual([2, 3]);
    expect(posicoes(rodada('t t S S'))).toEqual([3, 4]);
  });

  it('suplente chamado que também está ausente passa ao seguinte', () => {
    expect(posicoes(rodada('t s S'))).toEqual([3]);
  });

  it('a ordem de chegada das linhas não importa', () => {
    expect(posicoes([...rodada('t S S')].reverse())).toEqual([2]);
  });

  it('cada posição sabe a sua situação', () => {
    expect([...prizeSituations(rodada('t S S', 4)).entries()]).toEqual([
      [4, 'ABSENT'],
      [5, 'CALLED'],
      [6, 'RESERVE'],
    ]);
  });
});

describe('F196 · prêmio sem ninguém', () => {
  it('só existe quando os suplentes acabam', () => {
    expect(openPrizes(rodada('t S'), [])).toBe(0);
    expect(openPrizes(rodada('t s'), [])).toBe(1);
    expect(openPrizes(rodada('t t S'), [])).toBe(1);
  });

  it('a rodada de reposição cobre a vaga, preparada ou apurada', () => {
    expect(openPrizes(rodada('t'), [{ winnersCount: 1, winnersDrawn: null }])).toBe(0);
    expect(openPrizes(rodada('t t'), [{ winnersCount: 2, winnersDrawn: 1 }])).toBe(1);
  });
});

describe('F196 · marcar e desfazer', () => {
  const codigo = (decisao: { ok: boolean; code?: string }) => (decisao.ok ? 'ok' : decisao.code);

  it('só quem está com o prêmio pode ser marcado', () => {
    expect(codigo(canMarkAbsent(rodada('T S'), 1))).toBe('ok');
    expect(codigo(canMarkAbsent(rodada('T S'), 2))).toBe('NOT_CALLED');
    expect(codigo(canMarkAbsent(rodada('t S'), 2))).toBe('ok');
    expect(codigo(canMarkAbsent(rodada('t S'), 1))).toBe('ALREADY_ABSENT');
    expect(codigo(canMarkAbsent(rodada('T! S'), 1))).toBe('ALREADY_DELIVERED');
    expect(codigo(canMarkAbsent(rodada('T S'), 9))).toBe('NOT_CALLED');
  });

  it('desfazer devolve o prêmio, menos quando ele já seguiu adiante', () => {
    expect(codigo(canUndoAbsence(rodada('t S'), 1, false))).toBe('ok');
    expect(codigo(canUndoAbsence(rodada('T S'), 1, false))).toBe('NOT_ABSENT');
    expect(codigo(canUndoAbsence(rodada('t S!'), 1, false))).toBe('ALREADY_DELIVERED');
    expect(codigo(canUndoAbsence(rodada('t'), 1, true))).toBe('ALREADY_REPLACED');
  });

  it('entrega a quem continua com o prêmio não impede desfazer', () => {
    expect(codigo(canUndoAbsence(rodada('t T! S'), 1, false))).toBe('ok');
  });
});

describe('F196 · o que a tela mostra', () => {
  it('o chamado sobe para o destaque e o ausente continua visível', () => {
    const linha = (position: number, situation: 'WINNER' | 'CALLED' | 'ABSENT' | 'RESERVE') => ({ position, situation });
    const { featured, reserves } = splitResult({
      winners: [linha(1, 'ABSENT')],
      alternates: [linha(2, 'CALLED'), linha(3, 'RESERVE')],
    });

    expect(featured.map((entrada) => entrada.position)).toEqual([1, 2]);
    expect(reserves.map((entrada) => entrada.position)).toEqual([3]);
    expect(situationLabel('ABSENT')).toBe('ausente');
    expect(situationLabel('CALLED')).toBe('assumiu o prêmio');
    expect(situationLabel('WINNER')).toBeNull();
  });

  it('a assinatura das ausências muda ao marcar e volta ao desfazer', () => {
    expect(absenceKey(rodada('T S'))).toBe('');
    expect(absenceKey(rodada('t s'))).toBe('1,2');
  });

  it('falta de suplente não é anunciada como falta de vencedor', () => {
    expect(drawResultText({ winners: 1, alternates: 0, eligible: 1, prizes: 1 })).toBe('1 vencedor entre 1 elegível.');
    expect(drawResultText({ winners: 1, alternates: 2, eligible: 9, prizes: 1 })).toBe(
      '1 vencedor e 2 suplentes entre 9 elegíveis.',
    );
    expect(drawResultText({ winners: 2, alternates: 0, eligible: 2, prizes: 3 })).toBe(
      '2 vencedores entre 2 elegíveis; 1 prêmio sem ninguém para sortear.',
    );
  });

  it('o formulário já começa com dois suplentes', () => {
    expect(DEFAULT_ALTERNATES).toBe(2);
  });
});
