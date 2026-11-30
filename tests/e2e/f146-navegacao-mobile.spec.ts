/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  E2E — FASE 146: Navegação Inferior Mobile + Cartões Mobile em Inscritos (ADR-545)
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { expect, test } from '@playwright/test';

import {
  RUN_ID,
  cleanupRun,
  createActivity,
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
let activityId: string;
let ownerEmail: string;
let participantEmail: string;

test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

async function signUp(
  api: import('@playwright/test').APIRequestContext,
  name: string,
): Promise<{ id: string; email: string }> {
  const email = uniqueEmail('f146');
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
    const tenant = await createTenant({ label: 'f146-mob', name: `Instituição F146 ${RUN_ID}` });
    tenantId = tenant.id;
    tenantSlug = tenant.slug;

    const event = await createEvent({
      tenantId,
      slug: `evento-f146-${RUN_ID}`,
      title: `Evento Mobile F146 ${RUN_ID}`,
    });
    eventId = event.id;

    const activity = await createActivity({
      tenantId,
      eventId,
      slug: `oficina-f146-${RUN_ID}`,
      title: 'Oficina Mobile F146',
      capacity: 20,
    });
    activityId = activity.id;

    const owner = await signUp(api, 'Organizadora F146');
    ownerEmail = owner.email;
    await linkUser({ userId: owner.id, tenantId, kind: 'MEMBER' });
    await grantRole({ userId: owner.id, tenantId, role: 'OWNER', scope: 'TENANT' });

    const participant = await signUp(api, 'Participante Mobile F146');
    participantEmail = participant.email;
    await linkUser({ userId: participant.id, tenantId, kind: 'PARTICIPANT' });
    await grantRole({ userId: participant.id, tenantId, role: 'PARTICIPANT', scope: 'TENANT' });

    await e2eDb.registration.create({
      data: {
        tenantId,
        eventId,
        activityId,
        userId: participant.id,
        status: 'CONFIRMED',
      },
    });
  } finally {
    await api.dispose();
  }
});

test('FASE 146 — barra inferior mobile leva à Agenda e ao Crachá em 1 toque e some no desktop', async ({
  page,
}) => {
  await signOut(page);
  const login = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email: participantEmail, password: PASSWORD },
  });
  expect(login.ok()).toBe(true);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/t/${tenantSlug}/dashboard`);

  const bottomNav = page.getByTestId('mobile-bottom-nav');
  await expect(bottomNav).toBeVisible();
  await expect(bottomNav.getByTestId('mobile-nav-dashboard')).toHaveAttribute('aria-current', 'page');

  await bottomNav.getByTestId('mobile-nav-agenda').click();
  await expect(page).toHaveURL(new RegExp(`/t/${tenantSlug}/minha-agenda$`));
  await expect(bottomNav.getByTestId('mobile-nav-agenda')).toHaveAttribute('aria-current', 'page');

  await bottomNav.getByTestId('mobile-nav-badge').click();
  await expect(page).toHaveURL(new RegExp(`/t/${tenantSlug}/meu-cracha$`));
  await expect(bottomNav.getByTestId('mobile-nav-badge')).toHaveAttribute('aria-current', 'page');

  // No desktop, a barra inferior fica oculta (sidebar lateral assume)
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(bottomNav).toBeHidden();
});

test('FASE 146 — inscritos da atividade renderiza cartões mobile no celular e tabela no desktop', async ({
  page,
}) => {
  await signOut(page);
  const login = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email: ownerEmail, password: PASSWORD },
  });
  expect(login.ok()).toBe(true);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/t/${tenantSlug}/administracao/eventos/${eventId}/programacao/${activityId}/inscritos`);

  await expect(page.getByTestId('mobile-nav-checkin')).toBeVisible();
  await expect(page.getByTestId('activity-roster-mobile-cards')).toBeVisible();
  await expect(page.getByTestId('activity-roster-table')).toBeHidden();

  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.getByTestId('activity-roster-table')).toBeVisible();
  await expect(page.getByTestId('activity-roster-mobile-cards')).toBeHidden();
});
