/** FASE 172 — painel por momento, cartões que não vazam e modos do menu. */
import { randomUUID } from 'node:crypto';

import { expect, test, type Locator, type Page } from '@playwright/test';

import { cleanupRun, createEvent, createTenant, e2eDb, grantRole, linkUser, RUN_ID, signOut } from './helpers';

const PASSWORD = 'senha-forte-e2e-2026';
const ORIGIN = 'http://localhost:3000';
const DAY = 86_400_000;

let slug: string;
let owner: string;
let guest: string;
const events: Record<'before' | 'during' | 'after', string> = { before: '', during: '', after: '' };

async function signIn(page: Page, email: string) {
  await signOut(page);
  const response = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: ORIGIN },
    data: { email, password: PASSWORD },
  });
  expect(response.ok()).toBe(true);
}

const top = async (locator: Locator) => (await locator.boundingBox())!.y;
const eventUrl = (id: string) => `/t/${slug}/administracao/eventos/${id}`;
const sidebar = (page: Page) => page.locator('aside[data-nav]');

test.beforeAll(async ({ playwright, baseURL }) => {
  const api = await playwright.request.newContext({ baseURL });
  const tenant = await createTenant({ label: 'f172', name: `Instituicao F172 ${RUN_ID}` });
  slug = tenant.slug;

  const person = async (label: string) => {
    const email = `f172.${label}.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;
    const up = await api.post('/api/auth/sign-up/email', {
      headers: { origin: ORIGIN },
      data: { name: `Pessoa ${label}`, email, password: PASSWORD },
    });
    expect(up.ok()).toBe(true);
    const user = await e2eDb.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    return { email, id: user.id };
  };

  const o = await person('dona');
  owner = o.email;
  await linkUser({ userId: o.id, tenantId: tenant.id, kind: 'MEMBER' });
  await grantRole({ userId: o.id, tenantId: tenant.id, role: 'OWNER', scope: 'TENANT' });
  await grantRole({ userId: o.id, tenantId: tenant.id, role: 'PARTICIPANT', scope: 'TENANT' });

  const g = await person('publico');
  guest = g.email;
  await linkUser({ userId: g.id, tenantId: tenant.id, kind: 'PARTICIPANT' });
  await grantRole({ userId: g.id, tenantId: tenant.id, role: 'PARTICIPANT', scope: 'TENANT' });

  for (const [key, from, to] of [
    ['before', 20, 22],
    ['during', -1, 1],
    ['after', -10, -8],
  ] as const) {
    const event = await createEvent({
      tenantId: tenant.id,
      slug: `f172-${key}-${RUN_ID}`,
      title: `Evento ${key} ${RUN_ID}`,
      status: 'REGISTRATION_OPEN',
      capacity: 12_345,
      startsAt: new Date(Date.now() + from * DAY),
      endsAt: new Date(Date.now() + to * DAY),
    });
    events[key] = event.id;
  }

  // Valores grandes: é com eles que o cartão vazava.
  await e2eDb.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true)`;
    await tx.event.update({ where: { id: events.before }, data: { confirmedCount: 12_345 } });
    const sourceId = randomUUID();
    await tx.eventFundingSource.create({
      data: { id: sourceId, tenantId: tenant.id, eventId: events.before, name: 'Edital', kind: 'PUBLIC_GRANT', approvedCents: 987_654_321 },
    });
    await tx.eventFinancialEntry.create({
      data: {
        id: randomUUID(), tenantId: tenant.id, eventId: events.before, sourceId, type: 'INCOME', status: 'SETTLED',
        category: 'GRANT_DISBURSEMENT', title: 'Repasse', amountCents: 987_654_321, occurredOn: '2026-11-10', settledOn: '2026-11-11',
      },
    });
  });
  await api.dispose();
});

test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

test('o painel muda com o momento, com a pendência antes dos números', async ({ page }) => {
  await signIn(page, owner);

  for (const [key, first, heading] of [
    ['before', 'CONFIGURAR', 'O que falta para este evento ficar pronto'],
    ['during', 'OPERAR', 'O que precisa de atenção agora'],
    ['after', 'RESULTADO', 'O que falta para encerrar'],
  ] as const) {
    await page.goto(eventUrl(events[key]));
    const readiness = page.getByTestId('event-readiness');
    await expect(readiness).toContainText(heading);

    const groups = page.locator('[data-testid^="event-areas-"]');
    await expect(groups).toHaveCount(4);
    await expect(groups.first()).toHaveAttribute('data-testid', `event-areas-${first}`);

    expect(await top(readiness)).toBeLessThan(await top(page.getByTestId('event-overview-kpis')));
    await expect(page.getByTestId('event-area-participantes')).toBeVisible();
  }

  await expect(page.getByTestId('event-moment-shortcuts')).toContainText('Certificados');
});

