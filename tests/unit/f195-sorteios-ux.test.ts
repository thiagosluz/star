/**
 * FASE 195 — a tela de sorteios responde "o que eu faço agora?" sem esconder o que é
 * definitivo. As regras de apresentação, provadas sem navegador.
 */
import { describe, expect, it } from 'vitest';

import {
  DEFAULT_ANNOUNCE_MODE,
  bigscreenStateLabel,
  drawConfirmationText,
  eligibilityShortfall,
  newRaffleFormStartsOpen,
  showHistoryFilter,
  stageLinksOutsideHistory,
} from '@/domain/raffles/raffle-screen-rules';

describe('F195 · a confirmação antes de apurar', () => {
  it('repete o que vai ser sorteado e diz que não há segunda tentativa', () => {
    const text = drawConfirmationText({ winners: '1', alternates: '0', eligible: 12, prizeTitle: 'Kit de brindes' });

    expect(text).toBe(
      'Sortear 1 vencedor entre 12 elegíveis · Kit de brindes. O resultado é definitivo e não pode ser refeito.',
    );
  });

  it('concorda o plural e inclui os suplentes', () => {
    expect(drawConfirmationText({ winners: 3, alternates: 2, eligible: 1 })).toContain(
      'Sortear 3 vencedores e 2 suplentes entre 1 elegível.',
    );
  });

  it('sem contagem ao vivo, não inventa um número', () => {
    expect(drawConfirmationText({ winners: 2, alternates: 0, eligible: null })).toContain(
      'Sortear 2 vencedores entre os elegíveis.',
    );
  });

  it('campo vazio ou inválido vale o mínimo de um vencedor, como o servidor', () => {
    expect(drawConfirmationText({ winners: '', alternates: 'x', eligible: null })).toContain('Sortear 1 vencedor ');
  });
});

describe('F195 · a contagem ao vivo avisa quando faltam elegíveis', () => {
  it('nada a avisar quando há gente para todas as vagas', () => {
    expect(eligibilityShortfall({ eligible: 3, winners: '2', alternates: '1' })).toBeNull();
  });

  it('avisa quando faltam elegíveis para os prêmios', () => {
    expect(eligibilityShortfall({ eligible: 2, winners: '3', alternates: '1' })).toBe(
      'Há 2 elegíveis e o sorteio pede 4: nem todas as vagas serão preenchidas.',
    );
  });

  it('quando só a reserva fica menor, diz que os prêmios saem (FASE 196)', () => {
    expect(eligibilityShortfall({ eligible: 2, winners: '2', alternates: '2' })).toBe(
      'Há 2 elegíveis: os prêmios saem, mas sem suplente para chamar.',
    );
    expect(eligibilityShortfall({ eligible: 2, winners: '1', alternates: '2' })).toBe(
      'Há 2 elegíveis: os prêmios saem, com 1 suplente na reserva.',
    );
    expect(eligibilityShortfall({ eligible: 3, winners: '1', alternates: '2' })).toBeNull();
  });

  it('com zero elegíveis, diz que ninguém concorre', () => {
    expect(eligibilityShortfall({ eligible: 0, winners: '1', alternates: '0' })).toBe(
      'Ninguém concorre com estas regras agora.',
    );
  });

  it('antes da primeira contagem, não avisa nada', () => {
    expect(eligibilityShortfall({ eligible: null, winners: '5', alternates: '0' })).toBeNull();
  });
});

describe('F195 · o que a tela mostra', () => {
  it('o padrão de anúncio é o telão, o caminho que ainda não apura', () => {
    expect(DEFAULT_ANNOUNCE_MODE).toBe('STAGE');
  });

  it('o formulário de novo sorteio nasce aberto só sem sorteio nenhum', () => {
    expect(newRaffleFormStartsOpen({ totalRaffles: 0, filterActive: false })).toBe(true);
    expect(newRaffleFormStartsOpen({ totalRaffles: 1, filterActive: false })).toBe(false);
    // Lista vazia POR CAUSA do filtro não é evento sem sorteio.
    expect(newRaffleFormStartsOpen({ totalRaffles: 0, filterActive: true })).toBe(false);
  });

  it('o filtro do histórico some com um sorteio só, mas nunca com filtro ativo ou fora da página 1', () => {
    expect(showHistoryFilter({ total: 1, filterActive: false, page: 1 })).toBe(false);
    expect(showHistoryFilter({ total: 0, filterActive: false, page: 1 })).toBe(false);
    expect(showHistoryFilter({ total: 2, filterActive: false, page: 1 })).toBe(true);
    expect(showHistoryFilter({ total: 0, filterActive: true, page: 1 })).toBe(true);
    expect(showHistoryFilter({ total: 1, filterActive: false, page: 2 })).toBe(true);
  });

  it('o telão que o histórico esconde continua à vista, e o que ele mostra não se repete', () => {
    const links = [{ raffleId: 'a' }, { raffleId: 'b' }, { raffleId: 'c' }];

    expect(stageLinksOutsideHistory(links, ['a', 'c'])).toEqual([{ raffleId: 'b' }]);
    expect(stageLinksOutsideHistory(links, ['a', 'b', 'c'])).toEqual([]);
  });

  it('o estado do telão em uma frase', () => {
    expect(bigscreenStateLabel(true)).toBe('Telão no ar');
    expect(bigscreenStateLabel(false)).toBe('Telão desligado');
  });
});
