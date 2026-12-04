/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Relatório de uso dos índices (FASE 174)
 *
 *  O banco tem ~400 índices e, no banco de desenvolvimento, a maioria nunca foi
 *  lida. Isso NÃO autoriza apagar nada: o banco de desenvolvimento não tem o
 *  acesso de produção, e um índice que ninguém leu hoje pode ser o que segura a
 *  tela de fim de evento. Esta regra separa três perguntas que costumam vir
 *  misturadas:
 *
 *    • `redundant`: as colunas do índice são o COMEÇO das de outro índice da
 *      mesma tabela, mesmo método e mesma condição — o outro já serve às mesmas
 *      buscas. É o único caso que dispensa medição sob carga.
 *    • `unused`: zero leituras DESDE o último reset das estatísticas. Só vale
 *      depois de uma carga representativa (`npm run perf` ou produção).
 *    • `keep`: lido, ou impõe regra (único, chave primária, restrição) — índice
 *      que garante unicidade é REGRA DE NEGÓCIO (invariante nº 5), nunca candidato.
 *
 *  A regra só aponta. Remover é migração, revisada por gente.
 * ═══════════════════════════════════════════════════════════════════════════════
 */

export interface IndexUsageRow {
  readonly table: string;
  readonly name: string;
  /** Método de acesso (`btree`, `gin`, …). */
  readonly method: string;
  /** Colunas-chave na ordem do índice (expressão vem como o texto dela). */
  readonly keyColumns: readonly string[];
  /** Condição do índice parcial, `null` quando o índice é total. */
  readonly predicate: string | null;
  readonly unique: boolean;
  readonly primary: boolean;
  /** O índice sustenta uma restrição (UNIQUE, PRIMARY KEY, EXCLUDE). */
  readonly backsConstraint: boolean;
  readonly scans: number;
  readonly sizeBytes: number;
}

export type IndexVerdict =
  | { readonly kind: 'keep'; readonly reason: 'enforces_rule' | 'used' }
  | { readonly kind: 'redundant'; readonly coveredBy: string }
  | { readonly kind: 'unused' };

export interface IndexReportEntry {
  readonly index: IndexUsageRow;
  readonly verdict: IndexVerdict;
}

export interface IndexUsageReport {
  readonly total: number;
  readonly totalBytes: number;
  readonly redundant: readonly IndexReportEntry[];
  readonly unused: readonly IndexReportEntry[];
  readonly unusedBytes: number;
  readonly enforcingRules: number;
}

function enforcesRule(index: IndexUsageRow): boolean {
  return index.unique || index.primary || index.backsConstraint;
}

/** `a` é prefixo próprio ou igual de `b`, com o mesmo método e a mesma condição. */
function isCoveredBy(a: IndexUsageRow, b: IndexUsageRow): boolean {
  if (a.name === b.name || a.table !== b.table) return false;
  if (a.method !== 'btree' || b.method !== 'btree') return false;
  if ((a.predicate ?? '') !== (b.predicate ?? '')) return false;
  if (a.keyColumns.length > b.keyColumns.length) return false;
  if (!a.keyColumns.every((coluna, i) => b.keyColumns[i] === coluna)) return false;
  // Dois índices IGUAIS: só um deles é o redundante (o de nome maior, por ordem
  // estável) — senão cada um "cobriria" o outro e os dois seriam apontados.
  if (a.keyColumns.length === b.keyColumns.length) {
    if (enforcesRule(b) && !enforcesRule(a)) return true;
    if (enforcesRule(a) !== enforcesRule(b)) return false;
    return a.name > b.name;
  }
  return true;
}

export function classifyIndex(index: IndexUsageRow, all: readonly IndexUsageRow[]): IndexVerdict {
  if (enforcesRule(index)) return { kind: 'keep', reason: 'enforces_rule' };
  const cobridor = all.find((outro) => isCoveredBy(index, outro));
  if (cobridor) return { kind: 'redundant', coveredBy: cobridor.name };
  if (index.scans > 0) return { kind: 'keep', reason: 'used' };
  return { kind: 'unused' };
}

export function buildIndexUsageReport(indexes: readonly IndexUsageRow[]): IndexUsageReport {
  const entries = indexes.map((index) => ({ index, verdict: classifyIndex(index, indexes) }));
  const porTamanho = (a: IndexReportEntry, b: IndexReportEntry) => b.index.sizeBytes - a.index.sizeBytes;
  const unused = entries.filter((e) => e.verdict.kind === 'unused').sort(porTamanho);

  return {
    total: indexes.length,
    totalBytes: indexes.reduce((soma, i) => soma + i.sizeBytes, 0),
    redundant: entries.filter((e) => e.verdict.kind === 'redundant').sort(porTamanho),
    unused,
    unusedBytes: unused.reduce((soma, e) => soma + e.index.sizeBytes, 0),
    enforcingRules: entries.filter((e) => e.verdict.kind === 'keep' && e.verdict.reason === 'enforces_rule').length,
  };
}
