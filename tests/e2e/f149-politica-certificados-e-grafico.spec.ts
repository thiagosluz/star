/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  E2E — FASE 149: Política Flexível de Presença e Gráfico "Prévia de Contemplados"
 *
 *  Prova na interface real que:
 *    1. O gráfico de 3 barras "Prévia de contemplados" exibe Total de inscritos,
 *       Com presença e Pela regra ativa com números exatos;
 *    2. Alterar Check-out para "Apenas check-in" (requireCheckOut: false) salva,
 *       persiste após reload e inclui na prévia quem fez só check-in;
 *    3. Alterar o modo para "Todos os inscritos confirmados" (ALL_REGISTERED)
 *       oculta os controles de frequência, salva a carga horária padrão, persiste
 *       após reload e contempla todos os inscritos confirmados no gráfico.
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
} from './helpers';

const PASSWORD = 'senha-forte-e2e-2026';

test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

async function criarPessoa(
  page: import('@playwright/test').Page,
  input: {
    tenantId: string;
    name: string;
    role: 'ADMIN' | 'PARTICIPANT';
  },
): Promise<{ id: string; email: string; name: string }> {
  const email = `f149.politica.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;

  const response = await page.request.post('/api/auth/sign-up/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { name: input.name, email, password: PASSWORD },
  });

  if (!response.ok()) {
    throw new Error(`Falha ao cadastrar ${input.name}: HTTP ${response.status()}`);
  }

  const user = await e2eDb.user.findUniqueOrThrow({ where: { email }, select: { id: true } });

  await linkUser({
    tenantId: input.tenantId,
    userId: user.id,
    kind: input.role === 'PARTICIPANT' ? 'PARTICIPANT' : 'MEMBER',
  });
  await grantRole({ tenantId: input.tenantId, userId: user.id, role: input.role });

  return { id: user.id, email, name: input.name };
}

async function signInAs(page: import('@playwright/test').Page, email: string): Promise<void> {
  await signOut(page);
  const response = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email, password: PASSWORD },
  });
  if (!response.ok()) throw new Error(`Falha ao autenticar ${email}: HTTP ${response.status()}`);
}

async function inscreverNoEvento(input: {
  tenantId: string;
  eventId: string;
  userId: string;
  checkedIn?: boolean;
}): Promise<void> {
  const now = new Date(Date.now() - 2 * 3_600_000);
  const id = randomUUID();

  await e2eDb.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${input.tenantId}, true)`;
    await tx.registration.create({
      data: {
        id,
        tenantId: input.tenantId,
        eventId: input.eventId,
        activityId: null,
        userId: input.userId,
        status: input.checkedIn ? 'ATTENDED' : 'CONFIRMED',
        consentData: true,
        checkedInAt: input.checkedIn ? now : null,
        badgeToken: `BADGE-${id.slice(0, 12)}`,
      },
    });
  });
}

