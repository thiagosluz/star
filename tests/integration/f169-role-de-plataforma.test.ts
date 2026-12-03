/**
 * FASE 169 · ADR-591 e 594 — no banco de verdade: a role de plataforma faz o que a lista
 * diz e nada além; a sessão revogada cai na próxima escrita.
 */
import 'dotenv/config';

import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { PLATFORM_ROLE } from '../../src/lib/db/schema-contract';

const requestHeaders = { current: new Headers() };
vi.mock('next/headers', () => ({
  headers: async () => requestHeaders.current,
  cookies: async () => ({ get: () => undefined, set: () => undefined, getAll: () => [] }),
}));

const { auth } = await import('../../src/lib/auth/auth');
const { adminPrisma } = await import('../../src/lib/db/admin-client');
const { getAuthenticatedUser } = await import('../../src/lib/auth/session');

const client = new pg.Client({ connectionString: process.env.MIGRATE_DATABASE_URL ?? process.env.DATABASE_URL });

/** Roda como a role e DESFAZ: nada do que o teste tenta fica no banco. */
async function asPlatform(sql: string): Promise<{ code: string | null; rows: Record<string, unknown>[] }> {
  await client.query('BEGIN');
  try {
    await client.query(`SET LOCAL ROLE ${PLATFORM_ROLE}`);
    const { rows } = await client.query(sql);
    return { code: null, rows };
  } catch (error) {
    return { code: (error as { code?: string }).code ?? 'desconhecido', rows: [] };
  } finally {
    await client.query('ROLLBACK');
  }
}

beforeAll(async () => {
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

describe('role de plataforma', () => {
  it.each([
    'SELECT id FROM tenants LIMIT 1',
    'SELECT id FROM session LIMIT 1',
    'SELECT id FROM job_runs LIMIT 1',
    'SELECT id FROM audit_logs LIMIT 1',
  ])('pode: %s', async (sql) => {
    expect((await asPlatform(sql)).code).toBeNull();
  });

  // 42501 = privilégio insuficiente.
  it.each([
    'CREATE TABLE f169_invasao (id int)',
    'ALTER TABLE tenants ADD COLUMN f169 int',
    'DROP TABLE tenants',
    'TRUNCATE audit_logs',
    'DELETE FROM audit_logs',
    'UPDATE audit_logs SET "entityId" = NULL',
    'DELETE FROM identity_audit_logs',
    'DELETE FROM tenants',
    'DELETE FROM "user"',
    'UPDATE certificates SET "tenantId" = "tenantId"',
    'SELECT * FROM participant_messages LIMIT 1',
    'SELECT * FROM reviews LIMIT 1',
    "SELECT pg_read_file('/etc/passwd')",
    "COPY tenants TO PROGRAM 'id'",
    'ALTER TABLE tenants DISABLE ROW LEVEL SECURITY',
    'ALTER ROLE eventflow_platform SUPERUSER',
    'CREATE ROLE f169_invasor',
  ])('não pode: %s', async (sql) => {
    expect((await asPlatform(sql)).code).toBe('42501');
  });

  it('cria a partição da auditoria pela função, já com RLS, e não duplica', async () => {
    await client.query('BEGIN');
    try {
      await client.query(`SET LOCAL ROLE ${PLATFORM_ROLE}`);
      const first = await client.query("SELECT public.ensure_audit_partition('2150-03-15'::date) AS r");
      const again = await client.query("SELECT public.ensure_audit_partition('2150-03-01'::date) AS r");
      const { rows } = await client.query(
        `SELECT c.relrowsecurity, c.relforcerowsecurity,
                (SELECT count(*)::int FROM pg_policy p WHERE p.polrelid = c.oid) AS policies
           FROM pg_class c WHERE c.relname = 'audit_logs_2150_03'`,
      );
      expect(first.rows[0].r).toBe(0);
      expect(again.rows[0].r).toBe(-1);
      expect(rows).toEqual([{ relrowsecurity: true, relforcerowsecurity: true, policies: 1 }]);
    } finally {
      await client.query('ROLLBACK');
    }
  });

  it('a role de runtime não executa a função', async () => {
    await client.query('BEGIN');
    try {
      await client.query('SET LOCAL ROLE eventflow_app');
      await expect(client.query("SELECT public.ensure_audit_partition('2150-03-15'::date)")).rejects.toMatchObject({
        code: '42501',
      });
    } finally {
      await client.query('ROLLBACK');
    }
  });
});

describe('sessão revogada', () => {
  const email = `f169-${Date.now()}@eventflow.test`;

  afterAll(async () => {
    await adminPrisma.user.deleteMany({ where: { email } });
  });

  it('deixa de valer na próxima leitura de ação, com o cookie em cache ainda vivo', async () => {
    const response = await auth.api.signUpEmail({
      body: { email, password: `Senha-${crypto.randomUUID()}`, name: 'F169' },
      asResponse: true,
    });
    const cookie = response.headers
      .getSetCookie()
      .map((value) => value.split(';')[0])
      .join('; ');
    expect(cookie).toContain('session_data');
    requestHeaders.current = new Headers({ cookie });

    expect((await getAuthenticatedUser())?.email).toBe(email);

    await adminPrisma.session.deleteMany({ where: { user: { email } } });

    // O cache de página ainda responde: é a prova de que o teste mede a leitura fresca.
    expect(await auth.api.getSession({ headers: requestHeaders.current })).not.toBeNull();
    expect(await getAuthenticatedUser()).toBeNull();
  });
});
