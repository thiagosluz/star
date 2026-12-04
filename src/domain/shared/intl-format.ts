/**
 * Formatadores de data reaproveitados (FASE 171 · ADR-601)
 *
 * Construir um `Intl.DateTimeFormat` custa dezenas de microssegundos (carrega o fuso e o
 * idioma); usar um já pronto, quase nada. Por linha de programação, isso chegou a 17% da CPU da
 * página do evento. Sem importar nada, para que o domínio inteiro possa usar.
 */

/** Fusos e formatos são poucos; o teto só impede que uma entrada inesperada acumule memória. */
export const MAX_CACHED_FORMATTERS = 500;

const formatters = new Map<string, Intl.DateTimeFormat>();

/** Igual a `new Intl.DateTimeFormat(...)`, inclusive no erro de fuso inválido (que não é guardado). */
export function dateTimeFormat(
  locale: string,
  options: Intl.DateTimeFormatOptions = {},
): Intl.DateTimeFormat {
  const key = `${locale}|${JSON.stringify(options)}`;
  const cached = formatters.get(key);
  if (cached) return cached;

  const created = new Intl.DateTimeFormat(locale, options);
  if (formatters.size >= MAX_CACHED_FORMATTERS) formatters.clear();
  formatters.set(key, created);
  return created;
}
