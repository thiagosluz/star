/**
 * Sobe o web em N processos (FASE 171 · ADR-599). Com `WEB_PROCESSES=1`, é o `server.js` de
 * sempre, no mesmo processo.
 *
 * O primário não atende: distribui conexões, repõe quem morre, encerra sem cortar pedido e
 * repassa as métricas, que são de cada processo.
 */
import cluster, { type Worker } from 'node:cluster';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { decideExit, isStable, planWebProcesses } from '../../src/domain/platform/web-process-rules.ts';

const SERVER = path.resolve('server.js');
/** Abaixo dos 10 s que o Docker dá antes de matar o contêiner. */
const SHUTDOWN_GRACE_MS = 8_000;
const METRICS_TIMEOUT_MS = 1_000;
/** Contadores de processo morto continuam valendo; mais que isto, o problema é outro. */
const MAX_RETIRED = 50;

const log = (level: string, event: string, fields: Record<string, unknown> = {}) =>
  console.log(JSON.stringify({ timestamp: new Date().toISOString(), level, event, ...fields }));

const plan = planWebProcesses(process.env);

if (!plan.ok) {
  log('error', 'web: configuração recusada', { message: plan.message });
  process.exit(1);
} else if (plan.processes === 1) {
  await import(pathToFileURL(SERVER).href);
} else {
  runPrimary(plan.processes, plan.env);
}

function runPrimary(processes: number, env: Record<string, string>): void {
  const bornAt = new Map<number, number>();
  const snapshots = new Map<number, unknown>();
  const retired: unknown[] = [];
  let everListened = false;
  let earlyExits = 0;
  let stopping = false;

  cluster.setupPrimary({ exec: SERVER });

  const spawn = () => {
    const worker = cluster.fork({ ...env, WEB_PROCESS_COUNT: String(processes) });
    bornAt.set(worker.id, Date.now());
    worker.on('message', (message: unknown) => void onMessage(worker, message));
    worker.on('listening', () => {
      everListened = true;
    });
  };

  async function onMessage(worker: Worker, message: unknown): Promise<void> {
    const { type, requestId } = (message ?? {}) as { type?: string; requestId?: string };
    if (type !== 'koveno:metrics:request' || !requestId) return;

    const others = Object.values(cluster.workers ?? {}).filter(
      (candidate): candidate is Worker => candidate !== undefined && candidate.id !== worker.id && candidate.isConnected(),
    );
    await Promise.all(others.map((other) => askMetrics(other, requestId)));
    if (worker.isConnected()) {
      worker.send({
        type: 'koveno:metrics:response',
        requestId,
        snapshots: [...others.map((other) => snapshots.get(other.id)).filter(Boolean), ...retired],
      });
    }
  }

  /** Quem não responde a tempo entra com a última leitura: processo ocupado não some da soma. */
  function askMetrics(worker: Worker, requestId: string): Promise<void> {
    return new Promise((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        worker.off('message', onReply);
        resolve();
      };
      const onReply = (message: unknown) => {
        const reply = (message ?? {}) as { type?: string; requestId?: string; snapshot?: unknown };
        if (reply.type !== 'koveno:metrics:snapshot' || reply.requestId !== requestId) return;
        snapshots.set(worker.id, reply.snapshot);
        finish();
      };
      const timer = setTimeout(finish, METRICS_TIMEOUT_MS);
      worker.on('message', onReply);
      worker.send({ type: 'koveno:metrics:collect', requestId }, (error) => {
        if (error) finish();
      });
    });
  }

  cluster.on('exit', (worker, code, signal) => {
    const livedMs = Date.now() - (bornAt.get(worker.id) ?? Date.now());
    bornAt.delete(worker.id);
    const last = snapshots.get(worker.id);
    snapshots.delete(worker.id);
    if (last && retired.length < MAX_RETIRED) retired.push(last);

    if (stopping) return;

    earlyExits = isStable(livedMs) ? 0 : earlyExits + 1;
    const decision = decideExit({ everListened, livedMs, consecutiveEarlyExits: earlyExits });
    log('error', 'web: processo encerrou', { pid: worker.process.pid, code, signal, livedMs, decision: decision.action });

    if (decision.action === 'ABORT') {
      stopping = true;
      for (const other of Object.values(cluster.workers ?? {})) other?.process.kill('SIGKILL');
      process.exit(code || 1);
    }
    setTimeout(() => {
      if (!stopping) spawn();
    }, decision.delayMs);
  });

  const stop = (signal: NodeJS.Signals) => {
    if (stopping) return;
    stopping = true;
    log('info', 'web: encerrando', { signal });
    const alive = Object.values(cluster.workers ?? {}).filter((worker) => worker !== undefined);
    let remaining = alive.length;
    if (remaining === 0) process.exit(0);
    for (const worker of alive) {
      worker.once('exit', () => {
        remaining -= 1;
        if (remaining === 0) process.exit(0);
      });
      worker.process.kill('SIGTERM');
    }
    // Telão aberto (SSE) nunca termina sozinho.
    setTimeout(() => {
      for (const worker of Object.values(cluster.workers ?? {})) worker?.process.kill('SIGKILL');
      process.exit(0);
    }, SHUTDOWN_GRACE_MS).unref();
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);

  log('info', 'web: processos', { processes, ...env });
  for (let index = 0; index < processes; index += 1) spawn();
}
