/** FASE 171 — vários processos do web na mesma porta. */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import {
  decideExit,
  planWebProcesses,
  poolExceedsDatabase,
} from '../../src/domain/platform/web-process-rules';
import {
  exportMetrics,
  incCounter,
  mergeMetrics,
  observeDuration,
  renderMetrics,
  resetMetrics,
  type MetricsSnapshot,
} from '../../src/lib/observability/metrics';

describe('plano dos processos', () => {
  it('um processo por padrão, com o pool inteiro', () => {
    expect(planWebProcesses({})).toMatchObject({ ok: true, processes: 1, env: { DB_POOL_MAX: '25' } });
  });

  it('o pool é do contêiner: divide, não multiplica', () => {
    expect(planWebProcesses({ WEB_PROCESSES: '4', DB_POOL_MAX: '60', ADMIN_DB_POOL_MAX: '20' })).toEqual({
      ok: true, processes: 4, env: { DB_POOL_MAX: '15', ADMIN_DB_POOL_MAX: '5' },
    });
  });

  it.each([
    [{ WEB_PROCESSES: '0' }], [{ WEB_PROCESSES: '33' }], [{ WEB_PROCESSES: 'auto' }], [{ WEB_PROCESSES: '-2' }],
    [{ WEB_PROCESSES: '4', DB_POOL_MAX: '15' }], [{ DB_POOL_MAX: 'muitas' }],
  ])('recusa %j', (env) => {
    expect(planWebProcesses(env).ok).toBe(false);
  });

  it('quem nunca atendeu não é reposto; quem morre cedo espera cada vez mais, com teto', () => {
    expect(decideExit({ everListened: false, livedMs: 10, consecutiveEarlyExits: 1 })).toEqual({ action: 'ABORT' });
    const delay = (n: number) => {
      const decision = decideExit({ everListened: true, livedMs: 10, consecutiveEarlyExits: n });
      return decision.action === 'RESTART' ? decision.delayMs : null;
    };
    expect([1, 2, 3, 99].map(delay)).toEqual([1_000, 2_000, 4_000, 30_000]);
  });

  it('avisa quando o contêiner pode abrir mais do que o banco comporta', () => {
    const input = { processes: 4, poolPerProcess: 15, adminPoolPerProcess: 5, maxConnections: 200 };
    expect(poolExceedsDatabase(input)).toBeNull();
    expect(poolExceedsDatabase({ ...input, maxConnections: 100 })).toContain('80');
  });
});

describe('métricas somadas', () => {
  const snapshot = (value: number): MetricsSnapshot => ({
    uptimeSeconds: value,
    counters: [['c', { name: 'http_total', labels: {}, value }]],
    gauges: [['g', { name: 'fila', labels: {}, value }]],
    durations: [['d', { name: 'lat', labels: {}, counts: [value, 1], sum: value, count: value + 1 }]],
  } as unknown as MetricsSnapshot);

  it('contador e histograma somam; medida instantânea não', () => {
    const merged = mergeMetrics(snapshot(1), [snapshot(2), snapshot(3)]);
    expect(merged.counters[0]![1].value).toBe(6);
    expect(merged.durations[0]![1].counts).toEqual([6, 3]);
    expect(merged.gauges[0]![1].value).toBe(1);
  });

  it('o que atravessa o canal entre processos ainda se apresenta', () => {
    resetMetrics();
    incCounter('http_total', { rota: '/x' }, 2);
    observeDuration('latencia_ms', 12);
    const other = JSON.parse(JSON.stringify(exportMetrics())) as MetricsSnapshot;
    const text = renderMetrics(mergeMetrics(exportMetrics(), [other]));
    resetMetrics();
    expect(text).toMatch(/http_total\{rota="\/x"\} 4/);
    expect(text).toMatch(/latencia_ms_count\S* 2/);
  });

  it('série que só existe no outro processo aparece, e o local não é alterado', () => {
    const local = { ...snapshot(1), counters: [] } as MetricsSnapshot;
    expect(mergeMetrics(local, [snapshot(5)]).counters[0]![1].value).toBe(5);
    expect(local.counters).toEqual([]);
  });
});

describe('subida de verdade', () => {
  const folder = mkdtempSync(path.join(tmpdir(), 'koveno-cluster-'));
  // No Windows a pasta de trabalho do processo morto pode seguir presa: limpeza não é asserção.
  afterAll(() => {
    try {
      rmSync(folder, { recursive: true, force: true });
    } catch {
      // Fica na pasta temporária do sistema.
    }
  });

  function start(server: string, env: Record<string, string>) {
    const cwd = mkdtempSync(path.join(folder, 'c-'));
    writeFileSync(path.join(cwd, 'server.js'), server);
    writeFileSync(path.join(cwd, 'package.json'), '{"type":"module"}');
    const child = spawn(process.execPath, [path.resolve('ops/web/cluster.ts')], {
      cwd, env: { ...process.env, DB_POOL_MAX: '60', ...env }, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    return {
      child,
      output: () => output,
      exit: new Promise<number | null>((resolve) => child.on('exit', resolve)),
    };
  }
  const until = async (check: () => boolean) => {
    for (let attempt = 0; attempt < 150 && !check(); attempt += 1) await new Promise((r) => setTimeout(r, 100));
    expect(check()).toBe(true);
  };

  it('configuração que não cabe recusa a subida', async () => {
    const run = start('', { WEB_PROCESSES: '4', DB_POOL_MAX: '8' });
    expect(await run.exit).toBe(1);
    expect(run.output()).toContain('configuração recusada');
  }, 30_000);

  it('recusa de subida do servidor derruba o contêiner, em vez de virar laço', async () => {
    const run = start('process.exit(3);', { WEB_PROCESSES: '2' });
    expect(await run.exit).toBe(3);
  }, 30_000);

  it('processo que morre atendendo é reposto, com a fatia do pool', async () => {
    const run = start(
      `import http from 'node:http';
       http.createServer((q, s) => { s.end('ok'); if (q.url === '/morra') process.exit(9); })
         .listen(0, '127.0.0.1', function () { console.log('PORTA', this.address().port, process.env.DB_POOL_MAX); });`,
      { WEB_PROCESSES: '2' },
    );
    try {
      await until(() => run.output().split('PORTA').length - 1 === 2);
      expect(run.output()).toMatch(/PORTA \d+ 30/);
      const port = /PORTA (\d+)/.exec(run.output())![1];
      await fetch(`http://127.0.0.1:${port}/morra`).catch(() => null);
      await until(() => run.output().split('PORTA').length - 1 === 3);
      expect((await fetch(`http://127.0.0.1:${port}/`)).status).toBe(200);
    } finally {
      run.child.kill('SIGKILL');
      await run.exit;
    }
  }, 40_000);
});

describe('produção', () => {
  it('os valores do compose de produção passam na própria regra', async () => {
    const { readFileSync } = await import('node:fs');
    const compose = readFileSync('docker-compose.prod.yml', 'utf8');
    const read = (name: string) => new RegExp(`${name}: \\$\\{${name}:-(\\d+)\\}`).exec(compose)?.[1];
    const plan = planWebProcesses({
      WEB_PROCESSES: read('WEB_PROCESSES'), DB_POOL_MAX: read('DB_POOL_MAX'), ADMIN_DB_POOL_MAX: read('ADMIN_DB_POOL_MAX'),
    });
    expect(plan).toMatchObject({ ok: true, processes: 4 });
  });
});
