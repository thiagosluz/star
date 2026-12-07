import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';

import { RUN_ID, cleanupRun, createTenant, e2eDb, grantRole, linkUser, signOut } from './helpers';

const PASSWORD = 'senha-forte-e2e-2026';

/**
 * FASE 176 — de ponta a ponta, no navegador:
 *  1. criar o evento com o template "Workshop Rápido" monta a página em rascunho e o
 *     modelo de certificado, e a resposta diz isso;
 *  2. a raiz do evento mostra o guia de 4 passos, com a barra e o próximo passo;
 *  3. o sino acende com um fato novo, abrir zera o selo, e o "visto" sobrevive ao
 *     recarregar.
 */
test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

test('FASE 176: template no cadastro, guia de 4 passos e sino de notificações', async ({ page }) => {
  test.setTimeout(180_000);

  const tenant = await createTenant({ label: 'f176-partida', name: `Instituição F176 ${RUN_ID}` });
  const email = `f176.admin.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;
  const cadastro = await page.request.post('/api/auth/sign-up/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { name: `Admin F176 ${RUN_ID}`, email, password: PASSWORD },
  });
  expect(cadastro.ok()).toBe(true);
  const admin = await e2eDb.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  await linkUser({ tenantId: tenant.id, userId: admin.id, kind: 'MEMBER' });
  await grantRole({ tenantId: tenant.id, userId: admin.id, role: 'ADMIN' });

  await signOut(page);
  const login = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email, password: PASSWORD },
  });
  expect(login.ok()).toBe(true);

  // ── 1. Cadastro com template ──────────────────────────────────────────────
  await page.goto(`/t/${tenant.slug}/administracao/eventos/novo`);
  const form = page.getByTestId('create-event');
  await form.locator('input[name="title"]').fill(`Oficina F176 ${RUN_ID}`);
  await form.getByTestId('event-create-advanced').locator('summary').click();
  await form.locator('input[name="slug"]').fill(`oficina-f176-${RUN_ID}`);
  await page.getByTestId('event-create-template-workshop_rapido').click();
  /** O template pré-marca os módulos dele: o Workshop não tem o científico. */
  await expect(page.getByTestId('event-create-module-scientific')).not.toBeChecked();
  await form.getByTestId('admin-submit').click();

  await expect(page).toHaveURL(
    new RegExp(`/t/${tenant.slug}/administracao/eventos/[0-9a-f-]{36}\\?`),
    { timeout: 15_000 },
  );
  const notice = page.getByTestId('event-created-notice');
  await expect(notice).toContainText('Template Workshop Rápido');
  await expect(notice).toContainText('página em rascunho com 6 blocos');
  await expect(notice).toContainText('modelo de certificado criado');

  const evento = await e2eDb.event.findFirstOrThrow({
    where: { tenantId: tenant.id, slug: `oficina-f176-${RUN_ID}` },
    select: { id: true, status: true },
  });
  const [blocos, modelos] = await Promise.all([
    e2eDb.pageBlock.count({ where: { page: { eventId: evento.id } } }),
    e2eDb.certificateTemplate.count({ where: { eventId: evento.id } }),
  ]);
  expect([blocos, modelos, evento.status]).toEqual([6, 1, 'DRAFT']);

  // ── 2. O guia na raiz do evento ───────────────────────────────────────────
  await expect(page).toHaveURL(new RegExp(`/t/${tenant.slug}/administracao/eventos/${evento.id}\\?`));
  const guia = page.getByTestId('event-launch-path');
  await expect(guia).toBeVisible();
  await expect(guia.getByRole('heading', { name: 'Coloque seu evento no ar em 4 passos' })).toBeVisible();
  await expect(guia.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '4');
  await expect(page.getByTestId('event-launch-path-step-abrir-inscricoes')).toContainText('Abrir inscrições');
  /** Sem prazo de inscrição, o próximo passo é o primeiro — e ele leva a Dados do evento. */
  const primeiro = page.getByTestId('event-launch-path-step-dados-e-prazos');
  await expect(primeiro).toHaveAttribute('aria-current', 'step');
  await expect(primeiro).toHaveAttribute('href', `/t/${tenant.slug}/administracao/eventos/${evento.id}/dados`);
  await expect(page.getByTestId('event-launch-open-registration')).toHaveCount(0);

  // ── 3. O sino ─────────────────────────────────────────────────────────────
  const sino = page.getByTestId('notification-bell-sidebar');
  await expect(sino).toBeVisible();
  await expect(page.getByTestId('notification-bell-sidebar-badge')).toHaveCount(0);

  await e2eDb.participantMessage.create({
    data: {
      tenantId: tenant.id,
      userId: admin.id,
      eventId: evento.id,
      subject: 'Você saiu da lista de espera',
      body: 'Sua vaga foi confirmada.',
      dedupeKey: `waitlist-promoted-f176-${RUN_ID}`,
    },
  });

  await page.reload();
  await expect(page.getByTestId('notification-bell-sidebar-badge')).toHaveText('1');
  await expect(sino).toHaveAccessibleName('Notificações: 1 nova');

  await sino.click();
  const painel = page.getByTestId('notification-bell-sidebar-panel');
  await expect(painel).toBeVisible();
  await expect(painel.getByTestId('notification-item-waitlist')).toContainText('Você saiu da lista de espera');
  await expect(page.getByTestId('notification-bell-sidebar-badge')).toHaveCount(0);

  await page.keyboard.press('Escape');
  await expect(painel).toHaveCount(0);
  await expect(sino).toBeFocused();

  /** O "visto" foi gravado: recarregar não acende o sino de novo. */
  await expect
    .poll(async () =>
      (
        await e2eDb.userTenantProfile.findFirst({
          where: { tenantId: tenant.id, userId: admin.id },
          select: { notificationsSeenAt: true },
        })
      )?.notificationsSeenAt,
    )
    .not.toBeNull();
  await page.reload();
  await expect(sino).toHaveAccessibleName('Notificações');
  await expect(page.getByTestId('notification-bell-sidebar-badge')).toHaveCount(0);
});
