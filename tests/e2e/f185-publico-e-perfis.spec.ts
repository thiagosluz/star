import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

import { RUN_ID, cleanupRun, createEvent, createTenant, e2eDb, grantRole, linkUser, signOut } from './helpers';

const PASSWORD = 'senha-forte-e2e-2026';

/**
 * FASE 185 — P1 do público, do palestrante, do patrocinador e do revisor, no navegador:
 *  1. a vitrine: o título da aba não repete a marca e o cartão sem capa mostra a data
 *     (ADR-661);
 *  2. o comitê atribui com PRAZO, e a fila da revisora diz quanto falta (ADR-663);
 *  3. o comitê decide e lê a decisão em português, com o cabeçalho atualizado sem
 *     recarregar (ADR-664);
 *  4. o painel da dona não oferece "Meus pareceres" a quem nunca foi revisora (ADR-665);
 *  5. o patrocinador sem QR vê o evento que patrocina, e a área sobe no menu (ADR-662).
 */
test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

async function createAccount(page: Page, label: string): Promise<{ id: string; email: string }> {
  const email = `f185.${label}.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;
  const cadastro = await page.request.post('/api/auth/sign-up/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { name: `${label} F185 ${RUN_ID}`, email, password: PASSWORD },
  });
  expect(cadastro.ok()).toBe(true);
  const user = await e2eDb.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  return { id: user.id, email };
}

async function signIn(page: Page, email: string) {
  await signOut(page);
  const login = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email, password: PASSWORD },
  });
  expect(login.ok()).toBe(true);
}

async function asTenant<T>(tenantId: string, work: (tx: Parameters<Parameters<typeof e2eDb.$transaction>[0]>[0]) => Promise<T>) {
  return e2eDb.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
    return work(tx);
  });
}

test('FASE 185: vitrine, revisora, comitê e patrocinador', async ({ page }) => {
  test.setTimeout(180_000);

  const tenant = await createTenant({ label: 'f185', name: `Instituição F185 ${RUN_ID}`, isPublic: true });
  const event = await createEvent({
    tenantId: tenant.id,
    slug: `congresso-f185-${RUN_ID}`,
    title: `Congresso F185 ${RUN_ID}`,
    status: 'REGISTRATION_OPEN',
    startsAtOffsetDays: 20,
  });

  // ── 1. A vitrine ─────────────────────────────────────────────────────────────
  await signOut(page);
  await page.goto(`/eventos?q=${encodeURIComponent(event.title)}`);
  await expect(page).toHaveTitle('Explorar Eventos e Instituições · Koveno');
  const cartao = page.getByTestId(`event-card-${event.id}`);
  await expect(cartao).toBeVisible();
  await expect(cartao.getByTestId('event-cover-date')).toBeVisible();
  await expect(cartao).not.toContainText('Geral');

  // ── Contas ──────────────────────────────────────────────────────────────────
  const dona = await createAccount(page, 'dona');
  await linkUser({ tenantId: tenant.id, userId: dona.id, kind: 'MEMBER' });
  await grantRole({ tenantId: tenant.id, userId: dona.id, role: 'OWNER' });

  const revisora = await createAccount(page, 'revisora');
  await linkUser({ tenantId: tenant.id, userId: revisora.id, kind: 'MEMBER' });
  await grantRole({ tenantId: tenant.id, userId: revisora.id, role: 'REVIEWER' });

  const autora = await createAccount(page, 'autora');
  await linkUser({ tenantId: tenant.id, userId: autora.id, kind: 'PARTICIPANT' });
  await grantRole({ tenantId: tenant.id, userId: autora.id, role: 'PARTICIPANT' });

  const submissionId = randomUUID();
  const protocol = `F185${RUN_ID}`.slice(0, 16).toUpperCase();
  await asTenant(tenant.id, (tx) =>
    tx.submission.create({
      data: {
        id: submissionId,
        tenantId: tenant.id,
        eventId: event.id,
        protocol,
        title: `Trabalho F185 ${RUN_ID}`,
        abstract: 'Resumo suficiente para o percurso do prazo e da decisão do comitê.',
        keywords: ['prazo'],
        status: 'SUBMITTED',
        submittedById: autora.id,
        submittedAt: new Date(),
      },
    }),
  );

  // ── 4. O painel da dona não oferece "Meus pareceres" ────────────────────────
  await signIn(page, dona.email);
  await page.goto(`/t/${tenant.slug}/dashboard`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Painel');
  await expect(page.getByTestId('dashboard-block-gestao')).toBeVisible();
  await expect(page.getByTestId('dashboard-block-pareceres')).toHaveCount(0);

  // ── 2. O comitê atribui com prazo ───────────────────────────────────────────
  const prazo = new Date(Date.now() + 5 * 86_400_000);
  const diaDoPrazo = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bahia' }).format(prazo);
  await page.goto(`/t/${tenant.slug}/comite/${submissionId}`);
  await page.getByTestId(`assign-due-${revisora.id}`).fill(diaDoPrazo);
  await page.getByTestId(`assign-due-${revisora.id}`).locator('xpath=ancestor::form').getByRole('button', { name: /atribuir/i }).click();
  // A página revalida e a revisora sai da lista de elegíveis: a prova é a lista de atribuídos.
  await expect(page.getByRole('listitem').filter({ hasText: `revisora F185 ${RUN_ID}` }).first()).toContainText(
    'Convidado',
    { timeout: 15_000 },
  );

  const atribuicao = await asTenant(tenant.id, (tx) =>
    tx.reviewAssignment.findFirstOrThrow({ where: { submissionId, reviewerId: revisora.id }, select: { id: true, dueAt: true } }),
  );
  // O fim do dia digitado, em Salvador: 23:59 −03:00.
  expect(atribuicao.dueAt?.toISOString()).toBe(
    new Date(`${diaDoPrazo}T23:59:00.000-03:00`).toISOString(),
  );

  await signIn(page, revisora.email);
  await page.goto(`/t/${tenant.slug}/revisoes`);
  const contagem = page.getByTestId(`review-due-${atribuicao.id}`);
  await expect(contagem).toHaveText(/^faltam [45] dias$/);
  await expect(contagem).toHaveAttribute('data-tone', 'later');
  await expect(page.getByTestId('pending-reviews')).toContainText(
    `Prazo: ${diaDoPrazo.split('-').reverse().join('/')}`,
  );

  // ── 3. O comitê decide e lê em português, sem recarregar ────────────────────
  await signIn(page, dona.email);
  await page.goto(`/t/${tenant.slug}/comite/${submissionId}`);
  const formulario = page.getByTestId('decision-form');
  await expect(formulario).toBeVisible();
  // O React precisa ter assumido o formulário controlado antes do clique (armadilha 106).
  await expect(formulario.getByRole('combobox')).toBeEnabled();
  await formulario.getByRole('combobox').selectOption('REJECTED');
  await formulario.getByRole('textbox').fill('Fora do escopo do congresso.');
  await formulario.getByRole('checkbox').check();
  await formulario.getByRole('button', { name: 'Registrar decisão' }).click();

  const registrada = page.getByTestId('decision-recorded');
  await expect(registrada).toContainText('Decisão registrada: trabalho rejeitado.', { timeout: 15_000 });
  await expect(registrada).not.toContainText('REJECTED');
  await expect(page.getByText('Rejeitada', { exact: true }).first()).toBeVisible();
  await expect(page.getByTestId('decision-form')).toHaveCount(0);

  // ── 5. O patrocinador sem QR vê o evento que patrocina ──────────────────────
  const patrocinadora = await createAccount(page, 'patrocinadora');
  await linkUser({ tenantId: tenant.id, userId: patrocinadora.id, kind: 'PARTICIPANT' });
  await grantRole({ tenantId: tenant.id, userId: patrocinadora.id, role: 'PARTICIPANT' });
  const sponsorId = randomUUID();
  await asTenant(tenant.id, async (tx) => {
    await tx.sponsor.create({
      data: { id: sponsorId, tenantId: tenant.id, eventId: event.id, name: `Parceira F185 ${RUN_ID}`, slug: `parceira-f185-${RUN_ID}`, isActive: true },
    });
    await tx.sponsorUser.create({
      data: { id: randomUUID(), tenantId: tenant.id, sponsorId, userId: patrocinadora.id, status: 'ACTIVE', acceptedAt: new Date() },
    });
  });

  await signIn(page, patrocinadora.email);
  await page.goto(`/t/${tenant.slug}/patrocinador`);
  await expect(page.getByTestId('sponsor-events')).toHaveText(event.title);
  await expect(page.getByText('Nenhum evento com QR cadastrado ainda')).toHaveCount(0);

  // A área sobe para o topo de "Minha participação": vem antes de "Minhas inscrições".
  const itens = (await page.getByRole('navigation').first().getByRole('link').allTextContents()).map((texto) =>
    texto.trim(),
  );
  const area = itens.findIndex((texto) => texto.startsWith('Área do patrocinador'));
  const inscricoes = itens.findIndex((texto) => texto.startsWith('Minhas inscrições'));
  expect(area).toBeGreaterThanOrEqual(0);
  expect(area).toBeLessThan(inscricoes);

  await page.goto(`/t/${tenant.slug}/dashboard`);
  const atalho = page.getByTestId('dashboard-block-patrocinador');
  await expect(atalho).toContainText(`Parceira F185 ${RUN_ID} — ${event.title}`);
  // Nem o fato nem a descrição prometem o QR que não existe.
  await expect(atalho).not.toContainText('QR');
});
