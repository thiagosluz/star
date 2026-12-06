/**
 * Formatadores de data reaproveitados (FASE 171 · ADR-601)
 *
 * Construir um `Intl.DateTimeFormat` custa dezenas de microssegundos (carrega o fuso e o
 * idioma); usar um já pronto, quase nada. Por linha de programação, isso chegou a 17% da CPU da
 * página do evento. Sem importar nada, para que o domínio inteiro possa usar.
 */

/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  O FUSO QUANDO NINGUÉM DIZ QUAL (FASE 182 · ADR-638)
 * ─────────────────────────────────────────────────────────────────────────────
 *  Sem `timeZone`, o `Intl` usa o relógio do PROCESSO: UTC no contêiner, o fuso do
 *  navegador no cliente. Era assim que "enviada em 15:54" aparecia para um envio às
 *  12:54, e que o mesmo componente desenhava um texto no servidor e outro no navegador
 *  (erro de hidratação). A plataforma atende instituições brasileiras e o padrão do
 *  banco para evento e instituição é este fuso: quando o chamador não diz o fuso do
 *  EVENTO, vale o da plataforma — o mesmo dos dois lados.
 */
export const PLATFORM_TIME_ZONE = 'America/Bahia';

/** Fusos e formatos são poucos; o teto só impede que uma entrada inesperada acumule memória. */
export const MAX_CACHED_FORMATTERS = 500;

const formatters = new Map<string, Intl.DateTimeFormat>();

/**
 * Igual a `new Intl.DateTimeFormat(...)`, inclusive no erro de fuso inválido (que não é
 * guardado) — exceto que, sem `timeZone`, vale o `PLATFORM_TIME_ZONE`, e não o do processo.
 */
export function dateTimeFormat(
  locale: string,
  requested: Intl.DateTimeFormatOptions = {},
): Intl.DateTimeFormat {
  const options: Intl.DateTimeFormatOptions = requested.timeZone
    ? requested
    : { ...requested, timeZone: PLATFORM_TIME_ZONE };
  const key = `${locale}|${JSON.stringify(options)}`;
  const cached = formatters.get(key);
  if (cached) return cached;

  const created = new Intl.DateTimeFormat(locale, options);
  if (formatters.size >= MAX_CACHED_FORMATTERS) formatters.clear();
  formatters.set(key, created);
  return created;
}
