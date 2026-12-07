/**
 * FASE 187 — cidade e estado pela lista do IBGE, no navegador.
 *
 *  1. o organizador escolhe o estado na lista, a cidade sugere as cidades dele, e o que
 *     se grava é o nome oficial e o código; cidade de outro estado é recusada com o motivo;
 *  2. a vitrine filtra por estado e cidade digitada sem acento — e entrega as sugestões
 *     da cidade sem JavaScript.
 */
import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

import { RUN_ID, cleanupRun, createTenant, e2eDb, grantRole, linkUser, openDetails, signOut } from './helpers';

const PASSWORD = 'senha-forte-e2e-2026';

async function createAccount(page: Page, label: string) {
  const email = `f187.${label}.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;
  const res = await page.request.post('/api/auth/sign-up/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { name: `${label} F187 ${RUN_ID}`, email, password: PASSWORD },
  });
  expect(res.ok()).toBe(true);
  const user = await e2eDb.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  return { id: user.id, email };
}

async function signIn(page: Page, email: string) {
  await signOut(page);
  const res = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email, password: PASSWORD },
  });
  expect(res.ok()).toBe(true);
}

test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

test.describe('FASE 187 — cidade e estado pela lista do IBGE', () => {
  test('1. o evento grava o nome oficial e o código; cidade de outro estado é recusada', async ({ page }) => {
    test.setTimeout(120_000);
    const tenant = await createTenant({ label: 'f187-org', name: `Instituição F187 ${RUN_ID}`, isPublic: true });
    const dona = await createAccount(page, 'dona');
    await linkUser({ tenantId: tenant.id, userId: dona.id, kind: 'MEMBER' });
    await grantRole({ tenantId: tenant.id, userId: dona.id, role: 'OWNER' });
    await signIn(page, dona.email);

    await page.goto(`/t/${tenant.slug}/administracao/eventos/novo`);
    const form = page.getByTestId('create-event');
    const eventSlug = `congresso-goiania-${RUN_ID}`;
    await form.getByLabel('Título').fill(`Congresso F187 ${RUN_ID}`);
    await openDetails(page, 'event-create-advanced');
    await form.getByLabel('Identificador (URL)').fill(eventSlug);

    // O estado é uma lista; escolher Goiás traz as cidades de Goiás para a sugestão.
    const estado = form.getByRole('combobox', { name: 'Estado' });
    await expect(estado.locator('option')).toHaveCount(28);
    await estado.selectOption('GO');
    await expect(form.getByTestId('city-options').locator('option[value="Goiânia"]')).toHaveCount(1, {
      timeout: 15_000,
    });
    await expect(form.getByTestId('city-options').locator('option[value="Salvador"]')).toHaveCount(0);

    // Digitado sem acento: o servidor grava o nome oficial.
    await form.getByRole('combobox', { name: 'Cidade' }).fill('goiania');
    await form.getByTestId('admin-submit').click();
    await expect(page).toHaveURL(new RegExp(`/t/${tenant.slug}/administracao/eventos/[0-9a-f-]{36}\\?`), {
      timeout: 20_000,
    });

    const created = await e2eDb.event.findFirstOrThrow({
      where: { tenantId: tenant.id, slug: eventSlug },
      select: { id: true, city: true, state: true, cityIbgeCode: true },
    });
    expect({ city: created.city, state: created.state, cityIbgeCode: created.cityIbgeCode }).toEqual({
      city: 'Goiânia',
      state: 'GO',
      cityIbgeCode: 5208707,
    });

    // A edição chega com o estado escolhido e as cidades dele já na página.
    await page.goto(`/t/${tenant.slug}/administracao/eventos/${created.id}/dados`);
    const edit = page.getByTestId('edit-event');
    await expect(edit.getByRole('combobox', { name: 'Estado' })).toHaveValue('GO');
    const cidade = edit.getByRole('combobox', { name: 'Cidade' });
    await expect(cidade).toHaveValue('Goiânia');
    await expect(edit.getByTestId('city-options').locator('option[value="Jataí"]')).toHaveCount(1);

    // Cidade de outro estado: recusada com o motivo, e a gravada continua.
    await cidade.fill('Salvador');
    await edit.getByTestId('admin-submit').click();
    await expect(page.getByTestId('edit-event-feedback')).toContainText(
      'Cidade "Salvador" não encontrada em Goiás (GO). Escolha uma cidade da lista.',
      { timeout: 20_000 },
    );
    const after = await e2eDb.event.findUniqueOrThrow({ where: { id: created.id }, select: { city: true } });
    expect(after.city).toBe('Goiânia');
  });

  test('2. a vitrine filtra por estado e cidade sem acento, e sugere as cidades sem JavaScript', async ({
    browser,
  }) => {
    const tenant = await createTenant({ label: 'f187-vitrine', name: `Vitrine F187 ${RUN_ID}`, isPublic: true });
    const title = `Encontro em Jataí ${RUN_ID}`;
    await e2eDb.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true)`;
      await tx.event.create({
        data: {
          id: randomUUID(),
          tenantId: tenant.id,
          slug: `encontro-jatai-${RUN_ID}`,
          title,
          status: 'PUBLISHED',
          modality: 'IN_PERSON',
          timezone: 'America/Sao_Paulo',
          startsAt: new Date(Date.now() + 15 * 86_400_000),
          endsAt: new Date(Date.now() + 16 * 86_400_000),
          city: 'Jataí',
          state: 'GO',
          cityIbgeCode: 5211909,
        },
      });
    });

    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(`/eventos?uf=go&cidade=jatai&periodo=all&q=${encodeURIComponent(RUN_ID)}`);

    await expect(page.getByTestId('events-filter-uf')).toHaveValue('GO');
    await expect(page.locator('#events-filter-cities option[value="Jataí"]')).toHaveCount(1);
    await expect(page.getByTestId('events-grid')).toContainText(title);

    await page.goto(`/eventos?uf=BA&cidade=jatai&periodo=all&q=${encodeURIComponent(RUN_ID)}`);
    await expect(page.getByText(title)).toHaveCount(0);
    await context.close();
  });
});
