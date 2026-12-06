/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  ATUALIZAR A SITUAÇÃO DOS EVENTOS, PELA LINHA DE COMANDO (FASE 181)
 *
 *      npm run events:status [-- --agora=<ISO>]
 *
 *  Roda a MESMA função do worker (`runEventStatusSweep`): o cron do host pode
 *  substituir o worker, e a operação pode forçar a passada depois de corrigir as
 *  datas de um evento. Não há segunda implementação da regra.
 *
 *  Sai com código 1 quando alguma instituição falha — o cron precisa saber.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { disconnectDb } from '../../src/lib/db/tenant-client.ts';
import { adminPrisma } from '../../src/lib/db/admin-client.ts';
import { runEventStatusSweep } from '../../src/lib/events/event-status-sweep.ts';

const line = '─'.repeat(78);

const nowArg = process.argv
  .slice(2)
  .find((arg) => arg.startsWith('--agora='))
  ?.split('=')[1];
const now = nowArg ? new Date(nowArg) : undefined;

if (nowArg && Number.isNaN(now?.getTime())) {
  console.error(`  ✗ --agora inválido: "${nowArg}" não é uma data ISO.`);
  process.exit(1);
}

console.log(`\n${line}`);
console.log('  SITUAÇÃO DOS EVENTOS PELO RELÓGIO (FASE 181)');
console.log(line);
console.log(`  agora: ${(now ?? new Date()).toISOString()}`);

let exitCode = 0;

try {
  const sweep = await runEventStatusSweep({ now });
  const detail = Object.entries(sweep.byStatus)
    .map(([status, count]) => `${status}: ${count}`)
    .join(' · ');

  console.log(`\n  Atualizados: ${sweep.changed} em ${sweep.tenants} instituições${detail ? ` (${detail})` : ''}`);
  console.log('  Só para a frente: rascunho, cancelado e arquivado não foram tocados.');

  if (sweep.failures > 0) {
    console.error(`  ✗ ${sweep.failures} instituições falharam (ver o log).`);
    exitCode = 1;
  }
  console.log(`${line}\n`);
} catch (error) {
  console.error(`\n  ✗ falha na passada: ${error instanceof Error ? error.message : error}\n`);
  exitCode = 1;
} finally {
  await adminPrisma.$disconnect().catch(() => undefined);
  await disconnectDb().catch(() => undefined);
}

process.exit(exitCode);