async function gravarPresencaAtividade(input: {
  tenantId: string;
  eventId: string;
  activityId: string;
  userId: string;
  withCheckOut: boolean;
  minutes: number;
}): Promise<void> {
  const start = new Date(Date.now() - 2 * 3_600_000);

  await e2eDb.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${input.tenantId}, true)`;
    const regId = randomUUID();

    await tx.registration.create({
      data: {
        id: regId,
        tenantId: input.tenantId,
        eventId: input.eventId,
        activityId: input.activityId,
        userId: input.userId,
        status: 'ATTENDED',
        consentData: true,
        checkedInAt: start,
        badgeToken: `BADGE-${regId.slice(0, 12)}`,
      },
    });

    await tx.attendance.create({
      data: {
        id: randomUUID(),
        tenantId: input.tenantId,
        eventId: input.eventId,
        activityId: input.activityId,
        registrationId: regId,
        userId: input.userId,
        status: 'PRESENT',
        source: 'MANUAL_STAFF',
        checkedInAt: start,
        checkedOutAt: input.withCheckOut ? new Date(start.getTime() + input.minutes * 60_000) : null,
        minutesAttended: input.withCheckOut ? input.minutes : null,
      },
    });
  });
}

test('FASE 149: gráfico Prévia de contemplados reage a Apenas check-in e a Todos os inscritos', async ({
  page,
}) => {
  test.setTimeout(180_000);

  const tenant = await createTenant({
    label: 'f149-politica',
    name: `Instituição F149 ${RUN_ID}`,
  });

  const event = await createEvent({
    tenantId: tenant.id,
    slug: `evento-f149-${RUN_ID}`,
    title: `Congresso F149 ${RUN_ID}`,
  });

  const activity = await createActivity({
    tenantId: tenant.id,
    eventId: event.id,
    slug: `oficina-f149-${RUN_ID}`,
    title: `Oficina F149 ${RUN_ID}`,
    workloadMinutes: 60,
    type: 'WORKSHOP',
  });

  // 3 inscritos confirmados no evento:
  //   1) completa: presença com check-in + check-out (60/60) -> elegível no padrão
  //   2) soCheckIn: presença só com check-in (sem check-out) -> entra com requireCheckOut: false
  //   3) semPresenca: apenas inscrito confirmado -> entra com mode: ALL_REGISTERED
  const completa = await criarPessoa(page, {
    tenantId: tenant.id,
    name: `Ana Completa ${RUN_ID}`,
    role: 'PARTICIPANT',
  });
  const soCheckIn = await criarPessoa(page, {
    tenantId: tenant.id,
    name: `Bruno Checkin ${RUN_ID}`,
    role: 'PARTICIPANT',
  });
  const semPresenca = await criarPessoa(page, {
    tenantId: tenant.id,
    name: `Carla Inscrita ${RUN_ID}`,
    role: 'PARTICIPANT',
  });

  await inscreverNoEvento({ tenantId: tenant.id, eventId: event.id, userId: completa.id, checkedIn: true });
  await inscreverNoEvento({ tenantId: tenant.id, eventId: event.id, userId: soCheckIn.id, checkedIn: true });
  await inscreverNoEvento({ tenantId: tenant.id, eventId: event.id, userId: semPresenca.id, checkedIn: false });

  await gravarPresencaAtividade({
    tenantId: tenant.id,
    eventId: event.id,
    activityId: activity.id,
    userId: completa.id,
    withCheckOut: true,
    minutes: 60,
  });
  await gravarPresencaAtividade({
    tenantId: tenant.id,
    eventId: event.id,
    activityId: activity.id,
    userId: soCheckIn.id,
    withCheckOut: false,
    minutes: 0,
  });

  const admin = await criarPessoa(page, {
    tenantId: tenant.id,
    name: `Admin F149 ${RUN_ID}`,
    role: 'ADMIN',
  });

  await signInAs(page, admin.email);
  await page.goto(`/t/${tenant.slug}/administracao/eventos/${event.id}/certificados`);

  // Estado inicial (padrão: frequência 75%, check-out obrigatório): 3 inscritos, 2 com presença, 1 contemplado
  await expect(page.getByTestId('contemplated-preview-chart')).toBeVisible();
  await expect(page.getByTestId('contemplated-bar-registered')).toHaveAttribute('data-value', '3');
  await expect(page.getByTestId('contemplated-bar-attendance')).toHaveAttribute('data-value', '2');
  await expect(page.getByTestId('contemplated-bar-eligible')).toHaveAttribute('data-value', '1');

  // Passo 1: mudar Check-out para "Apenas check-in" e salvar
  await page.getByTestId('certificate-policy-require-checkout').selectOption('false');
  await page.getByTestId('certificate-policy-save').click();
  await expect(page.getByTestId('certificate-policy-feedback')).toContainText(
    'Política de presença salva',
    { timeout: 30_000 },
  );
  // Imediatamente após salvar (SEM reload), o select e o resumo já refletem o valor salvo
  await expect(page.getByTestId('certificate-policy-require-checkout')).toHaveValue('false');

  await page.reload();
  await expect(page.getByTestId('certificate-policy-current')).toHaveAttribute(
    'data-require-checkout',
    'false',
  );
  await expect(page.getByTestId('certificate-policy-current')).toContainText('Apenas check-in');
  // Agora Bruno Checkin também é contemplado (1 -> 2)
  await expect(page.getByTestId('contemplated-bar-eligible')).toHaveAttribute('data-value', '2');

  // Passo 2: mudar para "Todos os inscritos confirmados" com carga padrão de 4 horas
  await page.getByTestId('certificate-policy-mode-all-registered').check();
  await expect(page.getByTestId('certificate-policy-min-ratio')).toHaveCount(0);
  await page.getByTestId('certificate-policy-default-workload').fill('4');
  await page.getByTestId('certificate-policy-save').click();
  await expect(page.getByTestId('certificate-policy-feedback')).toContainText(
    'Política de presença salva',
    { timeout: 30_000 },
  );
  // Imediatamente após salvar (SEM reload), o radio continua marcado em ALL_REGISTERED e a carga em 4
  await expect(page.getByTestId('certificate-policy-mode-all-registered')).toBeChecked();
  await expect(page.getByTestId('certificate-policy-mode-frequency')).not.toBeChecked();
  await expect(page.getByTestId('certificate-policy-default-workload')).toHaveValue('4');

  await page.reload();
  await expect(page.getByTestId('certificate-policy-current')).toHaveAttribute(
    'data-mode',
    'ALL_REGISTERED',
  );
  await expect(page.getByTestId('certificate-policy-current')).toContainText('4h');
  // Agora todos os 3 inscritos confirmados são contemplados (2 -> 3)
  await expect(page.getByTestId('contemplated-bar-registered')).toHaveAttribute('data-value', '3');
  await expect(page.getByTestId('contemplated-bar-eligible')).toHaveAttribute('data-value', '3');
});
