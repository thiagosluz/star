import { randomUUID } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';

import { RUN_ID, cleanupRun, createActivity, createEvent, createTenant, e2eDb, grantRole, linkUser, signOut } from './helpers';

const PASSWORD = 'senha-forte-e2e-2026';

/**
 * FASE 198 — as correções da auditoria, no navegador:
 *  1. abrir Participantes não marca crachá como impresso (ADR-708);
 *  2. `/verificacao` não afirma confirmação a quem só abriu o endereço (ADR-710);
 *  3. a página recusada explica o motivo no painel (ADR-713);
 *  4. a arte do certificado entra e é recusada SEM JavaScript (ADR-712);
 *  5. minicurso encerrado não é oferecido depois da inscrição.
 */
let tenant: { id: string; slug: string };
let organizadora: { id: string; email: string };
let participante: { id: string; email: string };

async function criarConta(page: Page, label: string): Promise<{ id: string; email: string }> {
  const email = `f198.${label}.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;
  const cadastro = await page.request.post('/api/auth/sign-up/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { name: `${label} F198 ${RUN_ID}`, email, password: PASSWORD },
  });
  expect(cadastro.ok()).toBe(true);
  const user = await e2eDb.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  return { id: user.id, email };
}

async function entrar(page: Page, email: string): Promise<void> {
  await signOut(page);
  const login = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email, password: PASSWORD },
  });
  expect(login.ok()).toBe(true);
}

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  tenant = await createTenant({ label: 'f198', name: `Instituição F198 ${RUN_ID}` });
  organizadora = await criarConta(page, 'organizadora');
  await linkUser({ tenantId: tenant.id, userId: organizadora.id });
  await grantRole({ tenantId: tenant.id, userId: organizadora.id, role: 'ADMIN' });
  participante = await criarConta(page, 'participante');
  await linkUser({ tenantId: tenant.id, userId: participante.id, kind: 'PARTICIPANT' });
  await grantRole({ tenantId: tenant.id, userId: participante.id, role: 'PARTICIPANT' });
  await page.close();
});

test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

test('abrir Participantes não imprime crachá nem grava exportação', async ({ page }) => {
  const event = await createEvent({ tenantId: tenant.id, slug: `f198-crachas-${RUN_ID}`, title: `Crachás F198 ${RUN_ID}` });
  await e2eDb.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true)`;
    await tx.registration.create({
      data: { tenantId: tenant.id, eventId: event.id, userId: participante.id, status: 'CONFIRMED' },
    });
    await tx.eventCredential.create({
      data: { tenantId: tenant.id, eventId: event.id, userId: participante.id, code: `F198${randomUUID().slice(0, 8)}`.toUpperCase() },
    });
  });

  await entrar(page, organizadora.email);
  const pedidos: string[] = [];
  page.on('request', (request) => pedidos.push(request.url()));
  await page.goto(`/t/${tenant.slug}/administracao/eventos/${event.id}/participantes`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.waitForLoadState('networkidle');

  expect(pedidos.filter((url) => /crachas\/folha|evento-pdf/.test(url))).toEqual([]);
  const credencial = await e2eDb.eventCredential.findFirstOrThrow({ where: { eventId: event.id } });
  expect(credencial.printedAt).toBeNull();
  expect(await e2eDb.auditLog.count({ where: { tenantId: tenant.id, action: 'EXPORT' } })).toBe(0);
});

test('a confirmação de e-mail só afirma o que sabe', async ({ page }) => {
  await signOut(page);
  await page.goto('/verificacao');
  await expect(page.getByTestId('verification-title')).toHaveText('Confirmação de e-mail');

  await entrar(page, participante.email);
  await page.goto('/verificacao?confirmado=1');
  await expect(page.getByTestId('verification-title')).toHaveText('Falta confirmar seu e-mail');

  await e2eDb.user.update({ where: { id: participante.id }, data: { emailVerified: true } });
  await entrar(page, participante.email);
  await page.goto('/verificacao?confirmado=1');
  await expect(page.getByTestId('verification-title')).toHaveText('E-mail confirmado!');
});

test('a página recusada explica no painel', async ({ page }) => {
  await entrar(page, participante.email);
  await page.goto(`/t/${tenant.slug}/administracao/equipe`);
  await expect(page).toHaveURL(new RegExp(`/t/${tenant.slug}/dashboard\\?acesso=negado$`));
  await expect(page.getByTestId('dashboard-access-denied')).toContainText('Você não tem acesso a essa página');

  await page.goto(`/t/${tenant.slug}/dashboard`);
  await expect(page.getByTestId('dashboard-access-denied')).toHaveCount(0);
});

test('a arte do certificado é enviada sem JavaScript, com o resultado na tela', async ({ page, browser }) => {
  await entrar(page, organizadora.email);
  await page.goto(`/t/${tenant.slug}/administracao/certificados/modelos`);
  await page.getByTestId('preset-use-classico-institucional').click();
  await page.getByTestId('template-name').fill(`Modelo F198 ${RUN_ID}`);
  await page.getByTestId('template-create-step-submit').click();
  await expect(page.getByTestId('background-file')).toBeVisible({ timeout: 30_000 });
  const editor = page.url().split('?')[0]!;

  const semJs = await browser.newContext({
    javaScriptEnabled: false,
    storageState: await page.context().storageState(),
  });
  try {
    const tela = await semJs.newPage();
    await tela.goto(editor);
    await tela.getByTestId('background-file').setInputFiles({
      name: 'nao-e-imagem.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.from('isto não é uma imagem'),
    });
    await tela.getByTestId('background-submit').click();
    await expect(tela).toHaveURL(/\?arte=INVALID_BACKGROUND$/);
    await expect(tela.getByTestId('background-error')).toContainText('RGB');
  } finally {
    await semJs.close();
  }
});

test('minicurso encerrado não é oferecido a quem se inscreveu', async ({ page }) => {
  const event = await createEvent({
    tenantId: tenant.id,
    slug: `f198-inscricao-${RUN_ID}`,
    title: `Inscrição F198 ${RUN_ID}`,
    startsAtOffsetDays: 1,
  });
  const base = { tenantId: tenant.id, eventId: event.id, type: 'MINI_COURSE' as const, requiresRegistration: true, capacity: 10 };
  const aberto = await createActivity({ ...base, slug: `aberto-${RUN_ID}`, title: `Minicurso aberto ${RUN_ID}`, startsAtOffsetDays: 2 });
  const encerrado = await createActivity({ ...base, slug: `encerrado-${RUN_ID}`, title: `Minicurso encerrado ${RUN_ID}`, startsAtOffsetDays: 2 });
  await e2eDb.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true)`;
    await tx.activity.update({ where: { id: encerrado.id }, data: { status: 'COMPLETED' } });
    await tx.registration.create({
      data: { tenantId: tenant.id, eventId: event.id, userId: participante.id, status: 'CONFIRMED' },
    });
  });

  await entrar(page, participante.email);
  await page.goto(`/t/${tenant.slug}/eventos/${event.slug}/inscricao`);
  const proximos = page.getByTestId('enrolled-next-individual');
  await expect(proximos).toContainText(aberto.title);
  await expect(proximos).not.toContainText(encerrado.title);
  await expect(page.getByTestId('individual-activities-list').getByRole('listitem').filter({ hasText: encerrado.title })).toContainText('Encerrada');
});

test('endereço de certificado malformado não derruba a rota', async ({ request }) => {
  const resposta = await request.get('/api/certificados/%25E0%25A4%25A/arquivo', { maxRedirects: 0 });
  expect(resposta.status()).toBeLessThan(500);
});
