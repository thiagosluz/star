/**
 * Métricas de TODOS os processos do web (FASE 171 · ADR-599).
 *
 * Com vários processos na mesma porta, o coletor cai num deles por vez: sem somar, o contador
 * subiria e desceria a cada leitura, e o alerta de erro 5xx veria uma fração. O primário
 * (`ops/web/cluster.ts`) faz a ponte; com um processo só, devolve o registro local.
 */
import { randomUUID } from 'node:crypto';

import { exportMetrics, mergeMetrics, type MetricsSnapshot } from './metrics';

const COLLECT_TIMEOUT_MS = 2_500;

interface BridgeMessage {
  type?: string;
  requestId?: string;
  snapshots?: MetricsSnapshot[];
}

const holder = globalThis as unknown as {
  __kovenoMetricsBridge?: Map<string, (snapshots: MetricsSnapshot[]) => void>;
};

function isClusterWorker(): boolean {
  return Number(process.env.WEB_PROCESS_COUNT ?? 1) > 1 && typeof process.send === 'function';
}

/** Uma vez por processo, na subida. */
export function startMetricsBridge(): void {
  if (!isClusterWorker() || holder.__kovenoMetricsBridge) return;
  const pending = (holder.__kovenoMetricsBridge = new Map());

  process.on('message', (raw: unknown) => {
    const message = (raw ?? {}) as BridgeMessage;
    if (!message.requestId) return;
    if (message.type === 'koveno:metrics:collect') {
      process.send?.({
        type: 'koveno:metrics:snapshot',
        requestId: message.requestId,
        snapshot: exportMetrics(),
      });
    }
    if (message.type === 'koveno:metrics:response') {
      pending.get(message.requestId)?.(message.snapshots ?? []);
    }
  });
}

export async function collectMetrics(): Promise<MetricsSnapshot> {
  const local = exportMetrics();
  const pending = holder.__kovenoMetricsBridge;
  if (!pending) return local;

  const requestId = randomUUID();
  const others = await new Promise<MetricsSnapshot[]>((resolve) => {
    const timer = setTimeout(() => resolve([]), COLLECT_TIMEOUT_MS);
    pending.set(requestId, (snapshots) => {
      clearTimeout(timer);
      resolve(snapshots);
    });
    process.send?.({ type: 'koveno:metrics:request', requestId });
  });
  pending.delete(requestId);

  return mergeMetrics(local, others);
}
