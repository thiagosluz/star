import type { CardRarity } from '@/domain/gamification/types';
import { CARD_RARITIES } from '@/domain/gamification/types';
import { RARITY_LABELS } from '@/domain/gamification/card-rules';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  O MOMENTO DE GANHAR — revelação em tela cheia (Cartas · Fase 3)
 *
 *  Antes, a carta nova aparecia no álbum sem que ninguém visse a chegada. Agora
 *  cada concessão soma 1 a `UserCard.toReveal`; a próxima vez que a pessoa abre
 *  o álbum (web) ou o app, as cartas chegam viradas, brilham na cor da raridade e
 *  giram — a mais rara por último, porque o suspense é a graça.
 *
 *  Regras puras, espelhadas no app (`lib/features/participant/domain/card_reveal.dart`).
 * ═══════════════════════════════════════════════════════════════════════════════
 */

export interface RevealEntry {
  userCardId: string;
  slug: string;
  name: string;
  rarity: CardRarity;
  isFoil: boolean;
  /** Cópias ainda não vistas desta variante. */
  copies: number;
  /** Primeira vez no álbum: todas as cópias que existem são as não vistas. */
  isNew: boolean;
}

/** A ordem da revelação: da menos à mais rara; a holográfica depois da comum. */
export function orderReveal<T extends Pick<RevealEntry, 'rarity' | 'isFoil' | 'name'>>(entries: readonly T[]): T[] {
  const rank = (rarity: CardRarity) => CARD_RARITIES.indexOf(rarity);
  return [...entries].sort(
    (a, b) => rank(a.rarity) - rank(b.rarity) || Number(a.isFoil) - Number(b.isFoil) || a.name.localeCompare(b.name),
  );
}

/** Título do pacote: uma carta ou várias. */
export function revealHeadline(entries: readonly Pick<RevealEntry, 'copies'>[]): string {
  const total = entries.reduce((sum, entry) => sum + Math.max(1, entry.copies), 0);
  return total === 1 ? 'Você ganhou uma carta!' : `Você ganhou ${total} cartas!`;
}

/** O selo sob a carta revelada. */
export function revealBadge(entry: Pick<RevealEntry, 'isNew' | 'isFoil' | 'copies' | 'rarity'>): string {
  const parts = [entry.isNew ? 'Nova' : entry.copies > 1 ? `Repetida ×${entry.copies}` : 'Repetida', RARITY_LABELS[entry.rarity]];
  if (entry.isFoil) parts.push('Holográfica');
  return parts.join(' · ');
}

/**
 * Quanto a carta brilha virada antes de girar (ms). A espera cresce com a
 * raridade: uma Mítica que gira na hora desperdiça o momento.
 */
export const REVEAL_SUSPENSE_MS: Readonly<Record<CardRarity, number>> = {
  COMMON: 500,
  RARE: 750,
  EPIC: 1000,
  LEGENDARY: 1400,
  MYTHIC: 1800,
};

/** Raridades que ganham a explosão de luz ao girar. */
export function revealCelebrates(rarity: CardRarity): boolean {
  return rarity === 'EPIC' || rarity === 'LEGENDARY' || rarity === 'MYTHIC';
}
