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

// ─── Concordância com o número (FASE 173 · ADR-608) ──────────────────────────────────
/**
 * Marcas de plural aceitas e como cada uma vira o plural. "(a)" de gênero não entra: é escolha
 * de linguagem inclusiva, não conta.
 */
const MARCA_DE_PLURAL = /(\p{L}+)\((s|es|ns|ões|is|m)\)/gu;
const NUMERO = /\d+(?:[.,]\d+)*/g;

function plural(palavra: string, marca: string): string {
  if (marca === 'ns') return palavra.endsWith('m') ? `${palavra.slice(0, -1)}ns` : `${palavra}ns`;
  if (marca === 'ões') return palavra.endsWith('ão') ? `${palavra.slice(0, -2)}ões` : `${palavra}ões`;
  if (marca === 'is') return palavra.endsWith('l') ? `${palavra.slice(0, -1)}is` : `${palavra}is`;
  return `${palavra}${marca}`;
}

/**
 * Resolve "3 certificado(s) emitido(s)" em "3 certificados emitidos". Cada marca concorda com o
 * ÚLTIMO número escrito antes dela; sem número antes, fica no plural. Por isso o texto deve ser
 * a frase inteira, já com os números: "1 inscrição(ões) · 2 vaga(s)" sai certo nas duas partes.
 */
export function concordarPt(texto: string): string {
  return texto.replace(MARCA_DE_PLURAL, (_, palavra: string, marca: string, posicao: number) => {
    const numeros = texto.slice(0, posicao).match(NUMERO);
    const ultimo = numeros?.at(-1);
    return ultimo === '1' ? palavra : plural(palavra, marca);
  });
}
