#!/usr/bin/env node
/**
 * JavaScript dos editores (FASE 177): `node ops/perf/js-dos-editores.mjs`
 *
 * Abre cada tela de editor num navegador NOVO (sem cache) com a conta de dono do seed e soma
 * os bytes de script que a página baixou até ficar ociosa — separando o que chegou ANTES do
 * `load` (o que atrasa a tela ficar usável) do que chegou depois. É a régua do `next/dynamic`:
 * ele não muda o total quando o editor aparece na primeira tela; muda QUANDO os bytes chegam.
 *
 * Roda contra o container desta máquina. Exige `npm run db:seed:dev`.
 */
import { chromium } from '@playwright/test';
import 'dotenv/config';
import pg from 'pg';

const BASE = process.env.PERF_BASE_URL ?? 'http://localhost:3000';
if (!/^http:\/\/(localhost|127\.0\.0\.1)/.test(BASE)) throw new Error('o medidor só roda contra esta máquina');

const db = new pg.Client({ connectionString: process.env.MIGRATE_DATABASE_URL });
await db.connect();
const one = async (sql) => (await db.query(sql)).rows[0];
const evento = await one(
  `SELECT e.id FROM events e JOIN tenants t ON t.id = e."tenantId"
    WHERE t.slug = 'ufba-demo' AND e."deletedAt" IS NULL AND EXISTS (SELECT 1 FROM tracks k WHERE k."eventId" = e.id)
    LIMIT 1`,
);
const modelo = await one(
  `SELECT c.id, c."eventId" FROM certificate_templates c JOIN tenants t ON t.id = c."tenantId"
     LEFT JOIN events e ON e.id = c."eventId"
    WHERE t.slug = 'ufba-demo' AND e."deletedAt" IS NULL ORDER BY c."eventId" NULLS FIRST, c.id LIMIT 1`,
);
await db.end();

const t = '/t/ufba-demo/administracao';
const ROTAS = [
  ['página pública (blocos)', `${t}/eventos/${evento.id}/pagina`],
  ['chamadas e trilhas (rubrica)', `${t}/eventos/${evento.id}/chamadas`],
  ['nova chamada (rubrica)', `${t}/eventos/${evento.id}/chamadas/nova`],
  ['modelos de certificado (galeria)', `${t}/certificados/modelos`],
  ...(modelo
    ? [[
        'modelo de certificado (editar)',
        modelo.eventId
          ? `${t}/eventos/${modelo.eventId}/certificados/modelos/${modelo.id}/editar`
          : `${t}/certificados/modelos/${modelo.id}/editar`,
      ]]
    : []),
];

const browser = await chromium.launch();
const resultados = [];

for (const [nome, rota] of ROTAS) {
  const contexto = await browser.newContext({ baseURL: BASE });
  const login = await contexto.request.post('/api/auth/sign-in/email', {
    headers: { origin: BASE },
    data: { email: 'owner@eventflow.test', password: process.env.SEED_TEST_PASSWORD },
  });
  if (!login.ok()) throw new Error(`login: HTTP ${login.status()}`);

  const page = await contexto.newPage();
  const resposta = await page.goto(rota, { waitUntil: 'networkidle' });
  if (resposta?.status() !== 200) throw new Error(`${rota} respondeu ${resposta?.status()}`);

  const medida = await page.evaluate(() => {
    const navegacao = performance.getEntriesByType('navigation')[0];
    const scripts = performance
      .getEntriesByType('resource')
      .filter((entrada) => entrada.initiatorType === 'script' || entrada.name.endsWith('.js'));
    const kb = (lista) => Math.round(lista.reduce((soma, entrada) => soma + entrada.encodedBodySize, 0) / 1024);
    return {
      antesDoLoad: kb(scripts.filter((entrada) => entrada.responseEnd <= navegacao.loadEventStart)),
      depois: kb(scripts.filter((entrada) => entrada.responseEnd > navegacao.loadEventStart)),
      arquivos: scripts.length,
      load: Math.round(navegacao.loadEventStart),
    };
  });
  resultados.push({ tela: nome, ...medida });
  await contexto.close();
}

await browser.close();
console.log('JS em KB (comprimido), por tela de editor');
console.table(resultados);
