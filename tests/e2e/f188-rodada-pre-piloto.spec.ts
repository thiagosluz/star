/**
 * FASE 188 — a rodada antes do piloto, no navegador.
 *
 *  1. S19: quem abre uma tela da instituição sem sessão volta para ELA depois do login;
 *  2. S16: com sessão aberta, a vitrine `/eventos` mostra o caminho da própria área, não "Entrar";
 *  3. S21: com vínculo nas duas instituições, o link direto para a outra abre a tela dela.
 */
import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

import { RUN_ID, cleanupRun, createTenant, e2eDb, grantRole, linkUser, signOut } from './helpers';

const PASSWORD = 'senha-forte-e2e-2026';

async function createAccount(page: Page, label: string) {
  const email = `f188.${label}.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;
  const res = await page.request.post('/api/auth/sign-up/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { name: `${label} F188 ${RUN_ID}`, email, password: PASSWORD },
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

test.describe('FASE 188 — navegação antes do piloto', () => {
  test('1. S19: sem sessão, o login guarda a tela pedida', async ({ page }) => {
    const tenant = await createTenant({ label: 'f188-s19', name: `Instituição S19 ${RUN_ID}` });
    await signOut(page);
    await page.goto(`/t/${tenant.slug}/explorar?q=rust`);
    await expect(page).toHaveURL(/\/login\?/);
    const destino = new URL(page.url()).searchParams.get('redirectTo');
    expect(destino).toBe(`/t/${tenant.slug}/explorar?q=rust`);
  });

  test('2. S16: com sessão, /eventos não oferece "Entrar"', async ({ page }) => {
    const tenant = await createTenant({ label: 'f188-s16', name: `Instituição S16 ${RUN_ID}` });
    const pessoa = await createAccount(page, 's16');
    await linkUser({ tenantId: tenant.id, userId: pessoa.id, kind: 'PARTICIPANT' });
    await grantRole({ tenantId: tenant.id, userId: pessoa.id, role: 'PARTICIPANT' });
    await signIn(page, pessoa.email);

    await page.goto('/eventos');
    await expect(page.getByTestId('vitrine-account-link')).toBeVisible();
    await expect(page.getByRole('banner').getByRole('link', { name: 'Entrar', exact: true })).toHaveCount(0);
  });

  test('3. S21: o link direto para a outra instituição abre a tela dela, sem passar pelo seletor', async ({ page }) => {
    const a = await createTenant({ label: 'f188-s21a', name: `Instituição A ${RUN_ID}` });
    const b = await createTenant({ label: 'f188-s21b', name: `Instituição B ${RUN_ID}` });
    const pessoa = await createAccount(page, 's21');
    for (const tenant of [a, b]) {
      await linkUser({ tenantId: tenant.id, userId: pessoa.id, kind: 'PARTICIPANT' });
      await grantRole({ tenantId: tenant.id, userId: pessoa.id, role: 'PARTICIPANT' });
    }
    await signIn(page, pessoa.email);

    await page.goto(`/t/${a.slug}/dashboard`);
    await expect(page).toHaveURL(new RegExp(`/t/${a.slug}/dashboard`));

    await page.goto(`/t/${b.slug}/minhas-inscricoes`);
    await expect(page).toHaveURL(new RegExp(`/t/${b.slug}/minhas-inscricoes`));
    await expect(page.getByText(`Instituição B ${RUN_ID}`).first()).toBeVisible();
  });
});
