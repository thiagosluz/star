/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  E2E — FASE 154: Painel Analítico da Pesquisa, Filtros, CSV Anonimizado e PDF
 *
 *  Prova na interface real + banco real:
 *    1. Aba "Resultados e análises" exibe síntese executiva, temas recorrentes
 *       e filtro funcional por segmento de NPS (Promotores × Detratores);
 *    2. Exportação CSV (`GET /api/t/<slug>/pesquisa/exportar`) devolve 200
 *       `text/csv`, omite nome/e-mail quando anônimo e inclui notas/comentários;
 *    3. Relatório Executivo PDF (`GET /api/t/<slug>/pesquisa/relatorio-pdf`)
 *       devolve 200 `application/pdf` iniciando em `%PDF-1.4` e rejeita UUID
 *       inválido com 400.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';

import {
  RUN_ID,
  cleanupRun,
  createEvent,
  createTenant,
  e2eDb,
  grantRole,
  linkUser,
  signOut,
} from './helpers';

const PASSWORD = 'senha-forte-e2e-2026';

test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

async function criarUsuario(
  page: import('@playwright/test').Page,
  tenantId: string,
  opts: { prefix: string; name: string; role: 'ADMIN' | 'PARTICIPANT' },
): Promise<{ id: string; email: string }> {
  const email = `${opts.prefix}.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;
  const response = await page.request.post('/api/auth/sign-up/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { name: opts.name, email, password: PASSWORD },
  });
  if (!response.ok()) throw new Error(`Falha ao cadastrar usuário: HTTP ${response.status()}`);

  const user = await e2eDb.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  await linkUser({
    tenantId,
    userId: user.id,
    kind: opts.role === 'ADMIN' ? 'MEMBER' : 'PARTICIPANT',
  });
  await grantRole({ tenantId, userId: user.id, role: opts.role });
  return { id: user.id, email };
}

test('FASE 154: painel analítico de satisfação, filtro de detratores, CSV anônimo e relatório PDF', async ({
  page,
}) => {
  test.setTimeout(180_000);

  const tenant = await createTenant({
    label: 'f154-analytics',
    name: `Instituição Analítica ${RUN_ID}`,
  });

  const event = await createEvent({
    tenantId: tenant.id,
    slug: `evento-f154-${RUN_ID}`,
    title: `Congresso Analítico ${RUN_ID}`,
  });

  const admin = await criarUsuario(page, tenant.id, {
    prefix: 'f154.admin',
    name: `Admin F154 ${RUN_ID}`,
    role: 'ADMIN',
  });
  const part1 = await criarUsuario(page, tenant.id, {
    prefix: 'f154.promotor',
    name: `Promotor Secreto ${RUN_ID}`,
    role: 'PARTICIPANT',
  });
  const part2 = await criarUsuario(page, tenant.id, {
    prefix: 'f154.detrator',
    name: `Detrator Secreto ${RUN_ID}`,
    role: 'PARTICIPANT',
  });

  // Semeia pesquisa anônima aberta com 2 respostas (1 Promotor + 1 Detrator)
  await e2eDb.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true)`;
    const surveyId = randomUUID();
    await tx.eventSurvey.create({
      data: {
        id: surveyId,
        tenantId: tenant.id,
        eventId: event.id,
        title: `Pesquisa ${RUN_ID}`,
        status: 'OPEN',
        anonymousResponses: true,
        certificateGate: 'SOFT_PROMPT',
        xpReward: 50,
        questions: [
          { id: 'organizacao', label: 'Organização', type: 'RATING_5', required: true, options: [] },
        ],
      },
    });
    await tx.eventSurveyResponse.createMany({
      data: [
        {
          id: randomUUID(),
          tenantId: tenant.id,
          eventId: event.id,
          surveyId,
          userId: part1.id,
          npsScore: 10,
          overallRating: 5,
          answers: { organizacao: 5 },
          highlightsText: 'Palestrantes excelentes e organização impecável.',
          improvementsText: 'Mais tempo de coffee break.',
          isAnonymous: true,
        },
        {
          id: randomUUID(),
          tenantId: tenant.id,
          eventId: event.id,
          surveyId,
          userId: part2.id,
          npsScore: 4,
          overallRating: 2,
          answers: { organizacao: 2 },
          highlightsText: 'Tema relevante.',
          improvementsText: 'Acústica da sala precisa de ajuste.',
          isAnonymous: true,
        },
      ],
    });
  });

  await signOut(page);
  const loginRes = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email: admin.email, password: PASSWORD },
  });
  expect(loginRes.ok()).toBe(true);

  await page.goto(`/t/${tenant.slug}/administracao/eventos/${event.id}/pesquisa?aba=resultados`);
  await expect(page.getByTestId('survey-analytics-panel')).toBeVisible();
  await expect(page.getByTestId('survey-executive-summary')).toContainText('NPS 0');
  await expect(page.getByTestId('survey-feedback-list')).not.toContainText('Promotor Secreto');

  // Filtro de Detratores mostra apenas o comentário do detrator
  await page.getByTestId('survey-filter-detractor').click();
  await expect(page.getByTestId('survey-feedback-list')).toContainText('Acústica da sala');
  await expect(page.getByTestId('survey-feedback-list')).not.toContainText('Palestrantes excelentes');

  // Exportação CSV anonimizada
  const csvHref = await page.getByTestId('survey-export-csv').getAttribute('href');
  const csvRes = await page.request.get(csvHref!);
  expect(csvRes.status()).toBe(200);
  expect(csvRes.headers()['content-type']).toContain('text/csv');
  const csvText = await csvRes.text();
  expect(csvText).toContain('Promotor');
  expect(csvText).toContain('Detrator');
  expect(csvText).not.toContain(part1.email);
  expect(csvText).not.toContain('Promotor Secreto');

  // Relatório Executivo PDF + guarda 400
  const pdfHref = await page.getByTestId('survey-export-pdf').getAttribute('href');
  const pdfRes = await page.request.get(pdfHref!);
  expect(pdfRes.status()).toBe(200);
  expect(pdfRes.headers()['content-type']).toContain('application/pdf');
  const pdfBuf = await pdfRes.body();
  expect(pdfBuf.subarray(0, 8).toString('latin1')).toBe('%PDF-1.4');

  const badPdf = await page.request.get(`/api/t/${tenant.slug}/pesquisa/relatorio-pdf?eventId=invalido`);
  expect(badPdf.status()).toBe(400);
});
