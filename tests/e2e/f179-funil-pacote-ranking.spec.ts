import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

import { RUN_ID, cleanupRun, createEvent, createTenant, e2eDb, grantRole, linkUser, signOut } from './helpers';
import { awardForEvent } from '../../src/lib/gamification/reward-engine';

const PASSWORD = 'senha-forte-e2e-2026';

/**
 * FASE 179 — no navegador de verdade:
 *  1. a tela vazia de Missões oferece o pacote; aplicado, as missões aparecem, e
 *     aplicar de novo diz que não havia nada novo;
 *  2. a missão-marco do pacote se resgata sozinha; a outra, concluída, chama no
 *     TOPO do painel e leva a Conquistas;
 *  3. o funil mostra a pessoa que começou, concluiu e ainda não resgatou;
 *  4. o ranking do evento aparece como aba, com o XP só daquele evento.
 */
test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

async function criarConta(page: Page, rotulo: string): Promise<{ id: string; email: string }> {
  const email = `f179.${rotulo}.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;
  const cadastro = await page.request.post('/api/auth/sign-up/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { name: `${rotulo} F179 ${RUN_ID}`, email, password: PASSWORD },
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

test('FASE 179: pacote pronto → resgate automático e lembrete → funil → ranking do evento', async ({ page }) => {
  test.setTimeout(180_000);

  const tenant = await createTenant({ label: 'f179-pacote', name: `Instituição F179 ${RUN_ID}` });
  const admin = await criarConta(page, 'admin');
  await linkUser({ tenantId: tenant.id, userId: admin.id, kind: 'MEMBER' });
  await grantRole({ tenantId: tenant.id, userId: admin.id, role: 'ADMIN' });
  const pessoa = await criarConta(page, 'pessoa');
  await linkUser({ tenantId: tenant.id, userId: pessoa.id, kind: 'PARTICIPANT' });
  await grantRole({ tenantId: tenant.id, userId: pessoa.id, role: 'PARTICIPANT' });

  // ── 1. O pacote na tela vazia ─────────────────────────────────────────────
  await entrar(page, admin.email);
  await page.goto(`/t/${tenant.slug}/administracao/missoes`);
  await expect(page.getByTestId('missions-empty')).toBeVisible();
  const secao = page.getByTestId('gamification-pack-section');
  await expect(secao).toHaveAttribute('open', '');
  const form = page.getByTestId('apply-gamification-pack');
  await form.getByLabel('Pacote').selectOption('WORKSHOP');
  await form.getByTestId('admin-submit').click();
  await expect(page.getByTestId('apply-gamification-pack-feedback')).toContainText(
    'Pacote Workshop rápido aplicado: 2 cartas e 4 missões criadas.',
    { timeout: 30_000 },
  );

  await page.goto(`/t/${tenant.slug}/administracao/missoes`);
  await expect(page.getByTestId('admin-mission-list')).toContainText('Do começo ao fim');
  await expect(page.getByTestId('gamification-pack-section')).not.toHaveAttribute('open', '');

  await page.getByTestId('gamification-pack-section').locator('summary').click();
  await page.getByTestId('apply-gamification-pack').getByLabel('Pacote').selectOption('WORKSHOP');
  await page.getByTestId('apply-gamification-pack').getByTestId('admin-submit').click();
  await expect(page.getByTestId('apply-gamification-pack-feedback')).toContainText('nada novo a criar', {
    timeout: 30_000,
  });

  // ── 2. Marco resgatado sozinho; o resto chama no topo do painel ───────────
  const evento = await createEvent({ tenantId: tenant.id, slug: `congresso-${RUN_ID}`, title: `Congresso F179 ${RUN_ID}` });
  for (const [source, chave] of [
    ['REGISTRATION_CONFIRMED', 'inscricao'],
    ['ACTIVITY_ATTENDANCE', 'atividade'],
  ] as const) {
    const resultado = await awardForEvent({
      tenantId: tenant.id,
      userId: pessoa.id,
      source,
      eventId: evento.id,
      idempotencyKey: `f179-e2e:${tenant.id}:${pessoa.id}:${chave}`,
    });
    expect(resultado.ok).toBe(true);
  }

  const marco = await e2eDb.userTaskProgress.findFirstOrThrow({
    where: { tenantId: tenant.id, userId: pessoa.id, taskDefinition: { slug: 'inscricao-confirmada' } },
    select: { status: true },
  });
  expect(marco.status).toBe('CLAIMED');

  await entrar(page, pessoa.email);
  await page.goto(`/t/${tenant.slug}/dashboard`);
  const lembrete = page.getByTestId('claim-reminder');
  await expect(lembrete).toContainText('1 missão pronta para resgatar');
  await lembrete.getByRole('link', { name: 'Resgatar agora' }).click();
  await expect(page).toHaveURL(new RegExp(`/t/${tenant.slug}/conquistas#missoes$`));
  await expect(page.getByTestId('claimable-count')).toContainText('1 recompensa');

  // ── 4. O ranking do evento, como aba ──────────────────────────────────────
  await page.getByTestId(`ranking-tab-${evento.id}`).click();
  await expect(page).toHaveURL(new RegExp(`ranking=${evento.id}`));
  await expect(page.locator('#ranking')).toHaveText(`Ranking de Congresso F179 ${RUN_ID}`);
  /**
   * A inscrição e a presença deste evento. O resgate do marco NÃO entra: a missão do
   * pacote é da instituição (sem evento), e o XP do resgate é de onde a missão é.
   */
  const xpDoEvento = await e2eDb.xpTransaction.aggregate({
    where: { tenantId: tenant.id, userId: pessoa.id, eventId: evento.id },
    _sum: { amount: true },
  });
  await expect(page.getByTestId('leaderboard-1')).toContainText(
    (xpDoEvento._sum.amount ?? 0).toLocaleString('pt-BR'),
  );

  // ── 3. O funil, do lado do organizador ────────────────────────────────────
  await entrar(page, admin.email);
  await page.goto(`/t/${tenant.slug}/administracao/missoes`);
  await page.getByTestId('missions-engagement-link').click();
  const missao = await e2eDb.taskDefinition.findFirstOrThrow({
    where: { tenantId: tenant.id, slug: 'do-comeco-ao-fim' },
    select: { id: true },
  });
  const funil = page.getByTestId(`engagement-funnel-${missao.id}`);
  await expect(funil.getByTestId('funnel-started')).toHaveText('1');
  await expect(funil.getByTestId('funnel-completed')).toHaveText('1');
  await expect(funil.getByTestId('funnel-claimed')).toHaveText('0');
  await expect(funil.getByTestId('funnel-claim-rate')).toHaveText('0% de quem concluiu');
});
