/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  AS 27 UNIDADES DA FEDERAÇÃO (FASE 187 · ADR-669)
 *
 *  A lista é FECHADA e mora no código: é fixada pela Constituição, não muda com a
 *  frequência que justificaria consultar um serviço. O campo de estado deixou de
 *  ser texto livre porque "GO", "go", "Goiás", "GOIAS" e "Gooaiss" eram cinco
 *  estados diferentes para o filtro da vitrine.
 *
 *  A sigla é o que se GRAVA; o nome é o que se MOSTRA. `parseBrazilState` aceita as
 *  duas formas que uma pessoa digitaria (com ou sem acento, em qualquer caixa) e
 *  devolve a sigla — é ela que a rotina de correção usa nos dados antigos.
 * ═══════════════════════════════════════════════════════════════════════════════
 */

export type BrazilStateCode =
  | 'AC' | 'AL' | 'AP' | 'AM' | 'BA' | 'CE' | 'DF' | 'ES' | 'GO'
  | 'MA' | 'MT' | 'MS' | 'MG' | 'PA' | 'PB' | 'PR' | 'PE' | 'PI'
  | 'RJ' | 'RN' | 'RS' | 'RO' | 'RR' | 'SC' | 'SP' | 'SE' | 'TO';

export type BrazilState = { uf: BrazilStateCode; name: string };

/** Em ordem alfabética do NOME — é a ordem em que a lista aparece no formulário. */
export const BRAZIL_STATES: readonly BrazilState[] = [
  { uf: 'AC', name: 'Acre' },
  { uf: 'AL', name: 'Alagoas' },
  { uf: 'AP', name: 'Amapá' },
  { uf: 'AM', name: 'Amazonas' },
  { uf: 'BA', name: 'Bahia' },
  { uf: 'CE', name: 'Ceará' },
  { uf: 'DF', name: 'Distrito Federal' },
  { uf: 'ES', name: 'Espírito Santo' },
  { uf: 'GO', name: 'Goiás' },
  { uf: 'MA', name: 'Maranhão' },
  { uf: 'MT', name: 'Mato Grosso' },
  { uf: 'MS', name: 'Mato Grosso do Sul' },
  { uf: 'MG', name: 'Minas Gerais' },
  { uf: 'PA', name: 'Pará' },
  { uf: 'PB', name: 'Paraíba' },
  { uf: 'PR', name: 'Paraná' },
  { uf: 'PE', name: 'Pernambuco' },
  { uf: 'PI', name: 'Piauí' },
  { uf: 'RJ', name: 'Rio de Janeiro' },
  { uf: 'RN', name: 'Rio Grande do Norte' },
  { uf: 'RS', name: 'Rio Grande do Sul' },
  { uf: 'RO', name: 'Rondônia' },
  { uf: 'RR', name: 'Roraima' },
  { uf: 'SC', name: 'Santa Catarina' },
  { uf: 'SP', name: 'São Paulo' },
  { uf: 'SE', name: 'Sergipe' },
  { uf: 'TO', name: 'Tocantins' },
];

/**
 * A forma de comparar nomes digitados: sem acento, sem caixa, espaços colapsados e
 * hífen/apóstrofo tratados como espaço ("Pau-d'Arco" × "pau d arco").
 */
export function normalizePlaceName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[-'’`´.]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const BY_CODE = new Map(BRAZIL_STATES.map((state) => [state.uf, state]));
const BY_NAME = new Map(BRAZIL_STATES.map((state) => [normalizePlaceName(state.name), state]));

export function isBrazilStateCode(value: unknown): value is BrazilStateCode {
  return typeof value === 'string' && BY_CODE.has(value as BrazilStateCode);
}

/** "GO", "go", "Goiás", "GOIAS" → "GO". Qualquer outra coisa → `null`. */
export function parseBrazilState(value: string | null | undefined): BrazilStateCode | null {
  if (!value) return null;
  const trimmed = value.trim();
  const upper = trimmed.toUpperCase();
  if (isBrazilStateCode(upper)) return upper;
  return BY_NAME.get(normalizePlaceName(trimmed))?.uf ?? null;
}

export function brazilStateName(uf: string | null | undefined): string | null {
  return uf && isBrazilStateCode(uf) ? BY_CODE.get(uf)!.name : null;
}

/** "Goiás (GO)" — o rótulo da opção no formulário. */
export function brazilStateOptionLabel(state: BrazilState): string {
  return `${state.name} (${state.uf})`;
}
