/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO COMPARTILHADO — Normalização textual (FASE 117 · ADR-472)
 * ═══════════════════════════════════════════════════════════════════════════════
 */

/** Remove marcas diacríticas (acentos) preservando caixa e demais caracteres. */
export function stripDiacritics(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/**
 * Escolhe singular ou plural em português a partir da contagem.
 * Evita construções mecânicas como `"1 evento(s)"` ou `"2 inscrição(ões)"`.
 */
export function pluralWordPt(count: number, singular: string, plural: string): string {
  return Math.abs(count) === 1 ? singular : plural;
}

/** Formata contagem + substantivo em português natural (`"1 evento"`, `"0 eventos"`, `"2 eventos"`). */
export function pluralPt(count: number, singular: string, plural: string): string {
  return `${count} ${pluralWordPt(count, singular, plural)}`;
}
