/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  O CAMPO DE COR — amostra que abre o seletor, texto livre e sugestões
 *
 *  Quem não conhece código de cor precisa poder ESCOLHER, e quem conhece precisa
 *  poder DIGITAR (inclusive `oklch()`, que o seletor nativo não entende). Por isso o
 *  campo enviado é sempre o de texto, e o `<input type="color">` só o preenche.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE O SELETOR NATIVO NÃO É O CAMPO DO FORMULÁRIO
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Ele não tem estado VAZIO: sem valor, envia `#000000`. Nos formulários daqui,
 *  vazio quer dizer "usar o padrão" (a cor da raridade, o azul da plataforma), e um
 *  preto inventado gravaria uma escolha que ninguém fez.
 * ═══════════════════════════════════════════════════════════════════════════════
 */

export interface ColorSuggestion {
  label: string;
  value: string;
}

const HEX6 = /^#[0-9a-fA-F]{6}$/;
const HEX3 = /^#[0-9a-fA-F]{3}$/;
/** A mesma allowlist do `colorSchema` dos domínios: hexadecimal ou `oklch()`. */
const COLOR_VALUE = /^(#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})|oklch\(.+\))$/;

/** O valor pinta a amostra? Vazio e inválido não pintam (a amostra fica neutra). */
export function isPaintableColor(raw: string): boolean {
  return COLOR_VALUE.test(raw.trim());
}

/**
 * O valor que o seletor nativo consegue abrir. Ele só aceita `#rrggbb`: `#abc` é
 * expandido, e o resto (vazio, `oklch()`, `#rrggbbaa`) abre no `fallback` — que é o
 * exemplo do campo, a cor que o padrão já usaria.
 */
export function toPickerHex(raw: string, fallback: string): string {
  const trimmed = raw.trim();
  if (HEX6.test(trimmed)) return trimmed.toLowerCase();
  if (HEX3.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return HEX6.test(fallback) ? fallback.toLowerCase() : '#000000';
}

/** Mensagem do campo: a dica, ou o motivo de o valor digitado não valer. */
export function colorFieldMessage(raw: string, hint: string | undefined): string | undefined {
  if (raw.trim() === '' || isPaintableColor(raw)) return hint;
  return 'Valor inválido: use #rrggbb ou oklch(…)';
}
