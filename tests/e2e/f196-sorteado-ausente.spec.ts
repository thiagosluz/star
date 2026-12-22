/**
 * FASE 196 — o nome saiu e a pessoa não está na sala.
 *  1. com suplente, um clique passa o prêmio adiante e o telão ABERTO troca o nome sozinho;
 *  2. sem suplente, "Sortear outra pessoa" pede só a confirmação e repete o prêmio;
 *  3. a página pública e a auditoria contam o que houve, com o mesmo hash.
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
  const email = `f196.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;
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

test('FASE 196 — o sorteado não está presente: suplente assume, e sem suplente sai outra pessoa', async ({ page }) => {
  test.setTimeout(180_000);

  const tenant = await createTenant({ label: 'f196', name: `Instituição Sorteio F196 ${RUN_ID}` });
  const eventId = randomUUID();
  const activityId = randomUUID();
  const day = new Date('2026-09-17T13:00:00.000Z');

  await e2eDb.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true)`;
    await tx.event.create({
      data: {
        id: eventId,
        tenantId: tenant.id,
        slug: `evento-f196-${RUN_ID}`,
        title: `Congresso F196 ${RUN_ID}`,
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
        slug: 'minicurso-f196',
        title: 'Minicurso F196',
        type: 'MINI_COURSE',
        status: 'COMPLETED',
        modality: 'IN_PERSON',
        startsAt: day,
        endsAt: new Date(day.getTime() + 4 * 3_600_000),
        workloadMinutes: 240,
      },
    });
  });

  const admin = await createUser(page, tenant.id, 'Organizadora F196', 'ADMIN');
  const presentes: string[] = [];
  for (const nome of ['Aurora', 'Bento', 'Cecília']) {
    presentes.push((await createUser(page, tenant.id, `${nome} F196`, 'PARTICIPANT')).id);
  }

  await e2eDb.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true)`;
    for (const userId of presentes) {
      await tx.attendance.create({
        data: {
          id: randomUUID(),
          tenantId: tenant.id,
          eventId,
          activityId,
          userId,
          status: 'PRESENT',
          source: 'MANUAL_STAFF',
          checkedInAt: day,
          checkedOutAt: new Date(day.getTime() + 240 * 60_000),
          minutesAttended: 240,
        },
      });
    }
  });

  await signOut(page);
  const login = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email: admin.email, password: PASSWORD },
  });
  expect(login.ok()).toBe(true);

  const url = `/t/${tenant.slug}/administracao/eventos/${eventId}/sorteios`;
  await page.goto(url);

  // O formulário já pede suplentes; aqui um só, para a fila acabar no segundo ausente.
  await expect(page.getByTestId('raffle-alternates')).toHaveValue('2');
  await expect(page.getByTestId('raffle-live')).toHaveAttribute('data-eligible', '3', { timeout: 20_000 });
  await page.getByTestId('raffle-announce-NOW').check();
  await page.getByTestId('raffle-form').getByLabel('Título do sorteio').fill(`Brinde F196 ${RUN_ID}`);
  await page.getByTestId('raffle-alternates').fill('1');
  await page.getByTestId('draw-raffle-open').click();
  await page.getByTestId('draw-raffle').click();
  await expect(page.getByTestId('raffle-result')).toContainText(/vencedor/i, { timeout: 30_000 });

  const sorteio = await e2eDb.raffle.findFirstOrThrow({
    where: { tenantId: tenant.id },
    select: {
      id: true,
      rounds: { select: { resultHash: true } },
      winners: { orderBy: { position: 'asc' }, select: { id: true, user: { select: { name: true } } } },
    },
  });
  await e2eDb.raffle.update({ where: { id: sorteio.id }, data: { isPublic: true } });
  const [titular, suplente] = sorteio.winners;

  const publico = `/t/${tenant.slug}/eventos/evento-f196-${RUN_ID}/sorteios/${sorteio.id}`;
  const telao = await page.context().newPage();
  await telao.goto(`${publico}/palco`);
  await expect(telao.locator('[data-situation="WINNER"]')).toHaveCount(1);

  // ── 1. com suplente: um clique, e o telão troca sem roleta nem recarga ───────────
  await page.goto(url);
  await expect(page.getByTestId(`mark-absent-${suplente!.id}`)).toHaveCount(0);
  await page.getByTestId(`mark-absent-${titular!.id}`).click();
  await expect(page.getByTestId(`absent-feedback-${sorteio.id}`)).toContainText(
    `${suplente!.user!.name} assume o prêmio`,
  );
  await expect(page.getByTestId(`absent-${titular!.id}`)).toContainText('Organizadora F196');
  await expect(page.getByTestId(`position-${suplente!.id}`)).toContainText('assumiu o prêmio');

  await expect(telao.locator('[data-situation="CALLED"]')).toContainText('assume o prêmio', { timeout: 20_000 });
  await expect(telao.locator('[data-situation="ABSENT"]')).toContainText('não está presente');

  // ── 2. o suplente também não está: sai outra pessoa, com o mesmo prêmio ─────────
  await page.getByTestId(`mark-absent-${suplente!.id}`).click();
  await expect(page.getByTestId('open-prize-1')).toContainText('1 prêmio sem ninguém para receber');
  await page.getByTestId('replace-round-1-open').click();
  await page.getByTestId('replace-round-1').click();
  await expect(page.getByTestId(`replace-feedback-${sorteio.id}`)).toContainText('Rodada 2', { timeout: 30_000 });
  await expect(page.getByTestId('open-prize-1')).toHaveCount(0);

  const terceiro = await e2eDb.raffleWinner.findFirstOrThrow({
    where: { raffleId: sorteio.id, roundNumber: 2 },
    select: { id: true, user: { select: { name: true } } },
  });
  expect([titular!.user!.name, suplente!.user!.name]).not.toContain(terceiro.user!.name);
  await expect(page.getByTestId(`mark-absent-${terceiro.id}`)).toBeVisible();

  // ── 3. o público vê o que houve, e a prova é a mesma ────────────────────────────
  await page.goto(publico);
  await expect(page.locator('main')).toContainText('ausente');
  await page.goto(`${publico}/auditoria`);
  await expect(page.getByTestId('audit-absences-1')).toBeVisible();
  await expect(page.locator('main')).toContainText(sorteio.rounds[0]!.resultHash!);

  // No celular, com as ações novas na linha, nada rola para o lado.
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(url);
  await expect(page.getByTestId(`mark-absent-${terceiro.id}`)).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBeLessThanOrEqual(0);
});
