import type { CardRarity } from '@/domain/gamification/types';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  AS CORES DA CARTA PARA IMAGEM GERADA (Cartas · Fase 4)
 *
 *  A imagem do story e a prévia do link são desenhadas pelo `next/og` (satori), que
 *  não lê variáveis CSS. Estas são as MESMAS cores dos tokens de carta (moldura, gema, miolo) de
 *  `globals.css` — e uma trava em `design-system-guard.test.ts` confere que não
 *  divergem. Mudou a moldura no CSS? Mude aqui também, ou o teste avisa.
 *
 *  O satori não desenha `conic-gradient`: a Mítica vira o espectro em linha, no
 *  mesmo ângulo das outras molduras.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export const CARD_IMAGE_INNER = '#0b0f14';
export const CARD_IMAGE_INK = '#f1f5f9';
export const CARD_IMAGE_SPECTRUM = ['#ff6b9d', '#ffd36b', '#6bffb0', '#6bc8ff', '#c46bff', '#ff6b9d'] as const;

/** Paradas do degradê da moldura, como no CSS (`#cor` ou `#cor 50%`). */
export const CARD_IMAGE_FRAME_STOPS: Readonly<Record<Exclude<CardRarity, 'MYTHIC'>, readonly string[]>> = {
  COMMON: ['#9ca3af', '#4b5563 50%', '#6b7280'],
  RARE: ['#e2e8f0', '#64748b 45%', '#38bdf8'],
  EPIC: ['#c084fc', '#4c1d95 50%', '#a78bfa'],
  LEGENDARY: ['#fde68a', '#b45309 40%', '#fbbf24 70%', '#92400e'],
};

export const CARD_IMAGE_GEMS: Readonly<Record<CardRarity, string>> = {
  COMMON: '#cbd5e1',
  RARE: '#7dd3fc',
  EPIC: '#d8b4fe',
  LEGENDARY: '#fcd34d',
  MYTHIC: '#ffffff',
};

/** A moldura como `background` do satori. */
export function cardImageFrame(rarity: CardRarity): string {
  const stops = rarity === 'MYTHIC' ? CARD_IMAGE_SPECTRUM : CARD_IMAGE_FRAME_STOPS[rarity];
  return `linear-gradient(160deg, ${stops.join(', ')})`;
}
