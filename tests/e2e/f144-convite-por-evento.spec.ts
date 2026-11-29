/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  E2E — FASE 144: Convite direto por evento (scope = 'EVENT' · ADR-543)
 *
 *  Prova de ponta a ponta:
 *    1. Proprietária envia convite STAFF restrito ao Evento A em `/eventos/[id]/equipes`;
 *    2. O convite aparece na lista do evento e em `/administracao/equipe` com badge do evento;
 *    3. Pessoa externa (sem vínculo prévio) entra na conta, vê o nome do evento em `/convite`
 *       e aceita o convite;
 *    4. O aceite cria `RoleAssignment` com `scope = 'EVENT'` e `eventId = Evento A` (ZERO
 *       papéis `scope = 'TENANT'`), libera `/credenciamento` para o Evento A e mantém o
 *       Evento B isolado.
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
let eventAId: string;
let eventATitle: string;
let eventBTitle: string;
let ownerEmail: string;
let volunteerId: string;
let volunteerEmail: string;

test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

async function signUp(
  api: import('@playwright/test').APIRequestContext,
  name: string,
): Promise<{ id: string; email: string }> {
  const email = uniqueEmail('f144');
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
    const tenant = await createTenant({ label: 'f144-inv', name: `Instituição F144 ${RUN_ID}` });
    tenantId = tenant.id;
    tenantSlug = tenant.slug;

    eventATitle = `Congresso Alvo F144 ${RUN_ID}`;
    const eventA = await createEvent({
      tenantId,
      slug: `congresso-a-f144-${RUN_ID}`,
      title: eventATitle,
    });
    eventAId = eventA.id;

    eventBTitle = `Simpósio Outro F144 ${RUN_ID}`;
    await createEvent({
      tenantId,
      slug: `simposio-b-f144-${RUN_ID}`,
      title: eventBTitle,
    });

    const owner = await signUp(api, 'Proprietária F144');
    ownerEmail = owner.email;
    await linkUser({ userId: owner.id, tenantId, kind: 'MEMBER' });
    await grantRole({ userId: owner.id, tenantId, role: 'OWNER', scope: 'TENANT' });

    // Voluntária externa: tem conta na plataforma, mas ZERO vínculo com esta instituição.
    const volunteer = await signUp(api, 'Voluntária Externa F144');
    volunteerId = volunteer.id;
    volunteerEmail = volunteer.email;
  } finally {
    await api.dispose();
  }
});

test('FASE 144 — convite direto por evento concede papel restrito (scope EVENT) sem vazar para outros eventos', async ({
  page,
}) => {
  await signOut(page);
  const ownerLogin = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email: ownerEmail, password: PASSWORD },
  });
  expect(ownerLogin.ok()).toBe(true);

  // 1. Envia convite restrito ao Evento A em `/administracao/eventos/[eventAId]/equipes`
  await page.goto(`/t/${tenantSlug}/administracao/eventos/${eventAId}/equipes`);
  const inviteForm = page.getByTestId('event-invite-member-form');
  await expect(inviteForm).toBeVisible();

  await inviteForm.locator('input[name="email"]').fill(volunteerEmail);
  await inviteForm.locator('select[name="role"]').selectOption('STAFF');
  await inviteForm.locator('textarea[name="message"]').fill('Bem-vinda ao credenciamento do congresso!');
  await inviteForm.getByTestId('invite-member-submit').click();

  await expect(inviteForm.getByTestId('invite-member-success')).toBeVisible({ timeout: 10_000 });
  const inviteUrl = await inviteForm.getByTestId('invite-member-link').inputValue();
  expect(inviteUrl).toContain(`/t/${tenantSlug}/convite?codigo=`);

  // 2. Convite aparece na lista do evento e na lista geral de Equipe com o escopo do evento
  await expect(page.getByTestId('event-invitation-list')).toContainText(volunteerEmail);

  await page.goto(`/t/${tenantSlug}/administracao/equipe`);
  const invitationRow = page.getByTestId('invitation-list').locator('tr', { hasText: volunteerEmail });
  await expect(invitationRow).toContainText(`Evento · ${eventATitle}`);

  // 3. Voluntária externa entra na própria conta, abre o link e aceita o convite
  await signOut(page);
  const volunteerLogin = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email: volunteerEmail, password: PASSWORD },
  });
  expect(volunteerLogin.ok()).toBe(true);

  const relativeInvitePath = new URL(inviteUrl).pathname + new URL(inviteUrl).search;
  await page.goto(relativeInvitePath);
  await expect(page.getByTestId('invitation-event')).toContainText(eventATitle);
  await expect(page.getByTestId('invitation-role')).toContainText('Equipe de operação');

  await page.getByTestId('accept-invitation-submit').click();
  await expect(page).toHaveURL(new RegExp(`/t/${tenantSlug}/dashboard`), { timeout: 10_000 });

  // 4. Banco confirma papel exclusivamente em scope = EVENT para Evento A (zero papéis TENANT)
  const roles = await e2eDb.roleAssignment.findMany({
    where: { tenantId, userId: volunteerId, revokedAt: null },
    select: { role: true, scope: true, eventId: true },
  });
  expect(roles).toEqual([{ role: 'STAFF', scope: 'EVENT', eventId: eventAId }]);

  // 5. No credenciamento, a voluntária enxerga o Evento A e NÃO enxerga o Evento B
  await page.goto(`/t/${tenantSlug}/credenciamento`);
  const eventSelect = page.getByTestId('checkin-event');
  await expect(eventSelect).toContainText(eventATitle);
  await expect(eventSelect).not.toContainText(eventBTitle);
});
