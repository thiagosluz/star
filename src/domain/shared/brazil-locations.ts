/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  CIDADE E ESTADO CONFERIDOS PELA LISTA DO IBGE (FASE 187 · ADR-669/670)
 *
 *  A cidade é conferida contra os municípios do IBGE DAQUELE estado, e o que se
 *  grava é o NOME OFICIAL e o CÓDIGO do IBGE. "goiania" vira "Goiânia" com
 *  5208707; "Gooaiss" é recusado com o motivo. O código é o que o filtro da vitrine
 *  compara — o nome é só o que se mostra.
 *
 *  ─── POR QUE A REGRA VALE SÓ PARA O BRASIL ──────────────────────────────────────
 *  O evento guarda o país. A lista do IBGE não diz nada sobre Lisboa; fora do Brasil
 *  cidade e estado continuam abertos (`resolveEventLocation` com `country` ≠ BR).
 *
 *  Este módulo carrega a lista inteira (~140 KB): é para o SERVIDOR. A tela recebe
 *  só as cidades do estado escolhido, pela página ou pela rota
 *  `/api/localidades/municipios?uf=`.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
// O atributo é exigido quando o módulo roda em ESM nativo (o Playwright carrega o
// domínio assim pelos helpers do E2E); o bundler e o Vitest aceitam o import sem ele,
// e foi por isso que só o E2E acusou a falta.
import data from './ibge-municipios.json' with { type: 'json' };
import {
  brazilStateName,
  normalizePlaceName,
  parseBrazilState,
  type BrazilStateCode,
} from './brazil-states';

export type Municipality = { code: number; name: string };

const LIST = data.ufs as unknown as Record<BrazilStateCode, [number, string][]>;

const BY_UF = new Map<BrazilStateCode, Municipality[]>();
const BY_UF_NORMALIZED = new Map<BrazilStateCode, Map<string, Municipality>>();
const BY_CODE = new Map<number, Municipality & { uf: BrazilStateCode }>();

for (const [uf, rows] of Object.entries(LIST) as [BrazilStateCode, [number, string][]][]) {
  const list = rows.map(([code, name]) => ({ code, name }));
  BY_UF.set(uf, list);
  BY_UF_NORMALIZED.set(uf, new Map(list.map((item) => [normalizePlaceName(item.name), item])));
  for (const item of list) BY_CODE.set(item.code, { ...item, uf });
}

export const MUNICIPALITY_TOTAL: number = data.total;

export function municipalitiesOf(uf: string | null | undefined): readonly Municipality[] {
  const code = parseBrazilState(uf ?? null);
  return code ? (BY_UF.get(code) ?? []) : [];
}

export function municipalityByCode(code: number | null | undefined): (Municipality & { uf: BrazilStateCode }) | null {
  return code == null ? null : (BY_CODE.get(code) ?? null);
}

/** O município com esse nome NAQUELE estado, sem depender de acento nem de caixa. */
export function findMunicipality(uf: BrazilStateCode, name: string): Municipality | null {
  return BY_UF_NORMALIZED.get(uf)?.get(normalizePlaceName(name)) ?? null;
}

export type ResolvedLocation = {
  state: string | null;
  city: string | null;
  cityIbgeCode: number | null;
};

export type LocationResult =
  | ({ ok: true } & ResolvedLocation)
  | { ok: false; field: 'state' | 'city'; message: string };

/**
 * A regra de um par cidade × estado brasileiro.
 *
 *  • os dois vazios → nada a gravar;
 *  • estado fora das 27 → recusado;
 *  • cidade sem estado → recusado (a mesma "Bom Jesus" existe em cinco estados);
 *  • cidade que não é município daquele estado → recusado, com o nome do estado.
 */
