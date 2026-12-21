/** A carta mostra a mesma face no álbum, na página dela, no perfil e no link compartilhado. */
import { describe, expect, it } from 'vitest';

import { cardFace, collectorNumbers } from '@/domain/gamification/card-face';

describe('face da carta', () => {
  it('junta a comum e a holográfica: foil, cópias somadas, nível da comum', () => {
    expect(
      cardFace([
        { isFoil: false, quantity: 2, level: 2 },
        { isFoil: true, quantity: 1, level: 1 },
      ]),
    ).toEqual({ isFoil: true, quantity: 3, level: 2, plainQuantity: 2 });
  });

  it('só a comum não é foil; só a holográfica fica no nível 1', () => {
    expect(cardFace([{ isFoil: false, quantity: 1, level: 3 }])).toEqual({
      isFoil: false,
      quantity: 1,
      level: 3,
      plainQuantity: 1,
    });
    expect(cardFace([{ isFoil: true, quantity: 2, level: 4 }])).toEqual({
      isFoil: true,
      quantity: 2,
      level: 1,
      plainQuantity: 0,
    });
  });

  it('numera na ordem do álbum, sem as secretas que a pessoa não tem', () => {
    const templates = [
      { id: 'a', isSecret: false },
      { id: 'secreta', isSecret: true },
      { id: 'b', isSecret: false },
      { id: 'secreta-minha', isSecret: true },
    ];

    const numbers = collectorNumbers(templates, new Set(['secreta-minha']));

    expect(numbers.get('a')).toEqual({ number: 1, total: 3 });
    expect(numbers.get('b')).toEqual({ number: 2, total: 3 });
    expect(numbers.get('secreta-minha')).toEqual({ number: 3, total: 3 });
    expect(numbers.has('secreta')).toBe(false);
  });
});
