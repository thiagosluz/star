/**
 * Cartas · Fase 2 — o brilho da raridade e as animações, como a carta é desenhada:
 *  • toda carta conquistada leva a camada de brilho da sua raridade; a silhueta não;
 *  • o foil é uma camada à parte, que qualquer raridade pode ter;
 *  • a animação escolhida pela instituição vira `data-animation` (keyframes próprias,
 *    não mais `animate-bounce`/`animate-pulse`);
 *  • no palco, o brilho ACENDE enquanto o ponteiro está sobre a carta e apaga ao sair.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CardVisual } from '@/components/gamification/card-visual';
import { HoloCard } from '@/components/gamification/holo-card';
import { cardBackContent, resolveCardStage } from '@/domain/gamification/card-presentation';
import { resolveArt } from '@/domain/gamification/card-rules';
import { CARD_RARITIES } from '@/domain/gamification/types';

const PALETA = { primary: '#7c3aed', secondary: '#3b0764', glow: '#c084fc', text: '#faf5ff' };

afterEach(() => vi.restoreAllMocks());

describe('Brilho da carta por raridade', () => {
  it('cada raridade conquistada tem a camada de brilho; a silhueta não', () => {
    for (const rarity of CARD_RARITIES) {
      const { container, unmount } = render(<CardVisual name={`c-${rarity}`} rarity={rarity} palette={PALETA} />);
      const figure = screen.getByTestId(`card-c-${rarity}`);

      expect(figure.getAttribute('data-rarity')).toBe(rarity);
      expect(container.querySelector('.koveno-card-shine')).not.toBeNull();
      unmount();
    }

    const { container } = render(<CardVisual name="sombra" rarity="LEGENDARY" palette={PALETA} silhouette isFoil />);
    expect(container.querySelector('.koveno-card-shine')).toBeNull();
    expect(container.querySelector('.koveno-card-foil')).toBeNull();
  });

  it('o foil é uma camada à parte, em qualquer raridade', () => {
    const { container } = render(<CardVisual name="comum-foil" rarity="COMMON" palette={PALETA} isFoil />);
    expect(container.querySelector('.koveno-card-foil')).not.toBeNull();
    expect(container.querySelector('.koveno-card-shine')).not.toBeNull();
  });

  it('a animação da instituição vira data-animation; valor desconhecido e silhueta ficam parados', () => {
    render(<CardVisual name="flutua" rarity="EPIC" palette={PALETA} animation="float" />);
    expect(screen.getByTestId('card-flutua').getAttribute('data-animation')).toBe('float');
    expect(screen.getByTestId('card-flutua').className).not.toMatch(/animate-(bounce|pulse)/);

    render(<CardVisual name="estranha" rarity="EPIC" palette={PALETA} animation="giro" />);
    expect(screen.getByTestId('card-estranha').hasAttribute('data-animation')).toBe(false);

    render(<CardVisual name="sombra" rarity="EPIC" palette={PALETA} animation="pulse" silhouette />);
    expect(screen.getByTestId('card-sombra').hasAttribute('data-animation')).toBe(false);
  });

  it('no álbum, o brilho acende sob o ponteiro e apaga ao sair', () => {
    const art = resolveArt(null);
    render(
      <HoloCard
        name="Lendária"
        rarity="LEGENDARY"
        palette={PALETA}
        stage={resolveCardStage({ art, isFoil: true, rarity: 'LEGENDARY' })}
        back={cardBackContent({
          rarity: 'LEGENDARY',
          trigger: 'CHECKIN',
          earnedFrom: null,
          description: null,
          lore: null,
          quantity: 1,
          isFoil: true,
          level: 1,
          grantedAt: null,
          timezone: 'America/Bahia',
        })}
        isFoil
        variant="hover"
      />,
    );

    const stage = screen.getByTestId('album-card-Lendária');
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 200,
      height: 280,
      right: 200,
      bottom: 280,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    expect(stage.style.getPropertyValue('--ef-holo-active')).toBe('0');

    fireEvent.pointerMove(stage, { clientX: 40, clientY: 60 });
    expect(stage.style.getPropertyValue('--ef-holo-active')).toBe('1');
    expect(stage.style.getPropertyValue('--ef-holo-x')).not.toBe('50%');

    fireEvent.pointerLeave(stage);
    expect(stage.style.getPropertyValue('--ef-holo-active')).toBe('0');
  });
});