for (const width of [375, 800, 1024, 1280]) {
  test(`nada vaza dos cartões em ${width} px`, async ({ page }) => {
    await signIn(page, owner);
    await page.setViewportSize({ width, height: 900 });
    await page.goto(eventUrl(events.before));
    await expect(page.getByTestId('event-kpi-finance')).toContainText('9.876.543,21');
    await expect(page.getByTestId('event-readiness').locator('xpath=..')).toContainText('12345 inscrições');

    const leaks = await page.evaluate(() => {
      const bad: string[] = [];
      const cards = document.querySelectorAll('[data-testid^="event-kpi-"], [data-testid^="event-chart-"]');
      for (const card of cards) {
        const box = card.getBoundingClientRect();
        for (const child of card.querySelectorAll('p, span, a, h2')) {
          const inner = child.getBoundingClientRect();
          if (inner.width > 0 && inner.right > box.right + 1) bad.push(`${card.getAttribute('data-testid')}: ${child.textContent}`);
        }
      }
      if (document.documentElement.scrollWidth > window.innerWidth) bad.push('a página rola para o lado');
      return bad;
    });
    expect(leaks).toEqual([]);
  });
}

test('dono: a tela decide o modo, e o alternador leva ao outro lado', async ({ page }) => {
  await signIn(page, owner);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`/t/${slug}/dashboard`);

  const bar = sidebar(page);
  await expect(bar.getByRole('link', { name: 'Administração' })).toBeVisible();
  await expect(bar.getByRole('link', { name: 'Meu crachá' })).toHaveCount(0);

  await bar.getByTestId('nav-view-participante').click();
  await page.waitForURL('**/minhas-inscricoes');
  await expect(bar.getByRole('link', { name: 'Meu crachá' })).toBeVisible();
  await expect(bar.getByRole('link', { name: 'Administração' })).toHaveCount(0);
  await expect(bar.getByTestId('nav-view-participante')).toHaveAttribute('aria-pressed', 'true');

  // Um link de gestão traz o menu de gestão, sem ninguém trocar de modo.
  await page.goto(`/t/${slug}/administracao`);
  await expect(bar.getByRole('link', { name: 'Equipe' })).toBeVisible();

  // A busca enxerga os dois lados.
  await page.keyboard.press('Control+k');
  // Espera a busca receber o foco: digitar antes disso perdia as letras.
  await expect(page.getByRole('dialog').locator('input').first()).toBeFocused();
  await page.keyboard.type('crachá');
  await expect(page.getByRole('dialog').getByText('Meu crachá').first()).toBeVisible();
});

test('a escolha fica guardada só com preferências aceitas', async ({ page, context }) => {
  await signIn(page, owner);
  await page.setViewportSize({ width: 1280, height: 900 });
  const chose = async () => (await context.cookies()).find((cookie) => cookie.name === 'ef_modo');

  await page.goto(`/t/${slug}/dashboard`);
  await sidebar(page).getByTestId('nav-view-participante').click();
  await page.waitForURL('**/minhas-inscricoes');
  expect(await chose()).toBeUndefined();

  await context.addCookies([{ name: 'ef_consentimento', value: '2026.12-v4|ALL|e2e-f172', url: ORIGIN }]);
  await page.goto(`/t/${slug}/dashboard`);
  await sidebar(page).getByTestId('nav-view-participante').click();
  await page.waitForURL('**/minhas-inscricoes');
  expect(decodeURIComponent((await chose())?.value ?? '')).toContain(`${slug}:participante`);
  await page.goto(`/t/${slug}/dashboard`);
  await expect(sidebar(page).getByRole('link', { name: 'Meu crachá' })).toBeVisible();
});

test('quem só participa não vê alternador', async ({ page }) => {
  await signIn(page, guest);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`/t/${slug}/dashboard`);
  await expect(sidebar(page).getByRole('link', { name: 'Meu crachá' })).toBeVisible();
  await expect(page.getByTestId('nav-view-switch')).toHaveCount(0);
});

test('celular: a barra de baixo acompanha o modo', async ({ page }) => {
  await signIn(page, owner);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/t/${slug}/administracao`);
  await expect(page.getByTestId('mobile-nav-manage-events')).toBeVisible();
  await expect(page.getByTestId('mobile-nav-badge')).toHaveCount(0);
  await page.goto(`/t/${slug}/meu-cracha`);
  await expect(page.getByTestId('mobile-nav-badge')).toBeVisible();
});

test.describe('sem JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('o menu sai certo do servidor e o alternador funciona', async ({ page }) => {
    await signIn(page, owner);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`/t/${slug}/administracao`);
    await expect(sidebar(page).getByRole('link', { name: 'Equipe' })).toBeVisible();
    await sidebar(page).getByTestId('nav-view-participante').click();
    await page.waitForURL('**/minhas-inscricoes');
    await expect(sidebar(page).getByRole('link', { name: 'Meu crachá' })).toBeVisible();
  });
});
