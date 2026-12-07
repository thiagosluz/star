/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  GERAR A LISTA DE MUNICÍPIOS DO IBGE (FASE 187)
 *
 *      npm run ibge:municipios
 *
 *  Baixa os municípios da API pública de localidades do IBGE e grava
 *  `src/domain/shared/ibge-municipios.json`, que o domínio lê para conferir a
 *  cidade digitada.
 *
 *  ─── POR QUE UM ARQUIVO NO PROJETO, E NÃO A API A CADA CADASTRO (ADR-670) ──────
 *  A lista muda raramente (o último município novo é de 2013). Ler a API a cada
 *  cadastro deixaria o cadastro do piloto refém da disponibilidade de um serviço de
 *  terceiro, abriria mais um domínio na CSP e faria os testes dependerem da rede.
 *  Rodar este script de novo é a atualização — e o diff do arquivo mostra o que
 *  mudou antes de entrar.
 *
 *  O script RECUSA gravar uma lista menor que o piso: uma resposta parcial da API
 *  não pode apagar cidades que eventos já usam.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { BRAZIL_STATES } from '../../src/domain/shared/brazil-states.ts';

const FONTE = 'https://servicodados.ibge.gov.br/api/v1/localidades/municipios?view=nivelado';
const PISO = 5500;
const DESTINO = join(process.cwd(), 'src', 'domain', 'shared', 'ibge-municipios.json');

type Nivelado = { 'municipio-id': number; 'municipio-nome': string; 'UF-sigla': string };

const resposta = await fetch(FONTE, { headers: { accept: 'application/json' } });
if (!resposta.ok) {
  console.error(`  ✗ O IBGE respondeu ${resposta.status}. Nada foi gravado.`);
  process.exit(1);
}

const linhas = (await resposta.json()) as Nivelado[];
const siglas = new Set<string>(BRAZIL_STATES.map((estado) => estado.uf));
const porUf: Record<string, [number, string][]> = {};

for (const linha of linhas) {
  const uf = linha['UF-sigla'];
  if (!siglas.has(uf)) {
    console.error(`  ✗ UF desconhecida na resposta do IBGE: "${uf}". Nada foi gravado.`);
    process.exit(1);
  }
  (porUf[uf] ??= []).push([linha['municipio-id'], linha['municipio-nome']]);
}

const total = Object.values(porUf).reduce((soma, lista) => soma + lista.length, 0);
if (total < PISO) {
  console.error(`  ✗ A resposta trouxe ${total} municípios (piso: ${PISO}). Nada foi gravado.`);
  process.exit(1);
}

const ufs: Record<string, [number, string][]> = {};
for (const estado of BRAZIL_STATES) {
  ufs[estado.uf] = (porUf[estado.uf] ?? []).sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
}

writeFileSync(
  DESTINO,
  `${JSON.stringify({ fonte: FONTE, total, ufs })}\n`,
  'utf8',
);

console.log(`  ✓ ${total} municípios gravados em src/domain/shared/ibge-municipios.json`);
