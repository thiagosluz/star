/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  A SUÍTE NÃO DEIXA CONTA PARA TRÁS (FASE 170)
 *
 *  Apagar a instituição não apaga a PESSOA (`user` é global), e parte dos arquivos só apagava
 *  a instituição: 9.910 contas acumuladas no banco de desenvolvimento. Uma limpeza no fim da
 *  execução vale para os arquivos de hoje e para os que ainda vão nascer.
 *
 *  Só o que NASCEU durante esta execução, nos domínios reservados para teste, e fora de
 *  produção: conta de verdade não casa com nenhuma das três condições.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import 'dotenv/config';
import pg from 'pg';

const TEST_DOMAINS = [
  'exemplo.test',
  'example.test',
  'anon.invalid',
  'universidade-a.edu.br',
  'universidade-b.edu.br',
];
/** Criadas pelo seed, que pode rodar no meio da suíte. */
const SEED = ['ana', 'bruno', 'carla', 'diego'].map((name) => `${name}@example.test`);

async function connect(): Promise<pg.Client> {
  const client = new pg.Client({
    connectionString:
      process.env.MIGRATE_DATABASE_URL ??
      'postgresql://eventflow_admin:eventflow_dev_password@localhost:5432/eventflow',
  });
  await client.connect();
  return client;
}

export default async function setup(): Promise<() => Promise<void>> {
  if (process.env.NODE_ENV === 'production') throw new Error('a suíte não roda em produção');

  const client = await connect();
  const { rows } = await client.query<{ now: Date }>('SELECT clock_timestamp() AS now');
  const startedAt = rows[0]?.now ?? new Date();
  await client.end();

  return async () => {
    const cleaner = await connect();
    try {
      const { rows: accounts } = await cleaner.query<{ id: string }>(
        `SELECT id FROM "user"
          WHERE "createdAt" >= $1 AND split_part(email::text, '@', 2) = ANY ($2) AND email <> ALL ($3)`,
        [startedAt, TEST_DOMAINS, SEED],
      );
      // Uma a uma: a que assina trabalho numa instituição preservada é recusada pelo banco, e
      // não pode segurar as outras.
      let kept = 0;
      for (const { id } of accounts) {
        await cleaner.query('DELETE FROM "user" WHERE id = $1', [id]).catch(() => {
          kept += 1;
        });
      }
      if (kept > 0) console.warn(`[limpeza] ${kept} conta(s) de teste presas por trabalho assinado.`);
    } finally {
      await cleaner.end();
    }
  };
}
