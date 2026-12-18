/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  Testes unitários — anatomia da carta (Cartas · Fase 1)
 *
 *  A raridade passou a ser lida pela MOLDURA e pelas GEMAS. Estes testes prendem
 *  a régua que o app (koveno-mobile) espelha: se um número mudar aqui, o app
 *  precisa mudar junto — e o teste do app prende os mesmos valores.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  RARITY_GEMS,
  cardGems,
  cardLevelPips,
  collectorNumberLabel,
} from '@/domain/gamification/card-anatomy';
import { CARD_RARITIES } from '@/domain/gamification/types';

describe('Anatomia da carta', () => {
  it('cada raridade tem de 1 a 5 gemas, na ordem da raridade', () => {
    expect(CARD_RARITIES.map((rarity) => RARITY_GEMS[rarity])).toEqual([1, 2, 3, 4, 5]);
    expect(cardGems('COMMON')).toBe('◆');
    expect(cardGems('MYTHIC')).toBe('◆◆◆◆◆');
  });

  it('o nível vira marcadores presos entre 1 e 5', () => {
    expect(cardLevelPips(1)).toEqual({ filled: 1, total: 5 });
    expect(cardLevelPips(3)).toEqual({ filled: 3, total: 5 });
    expect(cardLevelPips(9)).toEqual({ filled: 5, total: 5 });
    expect(cardLevelPips(0)).toEqual({ filled: 1, total: 5 });
    expect(cardLevelPips(Number.NaN)).toEqual({ filled: 1, total: 5 });
  });

  it('o número da coleção tem três dígitos e some quando não faz sentido', () => {
    expect(collectorNumberLabel(5, 8)).toBe('#005/008');
    expect(collectorNumberLabel(12, 1200)).toBe('#012/1200');
    expect(collectorNumberLabel(0, 8)).toBeNull();
    expect(collectorNumberLabel(9, 8)).toBeNull();
    expect(collectorNumberLabel(null, 8)).toBeNull();
  });

  it('o CSS tem moldura e gema para as cinco raridades', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/app/globals.css'), 'utf8');

    for (const rarity of CARD_RARITIES) {
      const key = rarity.toLowerCase();
      expect(css, `moldura ${key}`).toContain(`--ef-card-frame-${key}:`);
      expect(css, `gema ${key}`).toContain(`--ef-card-gem-${key}:`);
      expect(css, `seletor ${rarity}`).toContain(`.ef-card[data-rarity='${rarity}']`);
    }
  });
});
