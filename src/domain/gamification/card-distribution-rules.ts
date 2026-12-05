/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Quem ganha a carta, quantas vezes e com que chance (FASE 178 · ADR-627)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 *  O sorteio da F5 escolhe a raridade entre as cartas DO MESMO GATILHO. Com uma carta
 *  por gatilho — o caso comum —, a escolha não tem alternativa e a carta cai sempre:
 *  a "Guardião do Método" mítica saía em todo parecer, e o "Crachá do Pioneiro" a
 *  cada leitura do crachá (o álbum mostrava ×2). A raridade era só um rótulo.
 *
 *  Duas regras por carta, gravadas em `card_templates.triggerCondition` (JSON que já
 *  existia — sem migração):
 *    • `chance` (1–100): de cada vez que a carta é sorteada, em quantas ela cai. O
 *      padrão é 100, o comportamento de antes — carta gravada antes da fase não muda;
 *    • `perUser` (≥ 1): quantas cópias uma pessoa pode ter. Sem o campo, não há
 *      limite. Com 1 e uma tiragem de N, a carta é "das N primeiras pessoas" — a
 *      tiragem já é decidida no banco (`UPDATE ... WHERE mintedCount < maxSupply`).
 *
 *  O LIMITE é garantido no banco, não aqui: esta função só filtra o que já se sabe
 *  (as cópias lidas antes do sorteio). A decisão final acontece depois que a linha
 *  da carta está travada pela reserva da tiragem — ver `mintCard`.
 */
import type { CardTrigger } from '@/domain/gamification/types';
import { factForCardTrigger } from '@/domain/gamification/gamification-facts';

export interface CardDropRules {
  /** 1–100. */
  chancePercent: number;
  /** `null` = sem limite de cópias por pessoa. */
  perUserLimit: number | null;
}

export const DEFAULT_DROP_RULES: CardDropRules = { chancePercent: 100, perUserLimit: null };

/** Lê as regras do JSON livre do banco. Nunca lança: valor estranho vale o padrão. */
export function parseCardDropRules(condition: unknown): CardDropRules {
  const record = condition && typeof condition === 'object' ? (condition as Record<string, unknown>) : {};

  const chance = Number(record.chance);
  const chancePercent =
    Number.isFinite(chance) && chance >= 1 && chance <= 100 ? Math.floor(chance) : DEFAULT_DROP_RULES.chancePercent;

  const perUser = Number(record.perUser);
  const perUserLimit = Number.isFinite(perUser) && perUser >= 1 ? Math.floor(perUser) : null;

  return { chancePercent, perUserLimit };
}

/** A carta sorteada cai desta vez? `random` em [0, 1). */
export function passesDropChance(rules: CardDropRules, random: number): boolean {
  if (rules.chancePercent >= 100) return true;
  const roll = Number.isFinite(random) ? Math.min(Math.max(random, 0), 0.999999999) : 0;
  return roll * 100 < rules.chancePercent;
}

/** A pessoa ainda pode receber mais uma cópia? */
export function isUnderPerUserLimit(rules: CardDropRules, copiesOwned: number): boolean {
  if (rules.perUserLimit === null) return true;
  return Math.max(0, copiesOwned) < rules.perUserLimit;
}

// ───────────────────────────────────────────────────────────────────────────────
//  O formulário → a condição gravada
// ───────────────────────────────────────────────────────────────────────────────
/** Como o formulário pergunta o limite: três escolhas, não um número solto. */
export type CardDistribution = 'EVERY_TIME' | 'ONCE' | 'UP_TO';

export const CARD_DISTRIBUTION_LABELS: Readonly<Record<CardDistribution, string>> = {
  EVERY_TIME: 'Toda vez que o fato acontece',
  ONCE: 'Uma por pessoa',
  UP_TO: 'Até um número de cópias por pessoa',
};

export interface CardConditionInput {
  trigger: string;
  threshold: string | null;
  streak: string | null;
  level: string | null;
  chance: string | null;
  distribution: string | null;
  perUserMax: string | null;
}

export interface CardConditionError {
  field: string;
  message: string;
}

export type CardConditionResult =
  | { ok: true; condition: Record<string, number> }
  | { ok: false; errors: CardConditionError[] };

function readInt(value: string | null): number | null {
  if (value === null || value.trim() === '') return null;
  const numeric = Number(value);
  return Number.isInteger(numeric) ? numeric : Number.NaN;
}

