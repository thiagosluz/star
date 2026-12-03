/**
 * Idade do último backup CONCLUÍDO, em minutos (FASE 170). `null` = nunca houve um;
 * `undefined` = o banco não respondeu, que é outro problema, com o próprio alarme.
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
