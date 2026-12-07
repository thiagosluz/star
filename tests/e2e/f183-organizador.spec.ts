import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';

import { RUN_ID, cleanupRun, createActivity, createEvent, createTenant, e2eDb, grantRole, linkUser, openDetails, signOut } from './helpers';

const PASSWORD = 'senha-forte-e2e-2026';

/**
 * FASE 183 — P1 do organizador, no navegador:
 *  1. Administração avisa que a página da instituição não está no ar (ADR-651);
 *  2. o cadastro começa pelo template, não pergunta a situação, o fuso é lista e o
 *     evento nasce RASCUNHO no banco (ADR-646/648);
 *  3. a raiz recolhe gráficos e exportação, e o verso do crachá tem tela própria
 *     ao lado do Credenciamento (ADR-647);
 *  4. "Lotada" é calculada pelas vagas e a carga horária é editada em horas (ADR-649);
 *  5. a caixa de saída pagina de 20 em 20 e o aviso fala com o dono (ADR-650).
 */
test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

test('FASE 183: o caminho do organizador, do cadastro à comunicação', async ({ page }) => {
  test.setTimeout(180_000);

  const tenant = await createTenant({ label: 'f183-org', name: `Instituição F183 ${RUN_ID}` });
  const email = `f183.dono.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;
  const cadastro = await page.request.post('/api/auth/sign-up/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { name: `Dona F183 ${RUN_ID}`, email, password: PASSWORD },
  });
  expect(cadastro.ok()).toBe(true);
  const dona = await e2eDb.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  await linkUser({ tenantId: tenant.id, userId: dona.id, kind: 'MEMBER' });
  await grantRole({ tenantId: tenant.id, userId: dona.id, role: 'OWNER' });

  await signOut(page);
  const login = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email, password: PASSWORD },
  });
  expect(login.ok()).toBe(true);

  // ── 1. O aviso da página da instituição ───────────────────────────────────
  await page.goto(`/t/${tenant.slug}/administracao`);
  const aviso = page.getByTestId('admin-tenant-page-notice');
  await expect(aviso).toContainText('A página da sua instituição ainda não está no ar');
  await expect(aviso.getByRole('link', { name: 'Montar a página' })).toHaveAttribute(
    'href',
    `/t/${tenant.slug}/administracao/pagina`,
  );

  // ── 2. O cadastro do evento ───────────────────────────────────────────────
  await page.goto(`/t/${tenant.slug}/administracao/eventos/novo`);
  const form = page.getByTestId('create-event');
  await expect(form.getByTestId('event-create-templates')).toContainText('1. Comece por um template');
  await expect(form.getByLabel('Situação')).toHaveCount(0);
  await expect(page.getByTestId('event-create-modules-adjust')).not.toHaveAttribute('open', '');

  await form.locator('input[name="title"]').fill(`Encontro F183 ${RUN_ID}`);
  await openDetails(page, 'event-create-advanced');
  await form.locator('input[name="slug"]').fill(`encontro-f183-${RUN_ID}`);
  const fuso = form.getByLabel('Fuso horário');
  await fuso.selectOption({ label: 'Manaus, Amazonas (UTC−4)' });
  await form.getByTestId('admin-submit').click();
  await expect(page).toHaveURL(
    new RegExp(`/t/${tenant.slug}/administracao/eventos/[0-9a-f-]{36}\\?criado=1`),
    { timeout: 15_000 },
  );
  await expect(page.getByTestId('event-created-notice')).toContainText('Evento criado');

  const criado = await e2eDb.event.findFirstOrThrow({
    where: { tenantId: tenant.id, slug: `encontro-f183-${RUN_ID}` },
    select: { id: true, status: true, timezone: true },
  });
  expect([criado.status, criado.timezone]).toEqual(['DRAFT', 'America/Manaus']);

  // ── 3. A raiz, recolhida, e o verso do crachá com tela própria ────────────
  const evento = await createEvent({ tenantId: tenant.id, slug: `vitrine-f183-${RUN_ID}`, title: `Vitrine F183 ${RUN_ID}` });
  const raiz = `/t/${tenant.slug}/administracao/eventos/${evento.id}`;
  await page.goto(raiz);
  await expect(page.getByTestId('event-overview-kpis')).toBeVisible();
  await expect(page.getByTestId('event-charts-details')).not.toHaveAttribute('open', '');
  await expect(page.getByTestId('event-export')).toBeHidden();
  await openDetails(page, 'event-export-details');
  await expect(page.getByTestId('event-export-create-participantes')).toBeVisible();

  await page.goto(`${raiz}/dados`);
  await page.getByTestId('event-data-badge-back-link').click();
  await expect(page).toHaveURL(new RegExp(`${raiz}/cracha-verso$`));
  await expect(page.getByTestId('event-badge-back-section')).toBeVisible();
  await expect(page.getByTestId('badge-back-enabled')).toBeVisible();

  // ── 4. "Lotada" calculada e a carga em horas ──────────────────────────────
  const atividade = await createActivity({
    tenantId: tenant.id,
    eventId: evento.id,
    slug: `oficina-f183-${RUN_ID}`,
    title: 'Oficina F183',
    capacity: 1,
    workloadMinutes: 90,
  });
  await e2eDb.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true)`;
    await tx.activity.update({ where: { id: atividade.id }, data: { confirmedCount: 1 } });
  });

  await page.goto(`${raiz}/programacao`);
  const linha = page.getByTestId(`activity-row-${atividade.id}`);
  await expect(linha).toContainText('Lotada');
  await linha.getByTestId(`edit-activity-${atividade.id}`).click();
  const edicao = page.getByTestId(`activity-form-${atividade.id}`);
  const situacao = edicao.getByLabel('Situação');
  await expect(situacao).toHaveValue('SCHEDULED');
  await expect(situacao.locator('option')).toHaveText([
    'Rascunho (só a equipe vê)',
    'Programada (aparece na programação)',
    'Cancelada',
  ]);
  const carga = edicao.getByLabel('Carga horária (horas)');
  await expect(carga).toHaveValue('1,5');
  await carga.fill('2h30');
  await edicao.getByTestId('admin-submit').click();
  await expect(edicao.getByTestId(`activity-form-${atividade.id}-feedback`)).toBeVisible({ timeout: 15_000 });
  await expect
    .poll(async () =>
      e2eDb.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true)`;
        return (await tx.activity.findUniqueOrThrow({ where: { id: atividade.id }, select: { workloadMinutes: true } }))
          .workloadMinutes;
      }),
    )
    .toBe(150);

  // ── 5. A caixa de saída paginada ──────────────────────────────────────────
  const base = Date.now() - 3_600_000;
  await e2eDb.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true)`;
    await tx.emailMessage.createMany({
      data: Array.from({ length: 25 }, (_, indice) => ({
        tenantId: tenant.id,
        to: `pessoa${indice}.${RUN_ID}@example.test`,
        template: 'TEST',
        subject: `Mensagem F183 ${indice}`,
        html: '<p>oi</p>',
        text: 'oi',
        status: 'SENT' as const,
        createdAt: new Date(base + indice * 1000),
      })),
    });
  });

  await page.goto(`/t/${tenant.slug}/administracao/comunicacao`);
  const paginacao = page.getByTestId('communication-pagination');
  await expect(paginacao).toContainText('Mostrando 1–20 de 25');
  await page.getByTestId('communication-next-page').click();
  await expect(paginacao).toContainText('Mostrando 21–25 de 25');
  await expect(page.getByTestId('communication-messages')).toContainText('Mensagem F183 0');
  await expect(page.getByTestId('communication-messages')).not.toContainText('Mensagem F183 24');
});
