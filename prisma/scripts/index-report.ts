/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  RELATÓRIO DE USO DOS ÍNDICES (FASE 174)
 *
 *      npm run db:indexes                 # relatório desde o último reset
 *      npm run db:indexes -- --zerar      # zera as estatísticas e sai (antes da carga)
 *      npm run db:indexes -- --todos      # lista todos os não usados, não só os 25 maiores
 *
 *  O fluxo honesto é: `--zerar` → carga representativa (`npm run perf`, ou um
 *  período de produção) → relatório. Sem a carga, "não usado" só quer dizer
 *  "ninguém fez essa busca no banco de desenvolvimento".
 *
 *  Só LÊ (exceto `--zerar`, que zera contadores — não toca em dado nem em índice).
 *  Remover um índice é migração revisada; a regra está em
 *  `src/domain/platform/index-usage-rules.ts`.
 *
 *  As partições mensais de `audit_logs` ficam fora: cada uma repete os índices
 *  da tabela-mãe, e a contagem por partição diria só em que mês houve consulta.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { adminPrisma } from '../../src/lib/db/admin-client.ts';
import { buildIndexUsageReport, type IndexUsageRow } from '../../src/domain/platform/index-usage-rules.ts';

const line = '─'.repeat(78);
const args = new Set(process.argv.slice(2));

function mb(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

interface Linha {
  table: string;
  name: string;
  method: string;
  key_columns: string[];
  predicate: string | null;
  unique: boolean;
  primary: boolean;
  backs_constraint: boolean;
  scans: bigint;
  size_bytes: bigint;
}

try {
  if (args.has('--zerar')) {
    await adminPrisma.$executeRawUnsafe('SELECT pg_stat_reset()');
    console.log('Estatísticas de uso zeradas. Rode a carga e depois `npm run db:indexes`.');
    process.exit(0);
  }

  const linhas = await adminPrisma.$queryRawUnsafe<Linha[]>(`
    SELECT t.relname AS table,
           i.relname AS name,
           am.amname AS method,
           ARRAY(SELECT pg_get_indexdef(x.indexrelid, k, true)
                   FROM generate_series(1, x.indnkeyatts) AS k ORDER BY k) AS key_columns,
           pg_get_expr(x.indpred, x.indrelid, true) AS predicate,
           x.indisunique AS unique,
           x.indisprimary AS primary,
           EXISTS (SELECT 1 FROM pg_constraint c WHERE c.conindid = x.indexrelid) AS backs_constraint,
           COALESCE(s.idx_scan, 0) AS scans,
           pg_relation_size(x.indexrelid) AS size_bytes
      FROM pg_index x
      JOIN pg_class i ON i.oid = x.indexrelid
      JOIN pg_class t ON t.oid = x.indrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace
      JOIN pg_am am ON am.oid = i.relam
      LEFT JOIN pg_stat_user_indexes s ON s.indexrelid = x.indexrelid
     WHERE n.nspname = 'public' AND NOT t.relispartition
  `);
  const [banco] = await adminPrisma.$queryRawUnsafe<{ stats_reset: Date | null }[]>(
    'SELECT stats_reset FROM pg_stat_database WHERE datname = current_database()',
  );
  const desde = banco?.stats_reset ?? null;

  const indices: IndexUsageRow[] = linhas.map((l) => ({
    table: l.table,
    name: l.name,
    method: l.method,
    keyColumns: l.key_columns,
    predicate: l.predicate,
    unique: l.unique,
    primary: l.primary,
    backsConstraint: l.backs_constraint,
    scans: Number(l.scans),
    sizeBytes: Number(l.size_bytes),
  }));
  const relatorio = buildIndexUsageReport(indices);

  console.log(`\n${line}\n  USO DOS ÍNDICES\n${line}`);
  console.log(`Medindo desde ................ ${desde ? desde.toISOString() : 'a criação do banco (nunca zerado)'}`);
  console.log(`Índices ...................... ${relatorio.total} (${mb(relatorio.totalBytes)})`);
  console.log(`Garantem regra (únicos/PK) ... ${relatorio.enforcingRules} — nunca candidatos`);
  console.log(`Redundantes .................. ${relatorio.redundant.length}`);
  for (const { index, verdict } of relatorio.redundant) {
    if (verdict.kind !== 'redundant') continue;
    console.log(`  ${index.table}.${index.name} (${index.keyColumns.join(', ')}) — coberto por ${verdict.coveredBy}`);
  }
  console.log(`Sem leitura desde o reset .... ${relatorio.unused.length} (${mb(relatorio.unusedBytes)})`);
  const lista = args.has('--todos') ? relatorio.unused : relatorio.unused.slice(0, 25);
  for (const { index } of lista) {
    console.log(`  ${index.table}.${index.name} (${index.keyColumns.join(', ')}) ${mb(index.sizeBytes)}`);
  }
  if (lista.length < relatorio.unused.length) {
    console.log(`  … e mais ${relatorio.unused.length - lista.length} (use --todos)`);
  }
  console.log(`${line}\nNada foi alterado. Remoção é migração revisada, e só depois de carga representativa.`);
} finally {
  await adminPrisma.$disconnect();
}
