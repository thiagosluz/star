import { poolExceedsDatabase } from '@/domain/platform/web-process-rules';
import { adminPrisma, resolveAdminPoolConfig } from '@/lib/db/admin-client';
import { resolveRuntimePoolConfig } from '@/lib/db/tenant-client';
import { logger } from '@/lib/observability/logger';

/** Avisa na subida, e não no dia do pico. Banco fora do ar não é assunto daqui. */
export async function warnAboutDatabaseCeiling(): Promise<void> {
  try {
    const rows = await adminPrisma.$queryRaw<{ setting: string }[]>`
      SELECT current_setting('max_connections') AS setting`;
    const problem = poolExceedsDatabase({
      processes: Number(process.env.WEB_PROCESS_COUNT ?? 1),
      poolPerProcess: resolveRuntimePoolConfig().max,
      adminPoolPerProcess: resolveAdminPoolConfig().max,
      maxConnections: Number(rows[0]?.setting ?? 0),
    });
    if (problem) logger.warn('web: conexões acima do que o banco comporta', { problem });
  } catch {
    // Sem resposta do banco não há o que conferir.
  }
}
