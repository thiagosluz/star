/**
 * CLI operacional — Resgate auditado de 2FA pelo suporte (FASE 190 · E68).
 *
 * Simula por padrão; só grava e revoga sessões com `--confirmar`.
 * Uso:
 *   npm run auth:reset-2fa -- --email pessoa@exemplo.com --motivo "Troca de celular validada por vídeo"
 *   npm run auth:reset-2fa -- --email pessoa@exemplo.com --motivo "Troca de celular validada por vídeo" --confirmar
 */
import 'dotenv/config';

import {
  previewTwoFactorResetByEmail,
  resetUserTwoFactorBySupport,
} from '@/lib/platform/two-factor-recovery-service';
import { adminPrisma } from '@/lib/db/admin-client';
import { validateTwoFactorResetInput } from '@/domain/identity/two-factor-recovery-rules';
import { concordarPt } from '@/domain/shared/text-rules';

function readArg(flag: string): string {
  const prefix = `--${flag}=`;
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const current = args[i] ?? '';
    if (current.startsWith(prefix)) return current.slice(prefix.length);
    if (current === `--${flag}` && i + 1 < args.length) return args[i + 1] ?? '';
  }
  return '';
}

async function main() {
  const email = readArg('email');
  const reason = readArg('motivo');
  const confirmar = process.argv.includes('--confirmar');

  const validated = validateTwoFactorResetInput({ email, reason });
  if (!validated.ok) {
    console.error(`[auth:reset-2fa] ${validated.message}`);
    console.error('Uso: npm run auth:reset-2fa -- --email=<email> --motivo="<motivo >= 10 chars>" [--confirmar]');
    process.exitCode = 1;
    return;
  }

  if (!confirmar) {
    const preview = await previewTwoFactorResetByEmail(validated.email);
    if (!preview.found) {
      console.log(`[simulação] Nenhuma conta ativa encontrada para ${validated.email}.`);
      process.exitCode = 1;
      return;
    }
    console.log('[simulação] Nenhuma alteração gravada (use --confirmar para aplicar):');
    console.log(`  conta ............ ${preview.name} <${preview.email}> (${preview.userId})`);
    console.log(`  2FA ativo ........ ${preview.twoFactorEnabled ? 'sim' : 'não'} (registros: ${preview.twoFactorRecords})`);
    console.log(`  sessões a revogar  ${preview.activeSessions}`);
    console.log(`  motivo ........... ${validated.reason}`);
    return;
  }

  const result = await resetUserTwoFactorBySupport({
    email: validated.email,
    reason: validated.reason,
    actorId: null,
    source: 'cli',
  });

  if (!result.ok) {
    console.error(`[auth:reset-2fa] Recusado (${result.code}): ${result.message}`);
    process.exitCode = 1;
    return;
  }

  console.log(
    `[auth:reset-2fa] Concluído: 2FA desativado para ${result.name} <${result.email}> (${concordarPt(`${result.sessionsRevoked} sessão(ões) encerrada(s)`)}; trilha TWO_FACTOR_RESET_BY_SUPPORT gravada).`,
  );
}

main()
  .catch((error) => {
    console.error('[auth:reset-2fa] Erro inesperado:', error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  })
  .finally(async () => {
    await adminPrisma.$disconnect();
  });
