import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

import { RUN_ID, cleanupRun, createTenant, e2eDb, grantRole, linkUser, signOut } from './helpers';
import { awardForEvent, grantCardForTrigger } from '../../src/lib/gamification/reward-engine';

const PASSWORD = 'senha-forte-e2e-2026';
const NOME_INTERNO = /\b[A-Z]{2,}(_[A-Z]+)+\b/;

/**
 * FASE 178 — no navegador de verdade:
 *  1. o organizador cria uma carta "uma por pessoa": o campo que não vale para o
 *     gatilho some (sem JavaScript de por meio — é CSS), a meta em branco é recusada
 *     com o motivo, e a prévia diz a regra;
 *  2. a pessoa lê duas vezes o QR do estande e fica com UMA cópia;
 *  3. a missão mostra 0/3 com o botão "ir fazer"; completa, o sino chama para o
 *     resgate; resgatada, a carta diz no verso de qual missão veio;
 *  4. o álbum e as conquistas não mostram nenhum nome interno (inglês de código).
 */
test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

async function criarConta(page: Page, rotulo: string): Promise<{ id: string; email: string }> {
  const email = `f178.${rotulo}.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;
  const cadastro = await page.request.post('/api/auth/sign-up/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { name: `${rotulo} F178 ${RUN_ID}`, email, password: PASSWORD },
  });
  expect(cadastro.ok()).toBe(true);
  const user = await e2eDb.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  return { id: user.id, email };
}

async function entrar(page: Page, email: string): Promise<void> {
  await signOut(page);
  const login = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email, password: PASSWORD },
  });
  expect(login.ok()).toBe(true);
}

test('FASE 178: carta uma por pessoa, missão 0/3 → sino → resgate, álbum sem nome interno', async ({ page }) => {
  test.setTimeout(180_000);

  const tenant = await createTenant({ label: 'f178-missoes', name: `Instituição F178 ${RUN_ID}` });
  const admin = await criarConta(page, 'admin');
  await linkUser({ tenantId: tenant.id, userId: admin.id, kind: 'MEMBER' });
  await grantRole({ tenantId: tenant.id, userId: admin.id, role: 'ADMIN' });
  const pessoa = await criarConta(page, 'pessoa');
  await linkUser({ tenantId: tenant.id, userId: pessoa.id, kind: 'PARTICIPANT' });
  await grantRole({ tenantId: tenant.id, userId: pessoa.id, role: 'PARTICIPANT' });

  // ── 1. O organizador cria a carta ─────────────────────────────────────────
  await entrar(page, admin.email);
  await page.goto(`/t/${tenant.slug}/administracao/cartas/nova`);
  const form = page.getByTestId('create-card');
  const slugDaCarta = `estande-${RUN_ID}`;
  await form.getByLabel('Identificador').fill(slugDaCarta);
  await form.getByLabel('Nome', { exact: true }).fill('Visitante do Estande');

  const gatilho = form.getByLabel('Gatilho');
  const meta = form.getByLabel('Meta de XP');
  await gatilho.selectOption('XP_THRESHOLD');
  await expect(meta).toBeVisible();
  await gatilho.selectOption('SPONSOR_QR');
  await expect(meta).toBeHidden();

  /** A meta em branco numa carta de meta de XP é recusada, com o motivo. */
  await gatilho.selectOption('XP_THRESHOLD');
  await form.getByTestId('admin-submit').click();
  await expect(page.getByTestId('create-card-feedback')).toContainText('Informe a meta de XP', { timeout: 30_000 });
  expect(await e2eDb.cardTemplate.count({ where: { tenantId: tenant.id, slug: slugDaCarta } })).toBe(0);

  await gatilho.selectOption('SPONSOR_QR');
  await form.getByTestId('card-advanced').locator('summary').click();
  const quem = form.getByLabel('Quem pode ganhar');
  const maximo = form.getByLabel('Máximo de cópias por pessoa');
  await quem.selectOption('UP_TO');
  await expect(maximo).toBeVisible();
  await quem.selectOption('ONCE');
  await expect(maximo).toBeHidden();
  await expect(page.getByTestId('card-preview-rules')).toHaveText('uma por pessoa');
  await expect(page.getByTestId('card-live-preview')).toContainText('Visitante do Estande');

  await form.getByTestId('admin-submit').click();
  await expect(page.getByTestId('create-card-feedback')).toContainText(/criada/i, { timeout: 30_000 });
  const carta = await e2eDb.cardTemplate.findFirstOrThrow({
    where: { tenantId: tenant.id, slug: slugDaCarta },
    select: { id: true, triggerCondition: true },
  });
  expect(carta.triggerCondition).toEqual({ perUser: 1 });

  // ── 2. Duas leituras do estande, uma cópia ────────────────────────────────
  for (let leitura = 0; leitura < 2; leitura += 1) {
    const resultado = await grantCardForTrigger({ tenantId: tenant.id, userId: pessoa.id, trigger: 'SPONSOR_QR' });
    expect(resultado.ok).toBe(true);
  }
  const copias = await e2eDb.userCard.aggregate({
    where: { tenantId: tenant.id, userId: pessoa.id, cardTemplateId: carta.id },
    _sum: { quantity: true },
  });
  expect(copias._sum.quantity).toBe(1);

  // ── 3. Missão 0/3 → sino → resgate ────────────────────────────────────────
  const premio = await e2eDb.cardTemplate.create({
    data: { tenantId: tenant.id, slug: `premio-${RUN_ID}`, name: 'Veterano', rarity: 'EPIC', trigger: 'MANUAL_GRANT' },
  });
  const missao = await e2eDb.taskDefinition.create({
    data: {
      tenantId: tenant.id,
      slug: `tres-chegadas-${RUN_ID}`,
      name: 'Três chegadas',
      kind: 'ONE_OFF',
      trigger: 'CHECKIN',
      target: { count: 3 },
      xpReward: 30,
      rewardCardTemplateId: premio.id,
    },
  });

  await entrar(page, pessoa.email);
  await page.goto(`/t/${tenant.slug}/conquistas`);
  const linha = page.getByTestId(`mission-${missao.id}`);
  await expect(linha).toContainText('0 de 3');
  await expect(page.getByTestId(`mission-reward-card-${missao.id}`)).toContainText('+ carta Veterano');
  await expect(page.getByTestId(`mission-destination-${missao.id}`)).toHaveAttribute('href', /\/meu-cracha/);

  for (let vez = 0; vez < 3; vez += 1) {
    const resultado = await awardForEvent({
      tenantId: tenant.id,
      userId: pessoa.id,
      source: 'CHECKIN',
      idempotencyKey: `f178-e2e:${tenant.id}:${pessoa.id}:${vez}`,
    });
    expect(resultado.ok).toBe(true);
  }

  await page.goto(`/t/${tenant.slug}/cartas`);
  /** A carta do estande ainda não foi vista: a revelação abre sobre o álbum, e Esc a fecha. */
  const revelacao = page.getByTestId('card-reveal');
  await expect(revelacao).toHaveAttribute('data-phase', 'revealed');
  await expect(revelacao).toContainText('Visitante do Estande');
  await page.keyboard.press('Escape');
  await expect(revelacao).toHaveCount(0);

  const sino = page.getByTestId('notification-bell-sidebar');
  await sino.click();
  const aviso = page.getByTestId('notification-bell-sidebar-panel').getByTestId('notification-item-mission');
  await expect(aviso).toContainText('Missão concluída: resgate “Três chegadas”');
  await aviso.click();

  await expect(page).toHaveURL(new RegExp(`/t/${tenant.slug}/conquistas#missoes$`));
  await expect(page.getByTestId('claimable-count')).toContainText('1 recompensa');
  await expect(page.getByTestId(`mission-destination-${missao.id}`)).toHaveCount(0);
  await linha.getByTestId('mission-claim').click();
  await expect(page.getByTestId(`mission-feedback-${missao.id}`)).toBeVisible({ timeout: 30_000 });

  await page.goto(`/t/${tenant.slug}/cartas/${premio.slug}`);
  await expect(page.locator('main')).toContainText('Prêmio da missão “Três chegadas”');

  // ── 4. Nenhum nome interno no álbum nem nas conquistas ────────────────────
  for (const caminho of ['/cartas', '/conquistas']) {
    await page.goto(`/t/${tenant.slug}${caminho}`);
    const texto = await page.locator('main').innerText();
    expect(texto, caminho).not.toMatch(NOME_INTERNO);
  }
});
