import { describe, expect, it } from 'vitest';

import { cardImageFrame, CARD_IMAGE_SPECTRUM } from '@/domain/gamification/card-image-colors';
import { storyImageUrl } from '@/components/gamification/story-image-button';

/** Cartas · Fase 4 — a imagem da carta (story e prévia do link). */
describe('cores da imagem da carta', () => {
  it('a moldura é o degradê da raridade, como no CSS', () => {
    expect(cardImageFrame('EPIC')).toBe('linear-gradient(160deg, #c084fc, #4c1d95 50%, #a78bfa)');
  });

  it('a Mítica vira o espectro em linha (o satori não desenha conic-gradient)', () => {
    const frame = cardImageFrame('MYTHIC');
    expect(frame.startsWith('linear-gradient(160deg')).toBe(true);
    for (const color of CARD_IMAGE_SPECTRUM) expect(frame).toContain(color);
    expect(frame).not.toContain('conic');
  });
});

describe('endereço da imagem de story', () => {
  it('mora ao lado do link compartilhado', () => {
    expect(storyImageUrl('https://koveno.app/t/ufba/carta/abc123')).toBe(
      'https://koveno.app/t/ufba/carta/abc123/story',
    );
    expect(storyImageUrl('https://koveno.app/t/ufba/carta/abc123/')).toBe(
      'https://koveno.app/t/ufba/carta/abc123/story',
    );
  });
});
