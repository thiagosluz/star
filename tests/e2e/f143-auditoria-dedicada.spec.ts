/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  E2E — FASE 143: Página Dedicada de Auditoria (/administracao/auditoria)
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
import { recordAudit } from '../../src/lib/admin/audit';

const PASSWORD = 'senha-forte-e2e-2026';

let tenantSlug: string;
let tenantId: string;
let adminEmail: string;
let participantEmail: string;

test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

async function signUp(
  api: import('@playwright/test').APIRequestContext,
  name: string,
): Promise<{ id: string; email: string }> {
  const email = uniqueEmail('f143');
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
    const tenant = await createTenant({ label: 'f143-audit', name: `Instituição F143 ${RUN_ID}` });
    tenantId = tenant.id;
    tenantSlug = tenant.slug;

    const event = await createEvent({
      tenantId,
      slug: `evento-f143-${RUN_ID}`,
      title: `Evento Auditoria F143 ${RUN_ID}`,
    });

    const admin = await signUp(api, 'Auditora F143');
    adminEmail = admin.email;
    await linkUser({ userId: admin.id, tenantId, kind: 'MEMBER' });
    await grantRole({ userId: admin.id, tenantId, role: 'OWNER', scope: 'TENANT' });

    const participant = await signUp(api, 'Participante F143');
    participantEmail = participant.email;
    await linkUser({ userId: participant.id, tenantId, kind: 'PARTICIPANT' });
    await grantRole({ userId: participant.id, tenantId, role: 'PARTICIPANT', scope: 'TENANT' });

    await recordAudit({
      tenantId,
      userId: admin.id,
      action: 'EXPORT',
      entityType: 'Activity',
      entityId: event.id,
      changes: { attendanceSheetPdf: { from: null, to: { rowCount: 12 } } },
    });
  } finally {
    await api.dispose();
  }
});

test('FASE 143 — menu exibe Auditoria, página filtra/traduz registros, mostra detalhes e exporta CSV', async ({
  page,
}) => {
  await signOut(page);
  const login = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email: adminEmail, password: PASSWORD },
  });
  expect(login.ok()).toBe(true);

  await page.goto(`/t/${tenantSlug}/administracao`);
  await expect(page.getByRole('link', { name: 'Auditoria', exact: true })).toBeVisible();
  await page.getByTestId('admin-audit-full-link').click();

  await expect(page.getByTestId('audit-page')).toBeVisible();
  await expect(page.getByTestId('audit-page-list')).toContainText('Exportação');
  await expect(page.getByTestId('audit-page-list')).toContainText('Atividade');
  await expect(page.getByTestId('audit-page-list')).toContainText('Lista de presença (PDF)');

  // Filtra por ação EXPORT
  await page.getByTestId('audit-filter-action').selectOption('EXPORT');
  await page.getByTestId('audit-filter-apply').click();
  await expect(page).toHaveURL(/acao=EXPORT/);
  await expect(page.getByTestId('audit-page-list')).toContainText('Exportação');

  // Exporta CSV da trilha filtrada
  const exportHref = await page.getByTestId('audit-export-csv').getAttribute('href');
  expect(exportHref).toBeTruthy();
  const csvRes = await page.request.get(exportHref!);
  expect(csvRes.status()).toBe(200);
  expect(csvRes.headers()['content-type']).toContain('text/csv');
  const csvBody = await csvRes.text();
  expect(csvBody).toContain('Exportação');
  expect(csvBody).toContain('Atividade');

  // Participante comum não acessa /administracao/auditoria
  await signOut(page);
  const pLogin = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email: participantEmail, password: PASSWORD },
  });
  expect(pLogin.ok()).toBe(true);
  await page.goto(`/t/${tenantSlug}/administracao/auditoria`);
  await expect(page).not.toHaveURL(/\/administracao\/auditoria$/);
});
