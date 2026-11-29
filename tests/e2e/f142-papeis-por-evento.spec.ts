/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  E2E — FASE 142: Papéis por evento (scope EVENT) e clareza em Equipe
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { expect, test } from '@playwright/test';

import {
  RUN_ID,
  cleanupRun,
  createEvent,
  createTenant,
  e2eDb,
  grantRole,
  linkUser,
  signOut,
  uniqueEmail,
} from './helpers';

const PASSWORD = 'senha-forte-e2e-2026';

let tenantSlug: string;
let tenantId: string;
let eventId: string;
let eventTitle: string;
let ownerEmail: string;
let memberId: string;
let memberName: string;

test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

async function signUp(
  api: import('@playwright/test').APIRequestContext,
  name: string,
): Promise<{ id: string; email: string }> {
  const email = uniqueEmail('f142');
  const res = await api.post('/api/auth/sign-up/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { name, email, password: PASSWORD },
  });
  if (!res.ok()) {
    throw new Error(`Falha ao cadastrar ${name}: HTTP ${res.status()} ${await res.text()}`);
  }
  const user = await e2eDb.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  return { id: user.id, email };
}

test.beforeAll(async ({ playwright, baseURL }) => {
  const api = await playwright.request.newContext({ baseURL });

  try {
    const tenant = await createTenant({ label: 'f142-roles', name: `Instituição F142 ${RUN_ID}` });
    tenantId = tenant.id;
    tenantSlug = tenant.slug;

    eventTitle = `Simpósio F142 ${RUN_ID}`;
    const event = await createEvent({
      tenantId,
      slug: `simposio-f142-${RUN_ID}`,
      title: eventTitle,
    });
    eventId = event.id;

    const owner = await signUp(api, 'Proprietária F142');
    ownerEmail = owner.email;
    await linkUser({ userId: owner.id, tenantId, kind: 'MEMBER' });
    await grantRole({ userId: owner.id, tenantId, role: 'OWNER', scope: 'TENANT' });

    memberName = 'Monitora Pontual F142';
    const member = await signUp(api, memberName);
    memberId = member.id;
    await linkUser({ userId: member.id, tenantId, kind: 'MEMBER' });
    await grantRole({ userId: member.id, tenantId, role: 'REVIEWER', scope: 'TENANT' });
  } finally {
    await api.dispose();
  }
});

test('FASE 142 — concede e revoga papel STAFF exclusivo de um evento e exibe escopo na tela de Equipe', async ({
  page,
}) => {
  await signOut(page);
  const login = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email: ownerEmail, password: PASSWORD },
  });
  expect(login.ok()).toBe(true);

  // 1. Abre /eventos/[eventId]/equipes e concede STAFF exclusivo deste evento
  await page.goto(`/t/${tenantSlug}/administracao/eventos/${eventId}/equipes`);
  await expect(page.getByTestId('event-roles-section')).toBeVisible();

  await page.getByTestId('event-roles-grant-panel').locator('summary').first().click();
  await page.getByTestId(`event-role-open-${memberId}`).click();
  await page.getByTestId(`event-role-${memberId}-STAFF`).check();
  await page.getByTestId(`event-member-roles-form-${memberId}`).getByTestId('event-roles-save').click();

  await expect(page.getByTestId(`event-role-member-${memberId}`)).toContainText('Equipe de operação');

  // 2. Em /administracao/equipe o papel aparece identificado com o nome do evento
  await page.goto(`/t/${tenantSlug}/administracao/equipe`);
  const memberRow = page.locator(`[data-user-id="${memberId}"]`);
  await expect(memberRow).toContainText(`Equipe de operação · ${eventTitle}`);
  await expect(memberRow).toContainText('Revisor(a)');

  // 3. Volta e revoga o papel de evento sem afetar o papel de instituição
  await page.goto(`/t/${tenantSlug}/administracao/eventos/${eventId}/equipes`);
  await page.getByTestId(`event-role-edit-${memberId}`).click();
  await page.getByTestId(`event-role-${memberId}-STAFF`).uncheck();
  await page.getByTestId(`event-member-roles-form-${memberId}`).getByTestId('event-roles-save').click();

  await expect(page.getByTestId(`event-role-member-${memberId}`)).toHaveCount(0);
});
