/**
 * Cartas · Fase 3 — as regras da revelação em tela cheia:
 *  • a ordem vai da menos à mais rara (o suspense é a graça), a holográfica depois;
 *  • o título conta as cópias; o selo diz nova/repetida, raridade e holográfica;
 *  • a espera do verso cresce com a raridade; épica para cima explode em luz.
 */
import { describe, expect, it } from 'vitest';

import {
  orderReveal,
  REVEAL_SUSPENSE_MS,
  revealBadge,
  revealCelebrates,
  revealHeadline,
} from '@/domain/gamification/card-reveal';
import { CARD_RARITIES } from '@/domain/gamification/types';

describe('Revelação de cartas', () => {
  it('revela da menos à mais rara; a holográfica depois da comum; empate pelo nome', () => {
    const ordered = orderReveal([
      { name: 'Mítica', rarity: 'MYTHIC', isFoil: false },
      { name: 'Beta', rarity: 'COMMON', isFoil: true },
      { name: 'Alfa', rarity: 'COMMON', isFoil: true },
      { name: 'Zeta', rarity: 'COMMON', isFoil: false },
      { name: 'Épica', rarity: 'EPIC', isFoil: false },
    ] as const);
    expect(ordered.map((card) => card.name)).toEqual(['Zeta', 'Alfa', 'Beta', 'Épica', 'Mítica']);
  });

  it('o título conta as cópias, não as cartas', () => {
    expect(revealHeadline([{ copies: 1 }])).toBe('Você ganhou uma carta!');
    expect(revealHeadline([{ copies: 2 }, { copies: 1 }])).toBe('Você ganhou 3 cartas!');
  });

  it('o selo diz se é nova ou repetida, a raridade e a holográfica', () => {
    expect(revealBadge({ isNew: true, isFoil: false, copies: 1, rarity: 'RARE' })).toBe('Nova · Rara');
    expect(revealBadge({ isNew: false, isFoil: false, copies: 1, rarity: 'COMMON' })).toBe('Repetida · Comum');
    expect(revealBadge({ isNew: false, isFoil: true, copies: 3, rarity: 'LEGENDARY' })).toBe(
      'Repetida ×3 · Lendária · Holográfica',
    );
  });

  it('quanto mais rara, mais longa a espera; só épica para cima comemora', () => {
    const waits = CARD_RARITIES.map((rarity) => REVEAL_SUSPENSE_MS[rarity]);
    expect([...waits].sort((a, b) => a - b)).toEqual(waits);
    expect(new Set(waits).size).toBe(waits.length);
    expect(CARD_RARITIES.filter(revealCelebrates)).toEqual(['EPIC', 'LEGENDARY', 'MYTHIC']);
  });
});
