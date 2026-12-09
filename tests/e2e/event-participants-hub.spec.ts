/**
 * E2E — Página dedicada de Participantes do Evento:
 *   • Raiz limpa (0 <details>), novo cartão Participantes em Operar com selo;
 *   • 3 KPIs + 2 gráficos clicáveis (Funil e Ocupação);
 *   • Drawer lateral de atividades + formulário dinâmico;
 *   • Menu ⋮: bloqueio de cancelamento com presença, cancelamento livre,
 *     liberação excepcional manual de certificado auditada em audit_logs;
 *   • Download do PDF da lista e criação de exportação CSV direto na tela.
 */
import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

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

let tenantId: string;
let tenantSlug: string;
let eventId: string;
let adminEmail: string;

async function signUp(api: Page['request'], name: string): Promise<{ id: string; email: string }> {
  const email = uniqueEmail('ephub');
  const res = await api.post('/api/auth/sign-up/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { name, email, password: PASSWORD },
  });
  expect(res.ok(), await res.text()).toBe(true);
  const body = (await res.json()) as { user: { id: string } };
  return { id: body.user.id, email };
}

async function signIn(page: Page, email: string): Promise<void> {
  await signOut(page);
  const res = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email, password: PASSWORD },
  });
  expect(res.ok(), await res.text()).toBe(true);
}

