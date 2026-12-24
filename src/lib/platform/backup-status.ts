/**
 * Idade do último backup CONCLUÍDO, em minutos (FASE 170). `null` = nunca houve um;
 * `undefined` = o banco não respondeu, que é outro problema, com o próprio alarme.
 *
 * A limpeza das cópias antigas (FASE 204) tem leitura própria: `undefined` = nenhuma
 * registrada, ou o banco não respondeu.
 */
import { adminPrisma } from '@/lib/db/admin-client';

export async function readBackupAgeMinutes(now = new Date()): Promise<number | null | undefined> {
  try {
    const last = await adminPrisma.jobRun.findFirst({
      where: { job: 'backup', status: 'OK' },
      orderBy: { startedAt: 'desc' },
      select: { startedAt: true },
    });
    return last ? Math.max(0, Math.floor((now.getTime() - last.startedAt.getTime()) / 60_000)) : null;
  } catch {
    return undefined;
  }
}

export async function readBackupCleanupFailing(): Promise<boolean | undefined> {
  try {
    const last = await adminPrisma.jobRun.findFirst({
      where: { job: 'backup-cleanup' },
      orderBy: { startedAt: 'desc' },
      select: { status: true },
    });
    return last ? last.status === 'FAILED' : undefined;
  } catch {
    return undefined;
  }
}
