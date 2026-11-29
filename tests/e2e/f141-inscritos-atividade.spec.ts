/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  E2E — FASE 141: UX de /programacao + Inscritos & Lista de Presença por Atividade
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';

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
let adminEmail: string;
let pendingRegId: string;
let confirmedRegId: string;

test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

async function signUp(
  api: import('@playwright/test').APIRequestContext,
  name: string,
): Promise<{ id: string; email: string }> {
  const email = uniqueEmail('f141');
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
    const tenant = await createTenant({ label: 'f141-roster', name: `Instituição F141 ${RUN_ID}` });
    tenantId = tenant.id;
    tenantSlug = tenant.slug;

    const event = await createEvent({
      tenantId,
      slug: `evento-f141-${RUN_ID}`,
      title: `Semana Acadêmica F141 ${RUN_ID}`,
    });
    eventId = event.id;

    const activity = await createActivity({
      tenantId,
      eventId,
      slug: `oficina-f141-${RUN_ID}`,
      title: 'Oficina de Engenharia de Software',
      capacity: 20,
    });
    activityId = activity.id;

    // Configura confirmação obrigatória com prazo de 3 dias
    await e2eDb.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
      await tx.activity.update({
        where: { id: activityId },
        data: {
          confirmationPolicy: 'REQUIRED',
          confirmationWindowDays: 3,
        },
      });
    });

    const admin = await signUp(api, 'Organizadora F141');
    adminEmail = admin.email;
    await linkUser({ userId: admin.id, tenantId, kind: 'MEMBER' });
    await grantRole({ userId: admin.id, tenantId, role: 'ADMIN', scope: 'TENANT' });

    const pConfirmed = await signUp(api, 'Alice Confirmada');
    const pPending = await signUp(api, 'Bruno Pendente');
    await linkUser({ userId: pConfirmed.id, tenantId, kind: 'PARTICIPANT' });
    await linkUser({ userId: pPending.id, tenantId, kind: 'PARTICIPANT' });

    const dueInThreeDays = new Date(Date.now() + 3 * 86_400_000 + 2 * 3_600_000);

    await e2eDb.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, true)`;

      confirmedRegId = randomUUID();
      await tx.registration.create({
        data: {
          id: confirmedRegId,
          tenantId,
          eventId,
          activityId,
          userId: pConfirmed.id,
          status: 'CONFIRMED',
          confirmedAt: new Date(),
        },
      });

      pendingRegId = randomUUID();
      await tx.registration.create({
        data: {
          id: pendingRegId,
          tenantId,
          eventId,
          activityId,
          userId: pPending.id,
          status: 'PENDING',
          confirmationDueAt: dueInThreeDays,
        },
      });
    });
  } finally {
    await api.dispose();
  }
});

test('FASE 141 — programação exibe pendências, tela de inscritos mostra dias restantes, confirma vaga e exporta PDF/CSV', async ({
  page,
}) => {
  await signOut(page);
  const login = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email: adminEmail, password: PASSWORD },
  });
  expect(login.ok()).toBe(true);

  // 1. /programacao exibe badge de pendência e link para inscritos
  await page.goto(`/t/${tenantSlug}/administracao/eventos/${eventId}/programacao`);
  await expect(page.getByTestId(`activity-pending-badge-${activityId}`)).toContainText('1 aguardando confirmação');

  const rosterLink = page.getByTestId(`activity-roster-link-${activityId}`);
  await expect(rosterLink).toContainText('Inscritos (2)');
  await rosterLink.click();

  // 2. Tela de inscritos lista confirmados e pendentes com dias restantes
  await expect(page.getByTestId('activity-roster-page')).toBeVisible();
  await expect(page.getByTestId(`roster-status-${confirmedRegId}`)).toContainText('Confirmada');
  await expect(page.getByTestId(`roster-status-${pendingRegId}`)).toContainText('Aguardando confirmação');
  await expect(page.getByTestId(`roster-countdown-${pendingRegId}`)).toContainText('Faltam 3 dias');

  // 3. Exportação em PDF A4 responde 200 application/pdf válido
  const pdfHref = await page.getByTestId('activity-roster-pdf').getAttribute('href');
  expect(pdfHref).toBeTruthy();
  const pdfResponse = await page.request.get(pdfHref!);
  expect(pdfResponse.status()).toBe(200);
  expect(pdfResponse.headers()['content-type']).toContain('application/pdf');
  const pdfBytes = await pdfResponse.body();
  expect(pdfBytes.subarray(0, 8).toString('latin1')).toBe('%PDF-1.4');

  // 4. Confirmação rápida de vaga direto na linha atualiza o status para Confirmada
  await page.getByTestId(`roster-confirm-${pendingRegId}`).locator('button[type="submit"]').click();
  await expect(page.getByTestId(`roster-status-${pendingRegId}`)).toContainText('Confirmada');

  // 5. Exportação CSV auditada (ATTENDANCES_CSV) gera arquivo pronto para download
  await page.getByTestId('export-activity-attendances-create').click();
  await expect(page.getByTestId('export-activity-attendances-ready')).toBeVisible();
});
