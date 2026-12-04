#!/usr/bin/env node
/**
 * Bancada de carga (FASE 171): `npm run perf [-- --simultaneos=50 --pedidos=600]`
 *
 * Cenário FIXO, para que antes e depois sejam comparáveis. Mede o container `eventflow-web`
 * desta máquina com as contas de teste: os números comparam versões, não dizem quanto um
 * servidor aguenta, porque quem gera a carga disputa a mesma CPU.
 *
 * CPU por pedido sai do cgroup do container, e transações do contador do Postgres: são os dois
 * custos que a vazão esconde.
 */
import { execFileSync } from 'node:child_process';
import { request as httpRequest, Agent } from 'node:http';

import 'dotenv/config';
import pg from 'pg';

const option = (name, fallback) => {
  const found = process.argv.find((argument) => argument.startsWith(`--${name}=`));
  return found ? Number(found.split('=')[1]) : fallback;
};

const BASE = new URL(process.env.PERF_BASE_URL ?? 'http://localhost:3000');
if (!['localhost', '127.0.0.1'].includes(BASE.hostname)) throw new Error('a bancada só roda contra esta máquina');

const CONCURRENCY = option('simultaneos', 50);
const REQUESTS = option('pedidos', 600);
const CONTAINER = process.env.PERF_CONTAINER ?? 'eventflow-web';
/** Uma conexão ociosa só publica seus contadores depois de até dez segundos. */
const STATS_FLUSH_MS = 11_000;

const agent = new Agent({ keepAlive: true, maxSockets: 400 });
const db = new pg.Client({ connectionString: process.env.MIGRATE_DATABASE_URL });
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function get(path, cookie) {
  return new Promise((resolve, reject) => {
    const started = performance.now();
    const request = httpRequest(
      new URL(path, BASE),
      { agent, headers: { accept: 'text/html', ...(cookie ? { cookie } : {}) } },
      (response) => {
        let bytes = 0;
        response.on('data', (chunk) => (bytes += chunk.length));
        response.on('end', () => resolve({ status: response.statusCode, bytes, ms: performance.now() - started }));
        response.on('error', reject);
      },
    );
    request.on('error', reject);
    request.end();
  });
}

async function login(email) {
  const response = await fetch(new URL('/api/auth/sign-in/email', BASE), {
    method: 'POST',
    headers: { origin: BASE.origin, 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: process.env.SEED_TEST_PASSWORD }),
  });
  if (!response.ok) throw new Error(`login de ${email}: HTTP ${response.status} (rode npm run db:seed:dev)`);
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(';')[0])
    .join('; ');
}

function cpuMicros() {
  const stat = execFileSync('docker', ['exec', CONTAINER, 'cat', '/sys/fs/cgroup/cpu.stat'], {
    encoding: 'utf8',
    env: { ...process.env, MSYS_NO_PATHCONV: '1' },
  });
  return Number(/usage_usec (\d+)/.exec(stat)[1]);
}

async function transactions() {
  await wait(STATS_FLUSH_MS);
  const { rows } = await db.query(
    "SELECT xact_commit + xact_rollback AS total FROM pg_stat_database WHERE datname = current_database()",
  );
  return Number(rows[0].total);
}

async function load(path, cookie) {
  const times = [];
  let next = 0;
  let failures = 0;
  const started = performance.now();
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next++ < REQUESTS) {
        const result = await get(path, cookie).catch(() => null);
        if (!result || result.status !== 200) failures += 1;
        else times.push(result.ms);
      }
    }),
  );
  times.sort((a, b) => a - b);
  const at = (fraction) => Math.round(times[Math.min(times.length - 1, Math.floor(times.length * fraction))] ?? 0);
  return { rps: Math.round(REQUESTS / ((performance.now() - started) / 1000)), p50: at(0.5), p95: at(0.95), failures };
}

await db.connect();
const participant = await login('participante@eventflow.test');
const owner = await login('owner@eventflow.test');
const tenant = '/t/ufba-demo';
const { rows } = await db.query(
  "SELECT e.id FROM events e JOIN tenants t ON t.id = e.\"tenantId\" WHERE t.slug = 'ufba-demo' AND e.slug = 'congresso-2026'",
);

const SCENARIOS = [
  ['evento, visitante', `${tenant}/eventos/congresso-2026`, ''],
  ['evento, participante', `${tenant}/eventos/congresso-2026`, participant],
  ['painel, participante', `${tenant}/dashboard`, participant],
  ['minhas inscrições', `${tenant}/minhas-inscricoes`, participant],
  ['painel do evento, dono', `${tenant}/administracao/eventos/${rows[0].id}`, owner],
];

console.log(`simultâneos=${CONCURRENCY} pedidos=${REQUESTS}`);
for (const [label, path, cookie] of SCENARIOS) {
  for (let index = 0; index < 60; index += 1) await get(path, cookie); // JIT e caches quentes
  const before = await transactions();
  const bytes = (await get(path, cookie)).bytes;
  const cpuStart = cpuMicros();
  const result = await load(path, cookie);
  const cpu = (cpuMicros() - cpuStart) / 1000 / REQUESTS;
  const tx = ((await transactions()) - before) / (REQUESTS + 1);
  console.log(
    `${label.padEnd(24)} ${String(result.rps).padStart(4)}/s  p50 ${String(result.p50).padStart(5)} ms  p95 ${String(result.p95).padStart(5)} ms  ` +
      `CPU ${cpu.toFixed(1)} ms  tx ${tx.toFixed(1)}  HTML ${Math.round(bytes / 1024)} KB  falhas ${result.failures}`,
  );
}

await db.end();
agent.destroy();
