/**
 * FASE 174 — o worker roda empacotado, e o relatório de índices só aponta o que pode apontar.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { buildIndexUsageReport, classifyIndex, type IndexUsageRow } from '@/domain/platform/index-usage-rules';

const raiz = path.resolve(__dirname, '../..');
const ler = (arquivo: string) => readFileSync(path.join(raiz, arquivo), 'utf8');

function indice(parcial: Partial<IndexUsageRow> & { name: string; keyColumns: string[] }): IndexUsageRow {
  return {
    table: 't',
    method: 'btree',
    predicate: null,
    unique: false,
    primary: false,
    backsConstraint: false,
    scans: 0,
    sizeBytes: 8192,
    ...parcial,
  };
}

describe('F174 · relatório de índices', () => {
  const unico = indice({ name: 't_email_key', keyColumns: ['email'], unique: true, backsConstraint: true });
  const repetido = indice({ name: 't_email_idx', keyColumns: ['email'], scans: 40 });
  const composto = indice({ name: 't_a_b_idx', keyColumns: ['a', 'b'], scans: 3 });
  const prefixo = indice({ name: 't_a_idx', keyColumns: ['a'] });
  const parcial = indice({ name: 't_a_vivo_idx', keyColumns: ['a'], predicate: '"deletedAt" IS NULL' });
  const gin = indice({ name: 't_a_gin', keyColumns: ['a'], method: 'gin' });
  const parado = indice({ name: 't_z_idx', keyColumns: ['z'], sizeBytes: 1_000_000 });

  it('índice que repete a coluna de um UNIQUE é redundante — mesmo que tenha sido lido', () => {
    expect(classifyIndex(repetido, [unico, repetido])).toEqual({ kind: 'redundant', coveredBy: 't_email_key' });
  });

  it('o índice ÚNICO nunca é candidato, nem sem leitura: ele é a regra', () => {
    expect(classifyIndex(unico, [unico, repetido])).toEqual({ kind: 'keep', reason: 'enforces_rule' });
  });

  it('prefixo de um composto é redundante; parcial e GIN não são cobertos pelo B-tree total', () => {
    const todos = [composto, prefixo, parcial, gin];
    expect(classifyIndex(prefixo, todos)).toEqual({ kind: 'redundant', coveredBy: 't_a_b_idx' });
    expect(classifyIndex(parcial, todos).kind).toBe('unused');
    expect(classifyIndex(gin, todos).kind).toBe('unused');
  });

  it('dois índices idênticos sem regra: só UM é apontado', () => {
    const a = indice({ name: 't_x_1', keyColumns: ['x'] });
    const b = indice({ name: 't_x_2', keyColumns: ['x'] });
    const vereditos = [a, b].map((i) => classifyIndex(i, [a, b]).kind);
    expect(vereditos.filter((v) => v === 'redundant')).toHaveLength(1);
  });

  it('o relatório soma o tamanho dos não usados e ordena do maior para o menor', () => {
    const relatorio = buildIndexUsageReport([unico, repetido, composto, parcial, parado]);
    expect(relatorio.redundant.map((e) => e.index.name)).toEqual(['t_email_idx']);
    expect(relatorio.unused.map((e) => e.index.name)).toEqual(['t_z_idx', 't_a_vivo_idx']);
    expect(relatorio.unusedBytes).toBe(1_000_000 + 8192);
    expect(relatorio.enforcingRules).toBe(1);
  });

  it('o schema não volta a repetir um @unique com @@index na mesma coluna', () => {
    const schema = ler('prisma/schema.prisma');
    const modelos = schema.split(/\nmodel /).slice(1);
    const repetidos: string[] = [];
    for (const modelo of modelos) {
      const nome = modelo.split(/\s/)[0];
      const unicos = [...modelo.matchAll(/^\s+(\w+)\s+\S+.*@unique\b/gm)].map((m) => m[1]);
      for (const coluna of unicos) {
        if (new RegExp(`@@index\\(\\[${coluna}\\]\\)`).test(modelo)) repetidos.push(`${nome}.${coluna}`);
      }
    }
    expect(repetidos).toEqual([]);
  });
});

describe('F174 · o worker roda empacotado', () => {
  const dockerfile = ler('Dockerfile');
  const estagio = dockerfile.slice(dockerfile.indexOf('FROM node:24-alpine AS worker'));
  const empacotador = ler('ops/worker/build.mjs');

  it('a imagem parte do Node puro e leva só o bundle — nem src/, nem tsx, nem o node_modules inteiro', () => {
    expect(estagio).toMatch(/COPY --from=worker-bundle .*\/app\/dist\/worker \.\//);
    expect(estagio).not.toMatch(/COPY .*\/app\/src/);
    expect(estagio).not.toMatch(/COPY .*\/app\/node_modules/);
    expect(estagio).not.toContain('tsx');
    expect(estagio).toContain('CMD ["node", "--enable-source-maps", "index.mjs"]');
  });

  it('o build da imagem prova que o bundle carrega e que o sharp nativo está ao lado', () => {
    expect(estagio).toContain('timeout 30 node index.mjs');
    expect(estagio).toContain("await import('sharp')");
    expect(estagio).toContain('ERR_MODULE_NOT_FOUND');
  });

  it('só o que não se empacota fica de fora, e o nativo vai copiado ao lado', () => {
    expect(empacotador).toContain("external: ['sharp', 'next', 'next/*', 'msgpackr-extract']");
    expect(empacotador).toContain("export const PACOTES_NATIVOS = ['sharp', '@img', 'detect-libc', 'semver']");
    expect(ler('package.json')).toContain('"build:worker": "node ops/worker/build.mjs"');
  });

  it('o único uso de `next` pelo grafo do worker é a importação dinâmica protegida', () => {
    const cache = ler('src/lib/cache/public-read-cache.ts');
    expect(cache).toMatch(/try\s*\{\s*const mod = await import\('next\/cache'\)/);
  });
});