/**
 * Monta a condição gravada a partir do formulário — e RECUSA o que faria a carta
 * nunca cair.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  O CAMPO VAZIO ERA ZERO, E ZERO É "NUNCA" (defeito real, FASE 178 · A5)
 * ─────────────────────────────────────────────────────────────────────────────
 *  A action lia o limiar com `toInt(..., 0)`. Com o campo em branco, a carta de
 *  "Meta de XP" era gravada com `threshold: 0`, e o motor exige CRUZAR o limiar
 *  (`antes < 0 ≤ depois`) — impossível. A carta ficava no catálogo, ativa, e não
 *  caía para ninguém; o organizador só descobria quando ninguém a tinha. O mesmo
 *  com a ofensiva. Agora a falta é dita ao salvar, no campo certo.
 */
export function buildCardTriggerCondition(input: CardConditionInput): CardConditionResult {
  const errors: CardConditionError[] = [];
  const condition: Record<string, number> = {};
  const fact = factForCardTrigger(input.trigger as CardTrigger);

  if (fact?.condition === 'threshold') {
    const threshold = readInt(input.threshold);
    if (threshold === null || !(threshold >= 1)) {
      errors.push({
        field: 'conditionThreshold',
        message: 'Informe a meta de XP (a partir de 1): sem ela a carta nunca cai.',
      });
    } else condition.threshold = threshold;
  }

  if (fact?.condition === 'streak') {
    const streak = readInt(input.streak);
    if (streak === null || !(streak >= 2)) {
      errors.push({
        field: 'conditionStreak',
        message: 'Informe quantos dias seguidos (a partir de 2): sem isso a carta nunca cai.',
      });
    } else condition.streak = streak;
  }

  if (fact?.condition === 'level') {
    /** Em branco é "qualquer subida de nível" — escolha válida, não esquecimento. */
    const level = readInt(input.level);
    if (level !== null && !(level >= 2)) {
      errors.push({ field: 'conditionLevel', message: 'O nível precisa ser 2 ou mais (ou fique em branco).' });
    } else if (level !== null) condition.level = level;
  }

  const chance = readInt(input.chance);
  if (chance !== null && !(chance >= 1 && chance <= 100)) {
    errors.push({ field: 'dropChance', message: 'A chance de cair vai de 1 a 100%.' });
  } else if (chance !== null && chance < 100) {
    /** 100 é o padrão e não é gravado: carta antiga e carta nova "100%" são iguais. */
    condition.chance = chance;
  }

  const distribution = (input.distribution ?? 'EVERY_TIME') as CardDistribution;
  if (distribution === 'ONCE') condition.perUser = 1;
  if (distribution === 'UP_TO') {
    const max = readInt(input.perUserMax);
    if (max === null || !(max >= 2)) {
      errors.push({ field: 'perUserMax', message: 'Informe o máximo de cópias por pessoa (a partir de 2).' });
    } else condition.perUser = max;
  }

  return errors.length > 0 ? { ok: false, errors } : { ok: true, condition };
}

/** O que o formulário de edição deve mostrar a partir do que está gravado. */
export function distributionFromRules(rules: CardDropRules): { distribution: CardDistribution; perUserMax: number | null } {
  if (rules.perUserLimit === null) return { distribution: 'EVERY_TIME', perUserMax: null };
  if (rules.perUserLimit === 1) return { distribution: 'ONCE', perUserMax: null };
  return { distribution: 'UP_TO', perUserMax: rules.perUserLimit };
}

/**
 * A regra em uma linha, para o catálogo do organizador: "cai em 25% das vezes ·
 * uma por pessoa · só as 10 primeiras pessoas". Vazio quando nada restringe.
 */
export function describeCardDistribution(input: { condition: unknown; maxSupply: number }): string {
  const rules = parseCardDropRules(input.condition);
  const parts: string[] = [];

  if (rules.chancePercent < 100) parts.push(`cai em ${rules.chancePercent}% das vezes`);
  if (rules.perUserLimit === 1) {
    parts.push(input.maxSupply > 0 ? `só as ${input.maxSupply} primeiras pessoas` : 'uma por pessoa');
  } else if (rules.perUserLimit !== null) {
    parts.push(`até ${rules.perUserLimit} cópias por pessoa`);
  }

  return parts.join(' · ');
}
