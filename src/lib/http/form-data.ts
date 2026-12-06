/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  HTTP / SERVER ACTIONS — Parsers seguros de FormData (FASE 117 · ADR-473)
 *
 *  HTML `<form>` não distingue ausência de string vazia. Concentrar os parsers
 *  aqui elimina cópias locais de `nullable`, `toInt` e `toDate` nas Server Actions.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { isValidTimeZone, zonedWallTimeToInstant } from '@/domain/events/scheduling-rules';

/** Extrai texto aparado; entradas ausentes ou `File` viram string vazia. */
export function formText(value: FormDataEntryValue | null | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** Converte string vazia ou ausente em `null`. */
export function formNullableText(value: FormDataEntryValue | null | undefined): string | null {
  const text = formText(value);
  return text.length > 0 ? text : null;
}

/** Inteiro truncado com valor padrão quando ausente, vazio ou não numérico. */
export function formInt(value: FormDataEntryValue | null | undefined, fallback = 0): number {
  const text = formNullableText(value);
  if (!text) return fallback;

  const numeric = Number(text);
  return Number.isFinite(numeric) ? Math.trunc(numeric) : fallback;
}

/** Inteiro opcional: campo vazio vira `null`, nunca `0`. */
export function formNullableInt(value: FormDataEntryValue | null | undefined): number | null {
  const text = formNullableText(value);
  if (!text) return null;

  const numeric = Number(text);
  return Number.isFinite(numeric) ? Math.trunc(numeric) : null;
}

/** Checkbox HTML (`"on"`, `"true"`, `"1"`). */
export function formBoolean(value: FormDataEntryValue | null | undefined): boolean {
  const text = formText(value).toLowerCase();
  return text === 'on' || text === 'true' || text === '1';
}

/**
 * O fuso que veio do formulário, se for um fuso IANA conhecido; senão, `UTC`.
 * Para o fuso que o ORGANIZADOR digita (cadastro do evento) use a validação explícita
 * — aqui é o fuso que a própria tela mandou em campo oculto.
 */
export function formTimeZone(value: FormDataEntryValue | null | undefined): string {
  const text = formNullableText(value);
  return text && isValidTimeZone(text) ? text : 'UTC';
}

/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  HORA DE PAREDE → INSTANTE, NO FUSO DO EVENTO (FASE 182 · ADR-638)
 * ─────────────────────────────────────────────────────────────────────────────
 *  O `<input type="datetime-local">` manda "2026-12-18T09:00", sem fuso. `new Date()`
 *  lê esse texto no relógio do PROCESSO — UTC no contêiner —, e o evento das 09:00
 *  era gravado às 06:00 de Salvador. Em desenvolvimento (UTC−3) o defeito some, por
 *  isso ele chegou à F181 sem que nenhum teste o visse. Este é o ÚNICO leitor de data
 *  e hora de formulário: o `formDate` ingênuo foi removido para não ser reaproveitado.
 */
export function formZonedDateTime(
  value: FormDataEntryValue | null | undefined,
  timeZone: string,
): { ok: true; date: Date | null } | { ok: false; message: string } {
  const text = formNullableText(value);
  if (!text) return { ok: true, date: null };

  const date = zonedWallTimeToInstant(text, timeZone);
  if (!date) {
    return {
      ok: false,
      message: `A data "${text}" não é válida (use o formato do campo, ex.: 2026-12-01T18:00).`,
    };
  }

  return { ok: true, date };
}
