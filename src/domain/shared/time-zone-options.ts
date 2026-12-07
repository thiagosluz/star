/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  O FUSO POR LISTA, NÃO POR TEXTO (FASE 183 · ADR-648)
 * ═══════════════════════════════════════════════════════════════════════════════
 *  O campo "Fuso horário" era texto livre: quem organiza precisava saber que o nome
 *  é `America/Bahia`. Desde a F182 o fuso decide em que hora a data digitada cai, então
 *  um erro de digitação aqui desloca o evento inteiro.
 *
 *  A lista cobre os fusos do Brasil, cada um pelo NOME de uma cidade que a pessoa
 *  reconhece e com o deslocamento escrito. O deslocamento é fixo no texto porque o
 *  Brasil não tem horário de verão desde 2019; se voltar a ter, o rótulo é o único
 *  lugar a mudar.
 *
 *  Um fuso já gravado que não está na lista (evento no exterior, dado antigo) entra
 *  como opção própria, e a tela nunca troca o valor em silêncio.
 */

export interface TimeZoneOption {
  value: string;
  label: string;
}

export const BRAZIL_TIME_ZONES: readonly TimeZoneOption[] = [
  { value: 'America/Sao_Paulo', label: 'Brasília, São Paulo, Rio, Sul e Sudeste (UTC−3)' },
  { value: 'America/Bahia', label: 'Salvador, Bahia (UTC−3)' },
  { value: 'America/Recife', label: 'Recife, Pernambuco e Paraíba (UTC−3)' },
  { value: 'America/Fortaleza', label: 'Fortaleza, Ceará, Piauí, Maranhão e Rio Grande do Norte (UTC−3)' },
  { value: 'America/Maceio', label: 'Maceió, Alagoas e Sergipe (UTC−3)' },
  { value: 'America/Belem', label: 'Belém, Pará e Amapá (UTC−3)' },
  { value: 'America/Santarem', label: 'Santarém, oeste do Pará (UTC−3)' },
  { value: 'America/Araguaina', label: 'Palmas, Tocantins (UTC−3)' },
  { value: 'America/Noronha', label: 'Fernando de Noronha (UTC−2)' },
  { value: 'America/Manaus', label: 'Manaus, Amazonas (UTC−4)' },
  { value: 'America/Cuiaba', label: 'Cuiabá, Mato Grosso (UTC−4)' },
  { value: 'America/Campo_Grande', label: 'Campo Grande, Mato Grosso do Sul (UTC−4)' },
  { value: 'America/Porto_Velho', label: 'Porto Velho, Rondônia (UTC−4)' },
  { value: 'America/Boa_Vista', label: 'Boa Vista, Roraima (UTC−4)' },
  { value: 'America/Rio_Branco', label: 'Rio Branco, Acre (UTC−5)' },
  { value: 'America/Eirunepe', label: 'Eirunepé, sudoeste do Amazonas (UTC−5)' },
];

/** As opções do campo, garantindo que o valor atual esteja entre elas. */
export function timeZoneOptionsFor(current: string | null | undefined): TimeZoneOption[] {
  const valor = current?.trim();
  if (!valor || BRAZIL_TIME_ZONES.some((option) => option.value === valor)) {
    return [...BRAZIL_TIME_ZONES];
  }
  return [{ value: valor, label: `${valor} (fuso gravado)` }, ...BRAZIL_TIME_ZONES];
}

/**
 * A forma curta para RODAPÉ e legenda: "horário de Salvador (UTC−3)" (F184 · P8).
 *
 * A programação dizia "Horários em America/Bahia" — o identificador técnico na
 * frente do participante. O rótulo longo da lista ("Brasília, São Paulo, Rio, Sul e
 * Sudeste") é para ESCOLHER; para LER basta a primeira cidade e o deslocamento. Fuso
 * fora da lista fica como está: inventar uma cidade seria pior que o identificador.
 */
export function timeZoneShortLabel(value: string, startOfSentence = false): string {
  const label = shortLabel(value);
  return startOfSentence ? `H${label.slice(1)}` : label;
}

function shortLabel(value: string): string {
  const option = BRAZIL_TIME_ZONES.find((entry) => entry.value === value);
  if (!option) return `horário de ${value}`;
  const offset = option.label.match(/\((UTC[^)]*)\)\s*$/)?.[1] ?? '';
  const city = option.label.replace(/\s*\([^)]*\)\s*$/, '').split(',')[0]!.trim();
  return offset ? `horário de ${city} (${offset})` : `horário de ${city}`;
}

/** O nome que a pessoa entende ("Salvador, Bahia (UTC−3)") ou o identificador cru. */
export function timeZoneLabel(value: string): string {
  return BRAZIL_TIME_ZONES.find((option) => option.value === value)?.label ?? value;
}

/**
 * O fuso da capital de cada estado — a SUGESTÃO quando a organização escolhe o estado
 * (F188 · S17). É sugestão, não regra: Mato Grosso do Sul e oeste do Pará, sudoeste do
 * Amazonas e Noronha têm cidades em outro fuso, e a tela nunca troca uma escolha que a
 * pessoa já fez no campo do fuso.
 */
const STATE_TIME_ZONES: Readonly<Record<string, string>> = {
  AC: 'America/Rio_Branco',
  AL: 'America/Maceio',
  AP: 'America/Belem',
  AM: 'America/Manaus',
  BA: 'America/Bahia',
  CE: 'America/Fortaleza',
  DF: 'America/Sao_Paulo',
  ES: 'America/Sao_Paulo',
  GO: 'America/Sao_Paulo',
  MA: 'America/Fortaleza',
  MT: 'America/Cuiaba',
  MS: 'America/Campo_Grande',
  MG: 'America/Sao_Paulo',
  PA: 'America/Belem',
  PB: 'America/Recife',
  PR: 'America/Sao_Paulo',
  PE: 'America/Recife',
  PI: 'America/Fortaleza',
  RJ: 'America/Sao_Paulo',
  RN: 'America/Fortaleza',
  RS: 'America/Sao_Paulo',
  RO: 'America/Porto_Velho',
  RR: 'America/Boa_Vista',
  SC: 'America/Sao_Paulo',
  SP: 'America/Sao_Paulo',
  SE: 'America/Maceio',
  TO: 'America/Araguaina',
};

export function suggestedTimeZoneForState(uf: string | null | undefined): string | null {
  return uf ? (STATE_TIME_ZONES[uf.trim().toUpperCase()] ?? null) : null;
}
