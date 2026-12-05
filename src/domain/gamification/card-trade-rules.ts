import type { CardRarity } from './types';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Repetidas viram valor: a troca e o nível da carta (FASE 180 · ADR-635)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 *  A repetida era um número no canto ("×4") sem uso nenhum. Agora 3 cópias iguais se
 *  trocam por XP OU pela versão holográfica, e cada troca SOBE O NÍVEL da carta que
 *  fica — o "Nv. 3" que o álbum mostra é o histórico de quanto a pessoa investiu nela.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A PRIMEIRA CÓPIA NUNCA ENTRA NA TROCA
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Trocar exige 3 REPETIDAS, isto é, `quantity >= 4`. Com 3 cópias a troca levaria a
 *  carta do álbum junto — a coleção do evento (ADR-634) se desfaria e a carta-bônus
 *  ficaria com quem já não tem o conjunto. A regra é a mesma conferida no `UPDATE`
 *  condicional do serviço (`quantity >= 4`), não só na tela.
 *
 *  Só a versão COMUM troca: é nela que as repetidas se acumulam (a holográfica é a
 *  variante rara) e é ela que guarda o nível.
 */
export const CARD_TRADE_COST = 3;

/** Teto do nível: depois dele a troca continua pagando, só a etiqueta não sobe. */
export const CARD_MAX_LEVEL = 5;

export type CardTradeMode = 'XP' | 'FOIL';

export const CARD_TRADE_MODES: readonly CardTradeMode[] = ['XP', 'FOIL'];

/**
 * XP por troca, pela raridade: a comum vale pouco porque cai muito. A escada dobra a
 * cada raridade, como a chance de cair cai — trocar 3 míticas tem de valer mais do
 * que trocar 3 comuns, senão a raridade não pesa em nada.
 */
export const CARD_TRADE_XP: Readonly<Record<CardRarity, number>> = {
  COMMON: 15,
  RARE: 30,
  EPIC: 60,
  LEGENDARY: 120,
  MYTHIC: 250,
};

export function isCardTradeMode(value: unknown): value is CardTradeMode {
  return typeof value === 'string' && (CARD_TRADE_MODES as readonly string[]).includes(value);
}

/** Quantas cópias a pessoa pode trocar sem perder a carta do álbum. */
export function tradableDuplicates(quantity: number): number {
  return Math.max(0, Math.floor(quantity) - 1);
}

export function canTradeDuplicates(quantity: number): boolean {
  return tradableDuplicates(quantity) >= CARD_TRADE_COST;
}

/** Quantas trocas cabem de uma vez — "dá para trocar 2 vezes". */
export function tradesAvailable(quantity: number): number {
  return Math.floor(tradableDuplicates(quantity) / CARD_TRADE_COST);
}

export function cardTradeXp(rarity: CardRarity): number {
  return CARD_TRADE_XP[rarity];
}

export function nextCardLevel(level: number): number {
  const current = Math.max(1, Math.floor(level));
  return Math.min(CARD_MAX_LEVEL, current + 1);
}

/** "Nv. 3" — e "Nv. 5 (máx.)" no teto, para a pessoa saber que não sobe mais. */
export function cardLevelLabel(level: number): string {
  const current = Math.min(CARD_MAX_LEVEL, Math.max(1, Math.floor(level)));
  return current >= CARD_MAX_LEVEL ? `Nv. ${current} (máx.)` : `Nv. ${current}`;
}

/**
 * O que falta para a próxima troca: "Falta 1 repetida" — ou `null` quando já dá.
 * A tela mostra isso no lugar do botão, para a repetida ter um alvo.
 */
export function duplicatesMissingLabel(quantity: number): string | null {
  if (canTradeDuplicates(quantity)) return null;
  const missing = CARD_TRADE_COST - tradableDuplicates(quantity);
  return missing === 1 ? 'Falta 1 repetida para trocar' : `Faltam ${missing} repetidas para trocar`;
}

/** A frase do resultado, do jeito que o aviso da tela e a auditoria a mostram. */
export function cardTradeResultMessage(input: {
  mode: CardTradeMode;
  cardName: string;
  xp: number;
  levelBefore: number;
  levelAfter: number;
}): string {
  const reward =
    input.mode === 'XP'
      ? `3 cópias de “${input.cardName}” viraram ${input.xp} XP`
      : `3 cópias de “${input.cardName}” viraram a versão holográfica`;
  const level = input.levelAfter > input.levelBefore ? ` A carta subiu para o nível ${input.levelAfter}.` : '';
  return `${reward}.${level}`;
}
