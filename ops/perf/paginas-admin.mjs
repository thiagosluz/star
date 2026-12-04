#!/usr/bin/env node
/**
 * Medidor das páginas administrativas (FASE 177):
 *   `node ops/perf/paginas-admin.mjs [--vezes=8] [--tenant=carga-f177]`
 *
 * Para cada página, pede N vezes em sequência (sem concorrência) e relata a MEDIANA de dois
 * tempos: até o primeiro byte (o que a pessoa espera para ver algo) e até o último (a página
 * inteira). Sem `<Suspense>`, os dois são quase iguais — a página só sai quando a última
 * consulta volta. Com `<Suspense>` granular, o primeiro cai e o segundo fica onde estava: é
 * essa diferença que a fase mede.
 *
 * Roda contra o container desta máquina com a conta de dono do seed (`npm run db:seed:dev`).
 * Os números comparam versões; não dizem quanto um servidor aguenta.
 */
import { createHmac } from 'node:crypto';
import { request as httpRequest, Agent } from 'node:http';

import 'dotenv/config';
import pg from 'pg';

const option = (name, fallback) => {
  const found = process.argv.find((argument) => argument.startsWith(`--${name}=`));
  return found ? Number(found.split('=')[1]) : fallback;
};

const BASE = new URL(process.env.PERF_BASE_URL ?? 'http://localhost:3000');
if (!['localhost', '127.0.0.1'].includes(BASE.hostname)) throw new Error('o medidor só roda contra esta máquina');

const TIMES = option('vezes', 8);
const TENANT = process.argv.find((argument) => argument.startsWith('--tenant='))?.split('=')[1] ?? 'ufba-demo';
if (!/^[a-z0-9-]+$/.test(TENANT)) throw new Error('--tenant inválido');
const agent = new Agent({ keepAlive: true });

function get(path, cookie) {
  return new Promise((resolve, reject) => {
    const started = performance.now();
    let firstByte = null;
    const request = httpRequest(
      new URL(path, BASE),
      { agent, headers: { accept: 'text/html', cookie } },
      (response) => {
        response.on('data', () => {
          firstByte ??= performance.now() - started;
        });
        response.on('end', () =>
          resolve({ status: response.statusCode, firstByte: firstByte ?? 0, total: performance.now() - started }),
        );
        response.on('error', reject);
      },
    );
    request.on('error', reject);
    request.end();
  });
}

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

const login = await fetch(new URL('/api/auth/sign-in/email', BASE), {
  method: 'POST',
  headers: { origin: BASE.origin, 'content-type': 'application/json' },
  body: JSON.stringify({ email: 'owner@eventflow.test', password: process.env.SEED_TEST_PASSWORD }),
});
if (!login.ok) throw new Error(`login: HTTP ${login.status} (rode npm run db:seed:dev)`);
/**
 * A instituição ativa é um cookie assinado (`ef_tenant`, ver `src/lib/auth/session.ts`); com
 * mais de um vínculo, sem ele a casca manda escolher. Assinado aqui com o segredo local.
 */
const contexto = `${TENANT}.${createHmac('sha256', process.env.BETTER_AUTH_SECRET ?? '').update(TENANT).digest('base64url')}`;
const cookie = [
  ...login.headers.getSetCookie().map((header) => header.split(';')[0]),
  `ef_tenant=${contexto}`,
].join('; ');

const db = new pg.Client({ connectionString: process.env.MIGRATE_DATABASE_URL });
await db.connect();
const { rows } = await db.query(
  `SELECT e.id FROM events e JOIN tenants t ON t.id = e."tenantId"
    WHERE t.slug = $1 AND e."deletedAt" IS NULL
    ORDER BY (SELECT count(*) FROM registrations r WHERE r."eventId" = e.id) DESC LIMIT 1`,
  [TENANT],
);
await db.end();
const eventId = rows[0]?.id;
if (!eventId) throw new Error(`nenhum evento em ${TENANT}`);

const t = `/t/${TENANT}`;
const ev = `${t}/administracao/eventos/${eventId}`;
const PAGES = [
  `${t}/administracao`,
  `${t}/administracao/eventos`,
  ev,
  `${ev}/dados`,
  `${ev}/programacao`,
  `${ev}/demandas`,
  `${ev}/chamadas`,
  `${ev}/confirmacoes`,
  `${ev}/financeiro`,
  `${ev}/patrocinadores`,
  `${ev}/pesquisa`,
  `${ev}/sorteios`,
  `${ev}/certificados`,
  `${ev}/palestrantes`,
  `${ev}/anais`,
  `${t}/administracao/comunicacao`,
  `${t}/administracao/equipe`,
  `${t}/administracao/certificados`,
  `${t}/administracao/auditoria`,
  `${t}/participantes`,
  `${t}/panorama`,
];

/** Uma volta de aquecimento: a primeira visita compila e enche caches que a pessoa não paga. */
for (const path of PAGES) await get(path, cookie);

const results = [];
for (const path of PAGES) {
  const samples = [];
  for (let i = 0; i < TIMES; i += 1) samples.push(await get(path, cookie));
  const status = samples[0].status;
  if (status !== 200) throw new Error(`${path} respondeu ${status}: a medição só vale com a página de verdade`);
  results.push({
    pagina: path.replace(eventId, '<evento>'),
    status,
    primeiroByte: Math.round(median(samples.map((sample) => sample.firstByte))),
    total: Math.round(median(samples.map((sample) => sample.total))),
  });
}

results.sort((a, b) => b.total - a.total);
console.log(`mediana de ${TIMES} pedidos por página (ms)`);
console.table(results);