export function resolveBrazilLocation(input: {
  state: string | null | undefined;
  city: string | null | undefined;
}): LocationResult {
  const rawState = input.state?.trim() || null;
  const rawCity = input.city?.trim() || null;

  if (!rawState && !rawCity) return { ok: true, state: null, city: null, cityIbgeCode: null };

  if (!rawState) {
    return { ok: false, field: 'state', message: 'Escolha o estado da cidade.' };
  }

  const uf = parseBrazilState(rawState);
  if (!uf) {
    return { ok: false, field: 'state', message: `Estado "${rawState}" não existe. Escolha um da lista.` };
  }

  if (!rawCity) return { ok: true, state: uf, city: null, cityIbgeCode: null };

  const municipality = findMunicipality(uf, rawCity);
  if (!municipality) {
    return {
      ok: false,
      field: 'city',
      message: `Cidade "${rawCity}" não encontrada em ${brazilStateName(uf)} (${uf}). Escolha uma cidade da lista.`,
    };
  }

  return { ok: true, state: uf, city: municipality.name, cityIbgeCode: municipality.code };
}

/**
 * O evento guarda o país; a lista do IBGE só vale para o Brasil. Sem país gravado,
 * o evento é brasileiro — é o que todo formulário da plataforma cria.
 */
export function resolveEventLocation(input: {
  country: string | null | undefined;
  state: string | null | undefined;
  city: string | null | undefined;
}): LocationResult {
  const country = input.country?.trim().toUpperCase() || null;
  if (country && country !== 'BR') {
    return {
      ok: true,
      state: input.state?.trim() || null,
      city: input.city?.trim() || null,
      cityIbgeCode: null,
    };
  }
  return resolveBrazilLocation(input);
}

// ───────────────────────────────────────────────────────────────────────────────
//  CORREÇÃO DOS DADOS GRAVADOS ANTES DA FASE (ADR-672)
// ───────────────────────────────────────────────────────────────────────────────

export type StoredLocation = {
  country?: string | null;
  state: string | null;
  city: string | null;
  cityIbgeCode: number | null;
};

export type LocationFixPlan =
  | { kind: 'keep' }
  | { kind: 'fix'; state: string | null; city: string | null; cityIbgeCode: number | null }
  | { kind: 'unresolved'; reason: string };

/** As UFs onde existe um município com esse nome (sem acento nem caixa). */
export function statesWithMunicipality(name: string): BrazilStateCode[] {
  const wanted = normalizePlaceName(name);
  const found: BrazilStateCode[] = [];
  for (const [uf, byName] of BY_UF_NORMALIZED) {
    if (byName.has(wanted)) found.push(uf);
  }
  return found;
}

/**
 * O que fazer com uma linha gravada antes da F187.
 *
 * Corrige só o que RECONHECE: "Goiás" → GO, "goiania" → Goiânia + código. Cidade sem
 * estado ganha o estado quando o nome existe em UM estado só ("Jataí" → GO); quando
 * existe em vários ("Bom Jesus"), não adivinha. O que não se reconhece fica como
 * está e volta com o motivo — apagar ou chutar perderia o que a pessoa digitou.
 */
export function planLocationFix(row: StoredLocation): LocationFixPlan {
  const country = row.country?.trim().toUpperCase() || null;
  if (country && country !== 'BR') return { kind: 'keep' };

  let state = row.state;
  if (!state?.trim() && row.city?.trim()) {
    const candidates = statesWithMunicipality(row.city);
    if (candidates.length === 1) {
      state = candidates[0]!;
    } else {
      return {
        kind: 'unresolved',
        reason:
          candidates.length === 0
            ? `Cidade "${row.city.trim()}" sem estado e fora da lista do IBGE.`
            : `Cidade "${row.city.trim()}" sem estado, e o nome existe em ${candidates.join(', ')}.`,
      };
    }
  }

  const resolved = resolveBrazilLocation({ state, city: row.city });
  if (!resolved.ok) return { kind: 'unresolved', reason: resolved.message };

  const same =
    resolved.state === row.state && resolved.city === row.city && resolved.cityIbgeCode === row.cityIbgeCode;
  return same
    ? { kind: 'keep' }
    : { kind: 'fix', state: resolved.state, city: resolved.city, cityIbgeCode: resolved.cityIbgeCode };
}
