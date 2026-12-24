/**
 * CLI — prazo dos e-mails guardados (FASE 204)
 *
 *   npm run emails:retention                              # simulação
 *   npm run emails:retention -- --dias=90                 # simulação com outro prazo
 *   npm run emails:retention -- --dias=90 --confirmar     # apaga o conteúdo
 *
 * O worker faz o mesmo todo dia às 4h. Aqui serve para ver o efeito antes de encurtar o prazo.
 */
import { emailRetentionCutoff, readEmailRetentionDays } from '../../src/domain/communication/email-retention-rules.ts';
import { adminPrisma } from '../../src/lib/db/admin-client.ts';
import { countExpiredEmails, purgeExpiredEmails } from '../../src/lib/platform/email-retention-service.ts';

const daysArg = process.argv.find((arg) => arg.startsWith('--dias='))?.split('=')[1];
const policy = readEmailRetentionDays(daysArg ?? process.env.EMAIL_RETENTION_DAYS);

try {
  if (!policy.ok) {
    console.error(`✗ ${policy.message}`);
    process.exitCode = 1;
  } else {
    const { days } = policy;
    const cutoff = emailRetentionCutoff(new Date(), days).toLocaleDateString('pt-BR');
    const total = await countExpiredEmails({ days });
    console.log(`Prazo de ${days} dias: ${total} e-mails de antes de ${cutoff} ainda têm conteúdo.`);

    if (process.argv.includes('--confirmar')) {
      console.log(`Conteúdo apagado em ${await purgeExpiredEmails({ days })} e-mails. O registro do envio continua.`);
    } else if (total > 0) {
      console.log('Simulação: nada foi apagado. Passe --confirmar para apagar o conteúdo.');
    }
  }
} finally {
  await adminPrisma.$disconnect().catch(() => undefined);
}