test.describe('Página dedicada de Participantes do evento', () => {
  let regPresentId: string;
  let regAbsentCertId: string;
  let regCancelableId: string;
  let userAbsentCertId: string;
  let activityOptId: string;

  test.beforeAll(async ({ playwright, baseURL }) => {
    const api = await playwright.request.newContext({ baseURL });
    try {
      const tenant = await createTenant({
        label: 'ep-hub',
        name: `UFBA Participantes Hub ${RUN_ID}`,
      });
      tenantId = tenant.id;
      tenantSlug = tenant.slug;

      const admin = await signUp(api, 'Organizadora Hub E2E');
      adminEmail = admin.email;
      await linkUser({ userId: admin.id, tenantId, kind: 'MEMBER' });
      await grantRole({ userId: admin.id, tenantId, role: 'OWNER', scope: 'TENANT' });

      const evento = await createEvent({
        tenantId,
        slug: `ep-hub-congresso-${RUN_ID}`,
        title: `Congresso Participantes ${RUN_ID}`,
        status: 'REGISTRATION_OPEN',
      });
      eventId = evento.id;

      await e2eDb.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
        await tx.event.update({
          where: { id: eventId },
          data: {
            settings: {
              registrationForm: [
                { key: 'vinculo', label: 'Vínculo', type: 'SHORT_TEXT', required: false },
              ],
              certificatePolicy: { mode: 'FREQUENCY', minRatio: 0.75 },
            },
          },
        });
      });

      const atividadeOpt = await createActivity({
        tenantId,
        eventId,
        slug: `oficina-hub-${RUN_ID}`,
        title: 'Oficina de IA Aplicada',
        capacity: 20,
        workloadMinutes: 120,
        requiresRegistration: true,
      });
      activityOptId = atividadeOpt.id;

      const uPresent = randomUUID();
      const uCert = randomUUID();
      const uCancel = randomUUID();
      userAbsentCertId = uCert;

      await e2eDb.user.createMany({
        data: [
          { id: uPresent, name: 'Ana Presente E2E', email: `ana.${RUN_ID}@example.test`, emailVerified: true },
          { id: uCert, name: 'Bruno Exceção E2E', email: `bruno.${RUN_ID}@example.test`, emailVerified: true },
          { id: uCancel, name: 'Carla Cancelável E2E', email: `carla.${RUN_ID}@example.test`, emailVerified: true },
        ],
      });

      regPresentId = randomUUID();
      regAbsentCertId = randomUUID();
      regCancelableId = randomUUID();
      const regPresentOptId = randomUUID();

      await e2eDb.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
        await tx.registration.createMany({
          data: [
            {
              id: regPresentId,
              tenantId,
              eventId,
              activityId: null,
              userId: uPresent,
              status: 'ATTENDED',
              checkedInAt: new Date(),
              formResponses: { vinculo: 'Discente UFBA' },
            },
            {
              id: regPresentOptId,
              tenantId,
              eventId,
              activityId: activityOptId,
              userId: uPresent,
              status: 'CONFIRMED',
            },
            {
              id: regAbsentCertId,
              tenantId,
              eventId,
              activityId: null,
              userId: uCert,
              status: 'CONFIRMED',
              formResponses: { vinculo: 'Docente' },
            },
            {
              id: regCancelableId,
              tenantId,
              eventId,
              activityId: null,
              userId: uCancel,
              status: 'CONFIRMED',
            },
          ],
        });
        await tx.activity.update({
          where: { id: activityOptId },
          data: { confirmedCount: 1 },
        });
        await tx.attendance.create({
          data: {
            id: randomUUID(),
            tenantId,
            eventId,
            activityId: activityOptId,
            registrationId: regPresentOptId,
            userId: uPresent,
            status: 'PRESENT',
            source: 'QR_CODE_CHECKIN',
            checkedInAt: new Date(Date.now() - 120 * 60_000),
            checkedOutAt: new Date(),
            minutesAttended: 120,
          },
        });
      });
    } finally {
      await api.dispose();
    }
  });

  test.afterAll(async () => {
    await cleanupRun();
    await e2eDb.$disconnect();
  });

  test('navega da raiz, usa gráficos clicáveis, drawer, bloqueio com presença, liberação auditada e PDF/CSV', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await signIn(page, adminEmail);

    // 1. Raiz limpa + cartão Participantes
    await page.goto(`/t/${tenantSlug}/administracao/eventos/${eventId}`);
    await expect(page.locator('main details')).toHaveCount(0);
    await expect(page.getByTestId('event-area-metric-participantes')).toHaveText('3 inscritos');

    await page.getByTestId('event-area-participantes').click();
    await expect(page).toHaveURL(
      new RegExp(`/t/${tenantSlug}/administracao/eventos/${eventId}/participantes`),
    );

    // Ajuda contextual "?" deve abrir o artigo dedicado de Participantes do evento
    const helpTrigger = page.getByTestId('help-context-trigger');
    await expect(helpTrigger).toHaveAttribute('data-has-guide', 'true');
    await helpTrigger.click();
    const helpPanel = page.getByTestId('help-panel');
    await expect(helpPanel).toBeVisible();
    await expect(helpPanel.getByRole('heading', { name: 'Gerenciar os participantes do evento' })).toBeVisible();
    await expect(helpPanel.getByTestId('help-panel-full')).toHaveAttribute(
      'href',
      `/t/${tenantSlug}/ajuda/participantes-do-evento`,
    );
    await page.keyboard.press('Escape');
    await expect(helpPanel).toHaveCount(0);

    // Tabela desktop usa border-separate para preservar os cantos arredondados sem cortar o menu ⋮
    await expect(page.getByTestId('event-participants-table')).toHaveClass(/border-separate/);

    // 2. KPIs (sem Caixa & Fomento) e gráficos visíveis
    await expect(page.getByTestId('event-kpi-registrations')).toBeVisible();
    await expect(page.getByTestId('event-kpi-attendance')).toBeVisible();
    await expect(page.getByTestId('event-kpi-academic')).toBeVisible();
    await expect(page.getByTestId('event-kpi-finance')).toHaveCount(0);
    await expect(page.getByTestId('event-chart-funnel')).toBeVisible();
    await expect(page.getByTestId('event-chart-activities')).toBeVisible();

    // E-mail mascarado na listagem (LGPD)
    const rowAna = page.getByTestId(`participant-row-${regPresentId}`);
    await expect(rowAna).toContainText('Ana Presente E2E');
    await expect(rowAna).not.toContainText(`ana.${RUN_ID}@example.test`);

    // 3. Clicar no funil filtra a tabela
    await page.getByTestId('event-chart-funnel-link-ATTENDED').click();
    await expect(page).toHaveURL(/status=ATTENDED/);
    await expect(page.getByTestId(`participant-row-${regPresentId}`)).toBeVisible();
    await expect(page.getByTestId(`participant-row-${regAbsentCertId}`)).toHaveCount(0);

    await page.getByTestId('event-participants-clear-filters').click();
    await expect(page.getByTestId(`participant-row-${regAbsentCertId}`)).toBeVisible();

    // 4. Drawer lateral de atividades + respostas do formulário
    await page.getByTestId(`participant-activities-btn-${regPresentId}`).click();
    const drawer = page.getByTestId('participant-detail-drawer');
    await expect(drawer).toBeVisible();
    await expect(drawer).toContainText('Oficina de IA Aplicada');
    await expect(drawer).toContainText('Realizado');
    await expect(drawer).toContainText('Discente UFBA');
    await page.getByTestId('participant-drawer-close').click();
    await expect(drawer).toHaveCount(0);

    const table = page.getByTestId('event-participants-table');

    // 5. Bloqueio de cancelamento para quem tem frequência
    await table.getByTestId(`participant-actions-btn-${regPresentId}`).click();
    const disabledCancel = table.getByTestId(`participant-action-cancel-disabled-${regPresentId}`);
    await expect(disabledCancel).toBeVisible();
    await expect(disabledCancel).toContainText('há frequência registrada');
    await page.keyboard.press('Escape');

    // 6. Liberação excepcional manual de certificado (auditada)
    await table.getByTestId(`participant-actions-btn-${regAbsentCertId}`).click();
    await table.getByTestId(`participant-action-override-cert-${regAbsentCertId}`).click();
    const overrideModal = page.getByTestId('participant-cert-override-modal');
    await expect(overrideModal).toBeVisible();
    await page.getByTestId('cert-override-reason-input').fill('Presença confirmada pela coordenação local.');
    await page.getByTestId('cert-override-submit').click();

    await expect(page.getByTestId('event-participants-action-feedback')).toContainText('audit');
    await expect(page.getByTestId(`participant-row-${regAbsentCertId}`)).toContainText('Emitido');

    const auditEntry = await e2eDb.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
      return tx.auditLog.findFirst({
        where: { tenantId, entityType: 'Certificate', action: 'CREATE' },
        orderBy: { createdAt: 'desc' },
      });
    });
    expect(auditEntry).not.toBeNull();
    expect(JSON.stringify(auditEntry?.changes)).toContain(userAbsentCertId);

    // 7. Cancelamento permitido para inscrito sem frequência
    await table.getByTestId(`participant-actions-btn-${regCancelableId}`).click();
    await table.getByTestId(`participant-action-cancel-${regCancelableId}`).click();
    await expect(page.getByTestId('participant-cancel-modal')).toBeVisible();
    await page.getByTestId('cancel-reg-reason-input').fill('Desistência prévia');
    await page.getByTestId('cancel-reg-submit').click();
    await expect(page.getByTestId(`participant-row-${regCancelableId}`)).toContainText('Cancelada');

    // 8. Download PDF e Exportação CSV na própria página
    const pdfHref = await page.getByTestId('event-participants-export-pdf').getAttribute('href');
    expect(pdfHref).toBeTruthy();
    const pdfRes = await page.request.get(pdfHref!);
    expect(pdfRes.status()).toBe(200);
    expect(pdfRes.headers()['content-type']).toContain('application/pdf');
    expect((await pdfRes.body()).toString('latin1').startsWith('%PDF-1.4')).toBe(true);

    await page.getByTestId('event-export-create-participantes').click();
    await expect(page.getByTestId('event-export-ready')).toBeVisible({ timeout: 30_000 });
  });
});
