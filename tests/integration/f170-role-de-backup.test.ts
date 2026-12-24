/** FASE 170 — a role de backup lê tudo, não escreve nada e registra só a própria rotina. */
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { adminPrisma } from '../../src/lib/db/admin-client';
import { disconnectDb, withTenant } from '../../src/lib/db/tenant-client';
import { readBackupAgeMinutes, readBackupCleanupFailing } from '../../src/lib/platform/backup-status';

const admin = new URL(
  process.env.MIGRATE_DATABASE_URL ?? 'postgresql://eventflow_admin:eventflow_dev_password@localhost:5432/eventflow',
);
const client = new pg.Client({
  host: admin.hostname,
  port: Number(admin.port || 5432),
  database: admin.pathname.slice(1),
  user: 'eventflow_backup',
  password: process.env.BACKUP_DB_PASSWORD || 'eventflow_backup_password',
});

beforeAll(async () => {
  await client.connect();
  // Desliga a primeira barreira de propósito: o que segura precisa ser o PRIVILÉGIO.
  await client.query('SET default_transaction_read_only = off');
});

afterAll(async () => {
  await adminPrisma.jobRun.deleteMany({ where: { job: 'backup', error: 'f170' } });
  await adminPrisma.jobRun.deleteMany({ where: { job: 'backup-cleanup', error: 'f170-limpeza' } });
  await client.end();
  await adminPrisma.$disconnect();
  await disconnectDb();
});

const codeOf = (sql: string) => client.query(sql).then(() => 'ACEITO', (error: { code: string }) => error.code);

describe('role de backup', () => {
  it('enxerga todas as instituições e as tabelas escondidas da aplicação', async () => {
    const { rows } = await client.query<{ total: number }>('SELECT count(*)::int AS total FROM tenants');
    expect(rows[0]?.total).toBe(await adminPrisma.tenant.count());
    for (const table of ['two_factor', 'identity_audit_logs', 'audit_logs', 'account', 'events']) {
      expect(await codeOf(`SELECT 1 FROM ${table} LIMIT 1`)).toBe('ACEITO');
    }
  });

  it.each([
    'DELETE FROM "user"',
    'UPDATE tenants SET name = name',
    "INSERT INTO job_runs (id, job) VALUES (gen_random_uuid(), 'x')",
    'TRUNCATE audit_logs',
    'CREATE TABLE f170 (a int)',
    'ALTER TABLE events DISABLE ROW LEVEL SECURITY',
    "SELECT pg_read_file('/etc/passwd')",
    "COPY (SELECT 1) TO PROGRAM 'true'",
    'CREATE ROLE f170',
    "SELECT ensure_audit_partition('2031-01-01')",
  ])('recusa: %s', async (sql) => {
    expect(['42501', '2BP01']).toContain(await codeOf(sql));
  });

  it('registra a própria rotina, e recusa situação inventada e data no futuro', async () => {
    const record = (status: string, started: string) =>
      codeOf(`SELECT record_backup_run('${status}', ${started}, 3, 'f170')`);

    expect(await record('OK', 'now()')).toBe('ACEITO');
    expect(await record('RUNNING', 'now()')).toBe('P0001');
    expect(await record('OK', "now() + interval '1 day'")).toBe('P0001');
    expect(await record('OK', 'NULL')).toBe('P0001');

    const runs = await adminPrisma.jobRun.findMany({ where: { job: 'backup', error: 'f170' } });
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ status: 'OK', items: 3 });
    expect(await readBackupAgeMinutes()).toBeLessThanOrEqual(1);
  });

  it('a limpeza entra como rotina própria e não rejuvenesce o backup (FASE 204)', async () => {
    const before = await adminPrisma.jobRun.count({ where: { job: 'backup' } });
    expect(await codeOf(`SELECT record_backup_cleanup('FAILED', now(), 0, 'f170-limpeza')`)).toBe('ACEITO');
    expect(await codeOf(`SELECT record_backup_cleanup('RUNNING', now(), 0, 'f170-limpeza')`)).toBe('P0001');
    expect(await codeOf(`SELECT record_backup_cleanup('OK', now() + interval '1 day', 0, 'f170-limpeza')`)).toBe('P0001');

    expect(await adminPrisma.jobRun.count({ where: { job: 'backup' } })).toBe(before);
    expect(await readBackupCleanupFailing()).toBe(true);
  });

  it('a aplicação não registra backup que não houve', async () => {
    const tenant = await adminPrisma.tenant.findFirstOrThrow({ select: { id: true } });
    await expect(
      withTenant(tenant.id, (tx) => tx.$queryRawUnsafe(`SELECT record_backup_run('OK', now(), 0, 'f170')`)),
    ).rejects.toThrow(/permission denied/);
  });
});
