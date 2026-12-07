/**
 * FASE 187 — cidade e estado conferidos pela lista do IBGE (regras puras).
 *
 *  • o estado é uma das 27 UFs, e as formas que alguém digitaria viram a sigla (ADR-669);
 *  • a cidade precisa ser município DAQUELE estado, e grava-se o nome oficial e o código;
 *  • fora do Brasil, cidade e estado continuam abertos;
 *  • a correção dos dados antigos só corrige o que reconhece (ADR-672).
 */
import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';

import {
  BRAZIL_STATES,
  brazilStateOptionLabel,
  normalizePlaceName,
  parseBrazilState,
} from '../../src/domain/shared/brazil-states';
import {
  MUNICIPALITY_TOTAL,
  municipalitiesOf,
  municipalityByCode,
  planLocationFix,
  resolveBrazilLocation,
  resolveEventLocation,
  statesWithMunicipality,
} from '../../src/domain/shared/brazil-locations';
import { validatePublicProfile } from '../../src/domain/platform/platform-rules';
import { GET } from '../../src/app/api/localidades/municipios/route';

describe('as 27 UFs (ADR-669)', () => {
  it('a lista tem 27 estados, siglas únicas, em ordem alfabética do nome', () => {
    expect(BRAZIL_STATES).toHaveLength(27);
    expect(new Set(BRAZIL_STATES.map((state) => state.uf)).size).toBe(27);
    const names = BRAZIL_STATES.map((state) => state.name);
    expect([...names].sort((a, b) => a.localeCompare(b, 'pt-BR'))).toEqual(names);
    expect(brazilStateOptionLabel({ uf: 'GO', name: 'Goiás' })).toBe('Goiás (GO)');
  });

  it('"GO", "go", "Goiás", "GOIAS" e " goias " são o MESMO estado; "Gooaiss" não é estado', () => {
    for (const typed of ['GO', 'go', 'Goiás', 'GOIAS', ' goias ']) {
      expect(parseBrazilState(typed), typed).toBe('GO');
    }
    expect(parseBrazilState('Gooaiss')).toBeNull();
    expect(parseBrazilState('')).toBeNull();
    expect(parseBrazilState(null)).toBeNull();
    expect(parseBrazilState('são paulo')).toBe('SP');
  });

  it('a comparação ignora acento, caixa, hífen e apóstrofo', () => {
    expect(normalizePlaceName("  Pau-d'Arco ")).toBe('pau d arco');
    expect(normalizePlaceName('GOIÂNIA')).toBe('goiania');
  });
});

describe('a lista de municípios do IBGE (ADR-670)', () => {
  it('traz todos os municípios, com cada estado preenchido', () => {
    expect(MUNICIPALITY_TOTAL).toBeGreaterThanOrEqual(5500);
    const sum = BRAZIL_STATES.reduce((total, state) => total + municipalitiesOf(state.uf).length, 0);
    expect(sum).toBe(MUNICIPALITY_TOTAL);
    for (const state of BRAZIL_STATES) expect(municipalitiesOf(state.uf).length, state.uf).toBeGreaterThan(0);
  });

  it('o código leva ao município e ao estado', () => {
    expect(municipalityByCode(2927408)).toEqual({ code: 2927408, name: 'Salvador', uf: 'BA' });
    expect(municipalityByCode(5208707)?.name).toBe('Goiânia');
    expect(municipalityByCode(1)).toBeNull();
  });

  it('o mesmo nome em vários estados aparece em todos eles', () => {
    expect(statesWithMunicipality('jatai')).toEqual(['GO']);
    expect(statesWithMunicipality('Bom Jesus').length).toBeGreaterThan(1);
  });
});

