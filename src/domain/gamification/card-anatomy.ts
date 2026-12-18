import type { CardRarity } from '@/domain/gamification/types';
import { CARD_MAX_LEVEL } from '@/domain/gamification/card-trade-rules';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  ANATOMIA DA CARTA — a régua comum da web e do app (Cartas · Fase 1)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A RARIDADE SE LÊ PELA MOLDURA, NÃO PELO SELO
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Antes, uma Lendária e uma Comum só se diferenciavam por uma etiqueta de texto e
 *  um anel quase transparente. Agora cada raridade tem um MATERIAL de moldura
 *  (grafite, prata, ametista, ouro, prisma) e um número de GEMAS (1 a 5): dá para
 *  saber o valor da carta de relance, a um palmo de distância, sem ler nada.
 *
 *  O holográfico (foil) é outra dimensão: qualquer raridade pode tê-lo, e ele
 *  vive sobre a ARTE — a moldura continua dizendo a raridade.
 *
 *  O app (koveno-mobile) espelha estas regras em `lib/core/theme/koveno_card_tiers.dart`
 *  e as cores em `docs/cartas-anatomia.md`. Mudou aqui, muda lá.
 * ═══════════════════════════════════════════════════════════════════════════════
 */

/** Gemas por raridade: a ordem da raridade, de 1 a 5. */
export const RARITY_GEMS: Readonly<Record<CardRarity, number>> = {
  COMMON: 1,
  RARE: 2,
  EPIC: 3,
  LEGENDARY: 4,
  MYTHIC: 5,
};

/** As gemas como texto (`◆◆◆`) — o que a carta mostra no rodapé. */
export function cardGems(rarity: CardRarity): string {
  return '◆'.repeat(RARITY_GEMS[rarity]);
}

/**
 * Marcadores de nível: quantos acesos de quantos.
 *
 * O nível chega do banco e sobe com a troca de repetidas (até `CARD_MAX_LEVEL`).
 * Um valor fora da faixa não quebra a carta: é preso entre 1 e o máximo.
 */
export function cardLevelPips(level: number): { filled: number; total: number } {
  const safe = Number.isFinite(level) ? Math.trunc(level) : 1;
  return { filled: Math.min(CARD_MAX_LEVEL, Math.max(1, safe)), total: CARD_MAX_LEVEL };
}

/**
 * Número da carta na coleção (`#005/008`).
 *
 * Três dígitos porque uma coleção de evento raramente passa de cem cartas, e o
 * zero à esquerda é a convenção de carta impressa. Acima de 999 o número aparece
 * inteiro — nunca truncado. Sem número válido, a carta simplesmente não o mostra.
 */
export function collectorNumberLabel(number: number | null | undefined, total: number | null | undefined): string | null {
  if (!number || !total || number < 1 || total < 1 || number > total) return null;
  const pad = (value: number) => String(value).padStart(3, '0');
  return `#${pad(number)}/${pad(total)}`;
}
