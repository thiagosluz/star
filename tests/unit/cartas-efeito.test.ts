import { describe, expect, it } from 'vitest';

import {
  appMotionEffect,
  artFromEffect,
  effectFieldsFromForm,
  effectFromArt,
  glowFromForm,
  intensityFromSheen,
  CARD_INTENSITY_SHEEN,
} from '@/domain/gamification/card-effect';

/** O efeito especial da carta: um campo só, traduzido para o `art` gravado. */
describe('efeito especial da carta', () => {
  it('cada escolha grava os campos que a web e o app leem', () => {
    expect(artFromEffect({ effect: 'holo', intensity: 'strong' })).toEqual({
      holo: true,
      animation: 'none',
      particle: 'none',
      sheen: 90,
    });
    expect(artFromEffect({ effect: 'float', intensity: 'medium' })).toMatchObject({ holo: false, animation: 'float' });
    expect(artFromEffect({ effect: 'sparkle', intensity: 'medium' })).toMatchObject({ particle: 'sparkle' });
    expect(artFromEffect({ effect: 'none', intensity: 'soft' })).toEqual({
      holo: false,
      animation: 'none',
      particle: 'none',
      sheen: 35,
    });
  });

  it('o que está gravado volta para a escolha mais próxima', () => {
    expect(effectFromArt({ animation: 'none', particle: 'none', holo: false })).toBe('none');
    expect(effectFromArt({ animation: 'none', particle: 'none', holo: true })).toBe('holo');
    expect(effectFromArt({ animation: 'shimmer', particle: 'none', holo: false })).toBe('holo');
    expect(effectFromArt({ animation: 'float', particle: 'none', holo: true })).toBe('float');
    expect(effectFromArt({ animation: 'pulse', particle: 'none', holo: false })).toBe('none');
    for (const particle of ['sparkle', 'dust', 'orbit'] as const) {
      expect(effectFromArt({ animation: 'none', particle, holo: false })).toBe('sparkle');
    }
  });

  it('ida e volta preserva a escolha', () => {
    for (const effect of ['none', 'holo', 'float', 'sparkle'] as const) {
      expect(effectFromArt(artFromEffect({ effect, intensity: 'medium' }))).toBe(effect);
    }
  });

  it('a intensidade vem do brilho gravado', () => {
    expect(intensityFromSheen(20)).toBe('soft');
    expect(intensityFromSheen(60)).toBe('medium');
    expect(intensityFromSheen(100)).toBe('strong');
    for (const [intensity, sheen] of Object.entries(CARD_INTENSITY_SHEEN)) {
      expect(intensityFromSheen(sheen)).toBe(intensity);
    }
  });

  it('editar sem mexer no efeito preserva o que a carta antiga tinha', () => {
    const antiga = { holo: true, animation: 'pulse', particle: 'dust', sheen: 20 } as const;
    const form = (over: Record<string, string>) => (key: string) =>
      ({ artInitial: JSON.stringify(antiga), artEffect: 'sparkle', artIntensity: 'soft', ...over })[key] ?? null;

    expect(effectFieldsFromForm(form({}))).toEqual(antiga);
    expect(effectFieldsFromForm(form({ artEffect: 'float' }))).toEqual({
      holo: false,
      animation: 'float',
      particle: 'none',
      sheen: 35,
    });
    // Valor adulterado no navegador não derruba nem passa adiante.
    expect(effectFieldsFromForm(form({ artInitial: '{quebrado' })).particle).toBe('sparkle');
    expect(effectFieldsFromForm(() => null)).toEqual(artFromEffect({ effect: 'none', intensity: 'medium' }));
  });

  it('a sombra acompanha a cor de fundo, e fica como estava se ela não mudou', () => {
    const form = (primary: string) => (key: string) =>
      ({ palettePrimary: primary, palettePrimaryInitial: '#111111', paletteGlow: '#222222' })[key] ?? null;
    expect(glowFromForm(form('#111111'))).toBe('#222222');
    expect(glowFromForm(form('#333333'))).toBe('#333333');
    expect(glowFromForm(() => null)).toBeNull();
  });

  it('o app recebe só o movimento: Flutuar ou Faíscas', () => {
    expect(appMotionEffect({ animation: 'float', particle: 'none' })).toBe('float');
    expect(appMotionEffect({ animation: 'none', particle: 'orbit' })).toBe('sparkle');
    expect(appMotionEffect({ animation: 'pulse', particle: 'none' })).toBe('none');
  });
});