describe('cidade × estado (ADR-669)', () => {
  it('"goiania" em "Goiás" grava a sigla, o nome oficial e o código', () => {
    expect(resolveBrazilLocation({ state: 'Goiás', city: 'goiania' })).toEqual({
      ok: true,
      state: 'GO',
      city: 'Goiânia',
      cityIbgeCode: 5208707,
    });
  });

  it('os dois vazios não gravam nada, e só o estado grava só o estado', () => {
    expect(resolveBrazilLocation({ state: '', city: '  ' })).toEqual({
      ok: true,
      state: null,
      city: null,
      cityIbgeCode: null,
    });
    expect(resolveBrazilLocation({ state: 'ba', city: null })).toEqual({
      ok: true,
      state: 'BA',
      city: null,
      cityIbgeCode: null,
    });
  });

  it('recusa estado fora da lista, cidade sem estado e cidade de outro estado — com o motivo', () => {
    expect(resolveBrazilLocation({ state: 'Gooaiss', city: 'Goiânia' })).toMatchObject({
      ok: false,
      field: 'state',
      message: 'Estado "Gooaiss" não existe. Escolha um da lista.',
    });
    expect(resolveBrazilLocation({ state: null, city: 'Salvador' })).toMatchObject({
      ok: false,
      field: 'state',
      message: 'Escolha o estado da cidade.',
    });
    expect(resolveBrazilLocation({ state: 'GO', city: 'Salvador' })).toMatchObject({
      ok: false,
      field: 'city',
      message: 'Cidade "Salvador" não encontrada em Goiás (GO). Escolha uma cidade da lista.',
    });
  });

  it('evento fora do Brasil mantém cidade e estado abertos; sem país, é do Brasil', () => {
    expect(resolveEventLocation({ country: 'PT', state: 'Lisboa', city: 'Lisboa' })).toEqual({
      ok: true,
      state: 'Lisboa',
      city: 'Lisboa',
      cityIbgeCode: null,
    });
    expect(resolveEventLocation({ country: null, state: 'Lisboa', city: 'Lisboa' }).ok).toBe(false);
    expect(resolveEventLocation({ country: 'br', state: 'BA', city: 'salvador' })).toMatchObject({
      ok: true,
      city: 'Salvador',
      cityIbgeCode: 2927408,
    });
  });

  it('o perfil da instituição passa pela mesma regra', () => {
    expect(validatePublicProfile({ state: 'GOIAS', city: 'jataí' }).normalized).toMatchObject({
      state: 'GO',
      city: 'Jataí',
      cityIbgeCode: 5211909,
    });
    expect(validatePublicProfile({ state: 'GO', city: 'Gooaiss' })).toMatchObject({
      valid: false,
      errors: ['Cidade "Gooaiss" não encontrada em Goiás (GO). Escolha uma cidade da lista.'],
    });
  });
});

describe('a correção dos dados antigos (ADR-672)', () => {
  it('corrige o que reconhece e mantém o que já está certo', () => {
    expect(planLocationFix({ state: 'Goiás', city: 'goiania', cityIbgeCode: null })).toEqual({
      kind: 'fix',
      state: 'GO',
      city: 'Goiânia',
      cityIbgeCode: 5208707,
    });
    expect(planLocationFix({ state: 'BA', city: 'Salvador', cityIbgeCode: 2927408 })).toEqual({ kind: 'keep' });
    expect(planLocationFix({ country: 'PT', state: 'x', city: 'y', cityIbgeCode: null })).toEqual({ kind: 'keep' });
  });

  it('cidade sem estado ganha o estado só quando o nome existe em UM estado', () => {
    expect(planLocationFix({ state: null, city: 'Jataí', cityIbgeCode: null })).toMatchObject({
      kind: 'fix',
      state: 'GO',
    });
    const ambiguous = planLocationFix({ state: null, city: 'Bom Jesus', cityIbgeCode: null });
    expect(ambiguous.kind).toBe('unresolved');
    expect(ambiguous.kind === 'unresolved' && ambiguous.reason).toMatch(/sem estado, e o nome existe em/);
  });

  it('o que não reconhece volta com o motivo, sem palpite', () => {
    expect(planLocationFix({ state: 'GO', city: 'Gooaiss', cityIbgeCode: null })).toEqual({
      kind: 'unresolved',
      reason: 'Cidade "Gooaiss" não encontrada em Goiás (GO). Escolha uma cidade da lista.',
    });
  });
});

describe('a rota das cidades de um estado (ADR-671)', () => {
  it('devolve as cidades do estado, com cache de um dia', async () => {
    const response = GET(new NextRequest('http://localhost/api/localidades/municipios?uf=go'));
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('public, max-age=86400');
    const body = (await response.json()) as { uf: string; municipios: string[] };
    expect(body.uf).toBe('GO');
    expect(body.municipios).toContain('Goiânia');
    expect(body.municipios).not.toContain('Salvador');
  });

  it('recusa estado inválido com 400', async () => {
    const response = GET(new NextRequest('http://localhost/api/localidades/municipios?uf=XX'));
    expect(response.status).toBe(400);
  });
});
