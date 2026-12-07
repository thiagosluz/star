/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  CORRIGIR CIDADE E ESTADO GRAVADOS ANTES DA F187 (ADR-672)
 *
 *      npm run locations:normalize              ← só relata (nada é gravado)
 *      npm run locations:normalize -- --aplicar ← grava as correções
 *
 *  Roda o MESMO serviço que um teste de integração exercita
 *  (`normalizeStoredLocations`). O que não é reconhecido NUNCA é gravado: sai na
 *  lista "não reconhecidos", com o motivo, para alguém decidir.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { disconnectDb } from '../../src/lib/db/tenant-client.ts';
import { adminPrisma } from '../../src/lib/db/admin-client.ts';
import { normalizeStoredLocations } from '../../src/lib/platform/location-normalization-service.ts';

const line = '─'.repeat(78);
const apply = process.argv.slice(2).includes('--aplicar');

console.log(`\n${line}`);
console.log('  CIDADE E ESTADO PELA LISTA DO IBGE (FASE 187)');
console.log(line);
console.log(apply ? '  modo: APLICAR (grava as correções)' : '  modo: relatório (nada é gravado; use -- --aplicar)');

let exitCode = 0;

try {
  const report = await normalizeStoredLocations({ apply });
  const show = (value: string | null) => (value === null ? '—' : `"${value}"`);

  console.log(`  linhas com cidade ou estado: ${report.scanned}`);
  console.log(`  ${apply ? 'corrigidas' : 'a corrigir'}: ${report.fixed.length}`);
  for (const item of report.fixed) {
    console.log(
      `    · ${item.kind === 'tenant' ? 'instituição' : 'evento'} ${item.label}: ` +
        `${show(item.from.city)}/${show(item.from.state)} → ${show(item.to!.city)}/${show(item.to!.state)} (IBGE ${item.to!.cityIbgeCode ?? '—'})`,
    );
  }
  console.log(`  não reconhecidas (ficam como estão): ${report.unresolved.length}`);
  for (const item of report.unresolved) {
    console.log(`    · ${item.kind === 'tenant' ? 'instituição' : 'evento'} ${item.label} (${item.id}): ${item.reason}`);
  }
  if (report.changedMeanwhile > 0) {
    console.log(`  mudaram durante a passada (rode de novo): ${report.changedMeanwhile}`);
  }
} catch (error) {
  console.error(`  ✗ ${error instanceof Error ? error.message : String(error)}`);
  exitCode = 1;
} finally {
  await adminPrisma.$disconnect();
  await disconnectDb();
}

console.log(`${line}\n`);
process.exit(exitCode);
