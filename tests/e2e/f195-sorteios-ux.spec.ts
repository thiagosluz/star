/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  FASE 195 — a tela de sorteios responde "o que eu faço agora?"
 * ═══════════════════════════════════════════════════════════════════════════════
 *  1. Evento sem sorteio: o formulário nasce aberto, o anúncio começa no telão e o
 *     botão "Sortear agora" nem aparece até a pessoa escolher "Aqui, agora";
 *  2. apurar pede confirmação, e "Voltar" não apura nada (o banco prova);
 *  3. com sorteio, o formulário fica recolhido, o telão mora no cartão e a prova
 *     técnica fica recolhida; o quadro "como conferir" não se parte em colunas;
 *  4. no celular, com o prêmio já entregue, nada rola para o lado.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';

import { RUN_ID, cleanupRun, createTenant, e2eDb, grantRole, linkUser, signOut } from './helpers';

const PASSWORD = 'senha-forte-e2e-2026';

test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

async function createUser(
  page: import('@playwright/test').Page,
  tenantId: string,
  name: string,
  role: 'ADMIN' | 'PARTICIPANT',
): Promise<{ id: string; email: string }> {
  const email = `f195.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;
  const response = await page.request.post('/api/auth/sign-up/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { name, email, password: PASSWORD },
  });
  if (!response.ok()) throw new Error(`Falha ao cadastrar ${name}: HTTP ${response.status()}`);

  const user = await e2eDb.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  await linkUser({ tenantId, userId: user.id });
  await grantRole({ tenantId, userId: user.id, role });
  return { id: user.id, email };
}

test('FASE 195 — confirmar antes de apurar, um cartão por sorteio e nada rolando para o lado', async ({ page }) => {
  test.setTimeout(180_000);

  const tenant = await createTenant({ label: 'f195', name: `Instituição Sorteio F195 ${RUN_ID}` });
  const eventId = randomUUID();
  const activityId = randomUUID();
  const day = new Date('2026-09-17T13:00:00.000Z');

  await e2eDb.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true)`;
    await tx.event.create({
      data: {
        id: eventId,
        tenantId: tenant.id,
        slug: `evento-f195-${RUN_ID}`,
        title: `Congresso F195 ${RUN_ID}`,
        status: 'IN_PROGRESS',
        modality: 'IN_PERSON',
        startsAt: new Date('2026-09-17T12:00:00.000Z'),
        endsAt: new Date('2026-09-20T12:00:00.000Z'),
        timezone: 'America/Bahia',
        capacity: null,
        confirmedCount: 0,
      },
    });
    await tx.activity.create({
      data: {
        id: activityId,
        tenantId: tenant.id,
        eventId,
        slug: 'minicurso-f195',
        title: 'Minicurso F195',
        type: 'MINI_COURSE',
        status: 'COMPLETED',
        modality: 'IN_PERSON',
        startsAt: day,
        endsAt: new Date(day.getTime() + 4 * 3_600_000),
        workloadMinutes: 240,
      },
    });
  });

  const admin = await createUser(page, tenant.id, 'Organizadora F195', 'ADMIN');
  const pessoa = await createUser(page, tenant.id, 'Participante Com Um Nome Bem Comprido F195', 'PARTICIPANT');

  await e2eDb.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true)`;
    await tx.attendance.create({
      data: {
        id: randomUUID(),
        tenantId: tenant.id,
        eventId,
        activityId,
        userId: pessoa.id,
        status: 'PRESENT',
        source: 'MANUAL_STAFF',
        checkedInAt: day,
        checkedOutAt: new Date(day.getTime() + 240 * 60_000),
        minutesAttended: 240,
      },
    });
  });

  await signOut(page);
  const login = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email: admin.email, password: PASSWORD },
  });
  expect(login.ok()).toBe(true);

  const url = `/t/${tenant.slug}/administracao/eventos/${eventId}/sorteios`;
  await page.goto(url);

  // ── 1. sem sorteio: formulário aberto, anúncio no telão, sem filtro ─────────────
  await expect(page.getByTestId('raffle-new')).toHaveAttribute('open', '');
  await expect(page.getByTestId('raffle-announce-STAGE')).toBeChecked();
  await expect(page.getByTestId('create-raffle-for-stage')).toBeVisible();
  await expect(page.getByTestId('draw-raffle-open')).toHaveCount(0);
  await expect(page.getByTestId('raffle-filter')).toHaveCount(0);

  // ── 2. "Aqui, agora": o resumo repete o que vai acontecer, e "Voltar" não apura ─
  await page.getByTestId('raffle-live').waitFor();
  await expect(page.getByTestId('raffle-live')).toHaveAttribute('data-eligible', '1', { timeout: 20_000 });
  await page.getByTestId('raffle-announce-NOW').check();
  await page.getByTestId('raffle-form').getByLabel('Título do sorteio').fill(`Brindes F195 ${RUN_ID}`);
  await page.getByTestId('draw-raffle-open').click();

  const confirmacao = page.getByTestId('draw-raffle-confirm');
  await expect(confirmacao).toContainText('Sortear 1 vencedor e 2 suplentes entre 1 elegível');
  await expect(confirmacao).toContainText('não pode ser refeito');

  await confirmacao.getByRole('button', { name: 'Voltar' }).click();
  await expect(confirmacao).not.toHaveAttribute('open', '');
  expect(await e2eDb.raffle.count({ where: { tenantId: tenant.id } })).toBe(0);

  await page.getByTestId('draw-raffle-open').click();
  await page.getByTestId('draw-raffle').click();
  await expect(page.getByTestId('raffle-result')).toContainText(/vencedor/i, { timeout: 30_000 });

  const sorteio = await e2eDb.raffle.findFirstOrThrow({
    where: { tenantId: tenant.id },
    select: { id: true, status: true },
  });
  expect(sorteio.status).toBe('DRAWN');

  // ── 3. com sorteio: formulário recolhido, telão no cartão, prova recolhida ──────
  await page.goto(url);
  await expect(page.getByTestId('raffle-new')).not.toHaveAttribute('open', '');

  const cartao = page.getByTestId(`raffle-${sorteio.id}`);
  await expect(cartao).toContainText('Apurado');
  await expect(cartao.getByTestId(`stage-link-${sorteio.id}`)).toBeAttached();
  await expect(page.getByTestId('stage-links')).toHaveCount(0);
  await expect(cartao.getByTestId(`technical-${sorteio.id}`)).not.toHaveAttribute('open', '');
  await expect(cartao.getByTestId(`seed-proof-${sorteio.id}`)).toBeHidden();

  // O quadro "como conferir" é um parágrafo só — o `flex` antigo partia a frase em três.
  const explicacao = page.getByTestId('raffle-audit-explainer');
  await explicacao.locator(':scope > summary').click();
  const paragrafo = explicacao.locator('p', { hasText: 'é publicado' });
  await expect(paragrafo).toContainText('O compromisso da semente é publicado na criação do sorteio');
  expect(await paragrafo.evaluate((el) => getComputedStyle(el).display)).toBe('block');

  // ── 4. no celular, com o prêmio entregue, nada rola para o lado ─────────────────
  await e2eDb.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true)`;
    await tx.raffleWinner.updateMany({
      where: { raffleId: sorteio.id },
      data: { deliveredAt: new Date(), deliveredById: admin.id },
    });
  });

  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(url);
  await expect(cartao).toContainText(/entregue/);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBeLessThanOrEqual(0);
});
