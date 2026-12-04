/** FASE 171 — leituras da mesma página na mesma transação, sem uma derrubar a outra. */
import { readFileSync } from 'node:fs';

import { describe, expect, it, vi } from 'vitest';

import { ReadBatcher } from '../../src/lib/db/read-batch';
import type { TxClient } from '../../src/lib/db/tenant-client';

/** Como o Postgres: depois de um erro, a transação inteira está perdida. */
function fakeDatabase() {
  const transactions: string[] = [];
  const run = vi.fn(async (tenantId: string, fn: (tx: TxClient) => Promise<unknown>) => {
    transactions.push(tenantId);
    return fn({ tenantId } as unknown as TxClient);
  });
  return { transactions, batcher: new ReadBatcher(run as never) };
}
const ok = (value: string) => async () => value;
const fail = async () => { throw new Error('quebrou'); };

describe('ReadBatcher', () => {
  it('junta o que foi pedido no mesmo instante', async () => {
    const db = fakeDatabase();
    const result = await Promise.all(['a', 'b', 'c'].map((v) => db.batcher.read('t1', ok(v))));
    expect(result).toEqual(['a', 'b', 'c']);
    expect(db.transactions).toEqual(['t1']);
  });

  it('instituições diferentes NUNCA dividem transação', async () => {
    const db = fakeDatabase();
    const seen = (tx: TxClient) => Promise.resolve((tx as unknown as { tenantId: string }).tenantId);
    expect(await Promise.all([db.batcher.read('t1', seen), db.batcher.read('t2', seen)])).toEqual(['t1', 't2']);
    expect(db.transactions.sort()).toEqual(['t1', 't2']);
  });

  it.each([0, 1, 2])('a leitura %i falha sozinha: as outras respondem', async (broken) => {
    const db = fakeDatabase();
    const results = await Promise.allSettled(
      [0, 1, 2].map((i) => db.batcher.read('t1', i === broken ? fail : ok(String(i)))),
    );
    expect(results.map((r) => r.status)).toEqual(
      [0, 1, 2].map((i) => (i === broken ? 'rejected' : 'fulfilled')),
    );
  });

  it('abrir a transação falhou: cada leitura tenta por conta própria', async () => {
    const run = vi.fn(async (_tenant: string, fn: (tx: TxClient) => Promise<unknown>) => {
      if (run.mock.calls.length === 1) throw new Error('sem conexão');
      return fn({} as TxClient);
    });
    const batcher = new ReadBatcher(run as never);
    expect(await Promise.all([batcher.read('t', ok('a')), batcher.read('t', ok('b'))])).toEqual(['a', 'b']);
  });

  it('leitura pedida depois que a transação começou vai para outra', async () => {
    const db = fakeDatabase();
    let later: Promise<string> | null = null;
    await Promise.all([
      db.batcher.read('t1', ok('a')),
      db.batcher.read('t1', async () => { later = db.batcher.read('t1', ok('depois')); return 'b'; }),
    ]);
    expect(await later!).toBe('depois');
    expect(db.transactions).toHaveLength(2);
  });
});

describe('só leitura', () => {
  const source = readFileSync('src/lib/db/read-batch.ts', 'utf8');
  it('fora de uma renderização é `withTenant` puro', () => {
    expect(source).toContain('batcher !== requestBatcher()');
  });

  // Catraca das transações por página: voltar uma leitura para `withTenant` reprova aqui.
  it.each([
    ['auth/session', 1],
    ['admin/catalog-service', 2],
    ['certificates/certificate-read-service', 1],
    ['events/agenda-service', 1],
    ['events/event-area-counts', 1],
    ['events/event-repository', 2],
    ['events/online-room-service', 1],
    ['events/registration-read-service', 1],
    ['exports/export-service', 2],
    ['gamification/xp-service', 2],
    ['proposals/call-service', 1],
    ['raffles/raffle-public-view-service', 1],
    ['review/review-service', 2],
    ['review/submission-service', 1],
    ['speakers/speaker-portal-service', 1],
    ['sponsors/sponsor-portal-service', 2],
  ])('%s tem %i leituras juntas e não escreve nelas', (name, expected) => {
    const source = readFileSync(`src/lib/${name}.ts`, 'utf8');
    const starts = [...source.matchAll(/readTenant\(/g)].map((m) => m.index);
    expect(starts.length).toBeGreaterThanOrEqual(expected);
    for (const start of starts) {
      let depth = 0;
      let end = start + 'readTenant'.length;
      do {
        if (source[end] === '(') depth += 1;
        if (source[end] === ')') depth -= 1;
        end += 1;
      } while (depth > 0 && end < source.length);
      expect(source.slice(start, end)).not.toMatch(
        /\.(create|createMany|update|updateMany|upsert|delete|deleteMany)\(|executeRaw|recordAudit/,
      );
    }
  });
});
