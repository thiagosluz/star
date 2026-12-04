/**
 * Leituras da mesma página na mesma transação (FASE 171 · ADR-600)
 *
 * Cada `withTenant` são quatro idas ao banco (BEGIN, contexto, consulta, COMMIT) e uma conexão
 * do pool. Layout e página são componentes independentes, e juntar as consultas deles à mão
 * obrigaria um a conhecer o outro. Aqui quem lê continua isolado: leituras disparadas no mesmo
 * instante da MESMA requisição e da MESMA instituição dividem a transação.
 *
 * SÓ LEITURA. No Postgres um erro invalida a transação inteira; para que a leitura que falhou
 * não derrube as vizinhas, a que falhou e as que vinham depois são refeitas sozinhas — e refazer
 * uma escrita a aplicaria duas vezes.
 */
import { cache } from 'react';

import { withTenant, type TxClient } from '@/lib/db/tenant-client';

type Read = (tx: TxClient) => Promise<unknown>;

interface PendingRead {
  run: Read;
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
}

type RunInTransaction = <T>(tenantId: string, fn: (tx: TxClient) => Promise<T>) => Promise<T>;

export class ReadBatcher {
  private readonly pending = new Map<string, PendingRead[]>();

  constructor(
    private readonly runInTransaction: RunInTransaction = withTenant,
    private readonly schedule: (flush: () => void) => void = (flush) => void setImmediate(flush),
  ) {}

  read<T>(tenantId: string, run: (tx: TxClient) => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const entry: PendingRead = { run, resolve: resolve as (value: unknown) => void, reject };
      const queue = this.pending.get(tenantId);
      if (queue) {
        queue.push(entry);
        return;
      }
      this.pending.set(tenantId, [entry]);
      this.schedule(() => void this.flush(tenantId));
    });
  }

  private async flush(tenantId: string): Promise<void> {
    const batch = this.pending.get(tenantId) ?? [];
    // Sai da fila ANTES de rodar: leitura pedida depois de uma escrita nunca entra numa
    // transação que já começou.
    this.pending.delete(tenantId);

    if (batch.length === 1) return this.runAlone(tenantId, batch[0]!);

    let done = 0;
    try {
      await this.runInTransaction(tenantId, async (tx) => {
        for (const entry of batch) {
          entry.resolve(await entry.run(tx));
          done += 1;
        }
      });
    } catch {
      await Promise.all(batch.slice(done).map((entry) => this.runAlone(tenantId, entry)));
    }
  }

  private async runAlone(tenantId: string, entry: PendingRead): Promise<void> {
    try {
      entry.resolve(await this.runInTransaction(tenantId, entry.run));
    } catch (error) {
      entry.reject(error);
    }
  }
}

const requestBatcher = cache(() => new ReadBatcher());

/**
 * Como `withTenant`, para leitura. Fora de uma renderização (worker, rota de API, Server Action,
 * teste) não existe requisição a que pertencer e a chamada é `withTenant` puro — é assim que
 * duas pessoas nunca dividem transação.
 */
export function readTenant<T>(tenantId: string, run: (tx: TxClient) => Promise<T>): Promise<T> {
  const batcher = requestBatcher();
  // Fora da renderização o `cache()` do React não guarda nada: duas chamadas, dois objetos.
  if (!tenantId || batcher !== requestBatcher()) return withTenant(tenantId, run);
  return batcher.read(tenantId, run);
}
