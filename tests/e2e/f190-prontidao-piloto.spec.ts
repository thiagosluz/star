/**
 * FASE 190 — Prontidão de Piloto (fluxos reais no navegador):
 *   1. Sino deduplicado (1 único GET /api/t/<slug>/notificacoes, zero POST de leitura).
 *   2. Paginação real de /administracao/certificados (55 itens → 2 páginas com filtros).
 *   3. Resgate auditado de 2FA em /superadmin/governanca.
 *   4. Proteção E76 pré-hidratação (chunks estáticos do Next abortados) em Inscrição e Balcão.
 *   5. Painel "?" minimizado no celular acima da MobileBottomNav + Enter sem acerto local.
 */
import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

import {
  RUN_ID,
  cleanupRun,
  createEvent,
  createTenant,
  e2eDb,
  grantPlatformRole,
  grantRole,
  linkUser,
  signOut,
} from './helpers';

const PASSWORD = 'senha-forte-e2e-2026';

async function createAccount(page: Page, label: string, name: string) {
  const email = `f190.${label}.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;
  const res = await page.request.post('/api/auth/sign-up/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { name, email, password: PASSWORD },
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

async function asTenant<T>(
  tenantId: string,
  work: (tx: Parameters<Parameters<typeof e2eDb.$transaction>[0]>[0]) => Promise<T>,
): Promise<T> {
  return e2eDb.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
    return work(tx);
  });
}

test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.user.deleteMany({ where: { email: { contains: `f190.cert.${RUN_ID}` } } }).catch(() => undefined);
  await e2eDb.$disconnect();
});

test.describe('FASE 190 — prontidão de piloto', () => {
  test('1. sino faz UMA única requisição GET, paginação de certificados funciona e resgate de 2FA opera em /superadmin/governanca', async ({
    page,
  }) => {
    test.setTimeout(180_000);

    const tenant = await createTenant({ label: 'f190-admin', name: `Instituição F190 ${RUN_ID}` });
    const dona = await createAccount(page, 'dona', `Dona F190 ${RUN_ID}`);
    await linkUser({ tenantId: tenant.id, userId: dona.id, kind: 'MEMBER' });
    await grantRole({ tenantId: tenant.id, userId: dona.id, role: 'OWNER' });

    const superAdmin = await createAccount(page, 'super', `Super F190 ${RUN_ID}`);
    await grantPlatformRole({ userId: superAdmin.id });

    const target2fa = await createAccount(page, '2fa', `Alvo 2FA ${RUN_ID}`);
    await e2eDb.user.update({
      where: { id: target2fa.id },
      data: { twoFactorEnabled: true },
    });
    await e2eDb.twoFactor.create({
      data: {
        id: randomUUID(),
        userId: target2fa.id,
        secret: 'encrypted-secret-e2e',
        backupCodes: 'encrypted-codes-e2e',
      },
    });
    await e2eDb.session.create({
      data: {
        id: randomUUID(),
        userId: target2fa.id,
        token: `sessao-ativa-${RUN_ID}`,
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });

    const evento = await createEvent({
      tenantId: tenant.id,
      slug: `evento-f190-${RUN_ID}`,
      title: `Congresso F190 ${RUN_ID}`,
      status: 'REGISTRATION_OPEN',
      startsAt: new Date(Date.now() + 5 * 86_400_000),
      endsAt: new Date(Date.now() + 6 * 86_400_000),
    });

    // Cria 55 certificados com destinatários distintos para testar paginação além de 1 página (50/página).
    const extraUsers = Array.from({ length: 54 }, (_, idx) => ({
      id: randomUUID(),
      name: `Participante ${String(idx + 2).padStart(2, '0')} F190`,
      email: `f190.cert.${RUN_ID}.${idx + 2}@example.test`,
      emailVerified: true,
    }));
    await e2eDb.user.createMany({ data: extraUsers });

    await asTenant(tenant.id, async (tx) => {
      for (let i = 1; i <= 55; i++) {
        const certUserId = i === 1 ? dona.id : extraUsers[i - 2]!.id;
        await tx.certificate.create({
          data: {
            id: randomUUID(),
            tenantId: tenant.id,
            eventId: evento.id,
            userId: certUserId,
            validationCode: `F190E2E-${RUN_ID}-${String(i).padStart(2, '0')}`,
            kind: 'PARTICIPATION',
            status: 'ISSUED',
            title: `Certificado F190 ${i}`,
            recipientName: `Participante ${String(i).padStart(2, '0')}`,
            bodyText: `Certificamos Participante ${i} em ${evento.title}.`,
            workloadMinutes: 60,
            contentHash: `h-${RUN_ID}-${i}`.padEnd(64, '0'),
            signatureAlg: 'HMAC-SHA256',
            signatureKeyId: 'dev',
            signature: `s-${RUN_ID}-${i}`,
          },
        });
      }
    });

    await signIn(page, dona.email);

    // ── (a) Sino deduplicado via GET ─────────────────────────────────────────
    const bellRequests: string[] = [];
    page.on('request', (req) => {
      if (req.url().includes(`/api/t/${tenant.slug}/notificacoes`)) {
        bellRequests.push(`${req.method()} ${req.url()}`);
      }
    });

    await page.goto(`/t/${tenant.slug}/dashboard`);
    await page.waitForLoadState('networkidle');
    expect(bellRequests).toHaveLength(1);
    expect(bellRequests[0]).toMatch(/^GET /);

    // ── (b) Paginação real em /administracao/certificados ─────────────────────
    await page.goto(`/t/${tenant.slug}/administracao/certificados`);
    await expect(page.getByText(/55 documentos listados/i)).toBeVisible();
    await expect(page.getByTestId('certificates-pagination')).toContainText('1–50 de 55');
    await expect(page.locator('[data-testid="admin-certificate-list"] > li')).toHaveCount(50);

    await page.getByTestId('certificates-page-next').click();
    await expect(page).toHaveURL(/pagina=2/);
    await expect(page.getByTestId('certificates-pagination')).toContainText('51–55 de 55');
    await expect(page.locator('[data-testid="admin-certificate-list"] > li')).toHaveCount(5);

    // ── (c) Painel "?" no celular: pílula acima da barra móvel + busca Enter ──
    await page.setViewportSize({ width: 375, height: 812 });
    await page.getByTestId('help-context-trigger-mobile').click();
    await expect(page.getByTestId('help-panel')).toBeVisible();
    await page.getByTestId('help-panel-minimize').click();

    const pillBox = await page.getByTestId('help-panel-restore').boundingBox();
    const bottomNavBox = await page.getByTestId('mobile-bottom-nav').boundingBox();
    expect(pillBox).not.toBeNull();
    expect(bottomNavBox).not.toBeNull();
    expect(pillBox!.y + pillBox!.height).toBeLessThanOrEqual(bottomNavBox!.y + 1);

    await page.getByTestId('help-panel-restore').click();
    const search = page.getByTestId('help-panel-search');
    await search.fill('termo-inexistente-busca-completa');
    await search.press('Enter');
    await expect(page).toHaveURL(
      new RegExp(`/t/${tenant.slug}/ajuda\\?busca=termo-inexistente-busca-completa`),
    );

    // ── (d) Resgate auditado de 2FA em /superadmin/governanca ────────────────
    await page.setViewportSize({ width: 1280, height: 800 });
    await signIn(page, superAdmin.email);
    await page.goto('/superadmin/governanca');
    await expect(page.getByTestId('reset-2fa-card')).toBeVisible();

    await page.getByTestId('reset-2fa-email').fill(target2fa.email);
    await page.getByTestId('reset-2fa-reason').fill('Perdeu celular e códigos reservas na viagem');
    await page.getByTestId('reset-2fa-submit').click();

    await expect(page.getByTestId('reset-2fa-confirm')).toBeVisible();
    await page.getByTestId('reset-2fa-confirm-confirm').click();

    await expect(page.getByTestId('reset-2fa-feedback')).toContainText(
      `Segundo fator desativado para ${target2fa.email}`,
      { timeout: 20_000 },
    );

    const updatedTarget = await e2eDb.user.findUniqueOrThrow({
      where: { id: target2fa.id },
      select: { twoFactorEnabled: true },
    });
    expect(updatedTarget.twoFactorEnabled).toBe(false);
    expect(await e2eDb.twoFactor.count({ where: { userId: target2fa.id } })).toBe(0);
    expect(await e2eDb.session.count({ where: { userId: target2fa.id } })).toBe(0);
    const audit = await e2eDb.identityAuditLog.findFirst({
      where: { userId: target2fa.id, event: 'TWO_FACTOR_RESET_BY_SUPPORT' },
    });
    expect(audit).not.toBeNull();
  });

  test('2. E76 com JS ligado e bundle bloqueado: inscrição no evento e balcão gravam no banco', async ({
    browser,
  }) => {
    test.setTimeout(180_000);

    const tenant = await createTenant({ label: 'f190-e76', name: `Instituição E76 ${RUN_ID}` });
    const setupCtx = await browser.newContext();
    const setupPage = await setupCtx.newPage();

    const staff = await createAccount(setupPage, 'staff', `Equipe E76 ${RUN_ID}`);
    await linkUser({ tenantId: tenant.id, userId: staff.id, kind: 'MEMBER' });
    await grantRole({ tenantId: tenant.id, userId: staff.id, role: 'STAFF' });

    const participante = await createAccount(setupPage, 'part', `Participante E76 ${RUN_ID}`);
    await linkUser({ tenantId: tenant.id, userId: participante.id, kind: 'PARTICIPANT' });
    await grantRole({ tenantId: tenant.id, userId: participante.id, role: 'PARTICIPANT' });
    await setupCtx.close();

    const evento = await createEvent({
      tenantId: tenant.id,
      slug: `evento-e76-${RUN_ID}`,
      title: `Evento E76 ${RUN_ID}`,
      status: 'REGISTRATION_OPEN',
      startsAt: new Date(Date.now() + 3600_000),
      endsAt: new Date(Date.now() + 7200_000),
      registrationClosesAt: new Date(Date.now() + 7200_000),
    });

    // ── (a) Inscrição no evento sem bundle (**/_next/static/** abortado) ─────
    const partCtx = await browser.newContext();
    const partPage = await partCtx.newPage();
    await signIn(partPage, participante.email);
    await partPage.route('**/_next/static/**', (route) => route.abort());

    await partPage.goto(`/t/${tenant.slug}/eventos/${evento.slug}/inscricao`);
    await partPage.getByRole('checkbox', { name: /Autorizo o tratamento/i }).check();
    await partPage.getByRole('button', { name: /Confirmar inscrição no evento/i }).click();

    await expect
      .poll(
        async () =>
          asTenant(tenant.id, (tx) =>
            tx.registration.findFirst({
              where: { tenantId: tenant.id, eventId: evento.id, userId: participante.id },
              select: { status: true },
            }),
          ),
        { timeout: 25_000 },
      )
      .toMatchObject({ status: 'CONFIRMED' });
    await expect(partPage.getByTestId('event-registration-status')).toBeVisible({ timeout: 20_000 });
    await partCtx.close();

    // ── (b) Balcão de credenciamento sem bundle (**/_next/static/** abortado) ─
    const reg = await asTenant(tenant.id, (tx) =>
      tx.registration.findFirstOrThrow({
        where: { tenantId: tenant.id, eventId: evento.id, userId: participante.id },
        select: { id: true },
      }),
    );

    const staffCtx = await browser.newContext();
    const staffPage = await staffCtx.newPage();
    await signIn(staffPage, staff.email);
    await staffPage.route('**/_next/static/**', (route) => route.abort());

    await staffPage.goto(`/t/${tenant.slug}/credenciamento?evento=${evento.id}`);
    const row = staffPage.getByTestId(`queue-${reg.id}`);
    await expect(row).toBeVisible({ timeout: 20_000 });
    await row.getByTestId('checkin-button').click();

    await expect
      .poll(
        async () =>
          asTenant(tenant.id, (tx) =>
            tx.attendance.findFirst({
              where: { tenantId: tenant.id, registrationId: reg.id },
              select: { id: true },
            }),
          ),
        { timeout: 25_000 },
      )
      .not.toBeNull();
    await staffCtx.close();
  });
});
