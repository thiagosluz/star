import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

import { RUN_ID, cleanupRun, createTenant, e2eDb, grantRole, linkUser, signOut } from './helpers';
import { awardForEvent } from '../../src/lib/gamification/reward-engine';

const PASSWORD = 'senha-forte-e2e-2026';

/**
 * FASE 194 — "Minhas conquistas" responde "o que eu faço agora?".
 *
 * O percurso prova no navegador o que o domínio decide: missões em grupos pela
 * situação, a missão de parecer só para quem revisa, a sua posição fora do topo do
 * ranking e o extrato completo, por página, a partir do aviso "Ver extrato completo".
 */
test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

async function criarConta(page: Page, rotulo: string): Promise<{ id: string; email: string }> {
  const email = `f194.${rotulo}.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;
  const cadastro = await page.request.post('/api/auth/sign-up/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { name: `${rotulo} F194 ${RUN_ID}`, email, password: PASSWORD },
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

test('FASE 194: missões em grupos, missão de revisor só para quem revisa, sua posição e o extrato completo', async ({
  page,
}) => {
  test.setTimeout(180_000);

  const tenant = await createTenant({ label: 'f194-conquistas', name: `Instituição F194 ${RUN_ID}` });
  const pessoa = await criarConta(page, 'pessoa');
  await linkUser({ tenantId: tenant.id, userId: pessoa.id, kind: 'PARTICIPANT' });
  await grantRole({ tenantId: tenant.id, userId: pessoa.id, role: 'PARTICIPANT' });
  const revisora = await criarConta(page, 'revisora');
  await linkUser({ tenantId: tenant.id, userId: revisora.id, kind: 'MEMBER' });
  /** Quem revisa também participa: o papel de revisor sozinho não abre "Minhas conquistas". */
  await grantRole({ tenantId: tenant.id, userId: revisora.id, role: 'PARTICIPANT' });
  await grantRole({ tenantId: tenant.id, userId: revisora.id, role: 'REVIEWER' });

  const missao = async (slug: string, trigger: 'CHECKIN' | 'REVIEW_COMPLETED', name: string) => {
    const id = randomUUID();
    await e2eDb.taskDefinition.create({
      data: { id, tenantId: tenant.id, slug: `${slug}-${RUN_ID}`, name, kind: 'ONE_OFF', trigger, target: { count: 2 }, xpReward: 40, metadata: {} },
    });
    return id;
  };
  const credenciamento = await missao('chegada', 'CHECKIN', 'Chegada dupla');
  const pareceres = await missao('pareceres', 'REVIEW_COMPLETED', 'Revisor dedicado');

  /** 26 lançamentos: o extrato da tela mostra 10 e o completo tem duas páginas de 25. */
  for (let index = 0; index < 26; index += 1) {
    const resultado = await awardForEvent({
      tenantId: tenant.id,
      userId: pessoa.id,
      source: 'BONUS',
      amount: 1,
      reason: `Bônus ${index + 1}`,
      idempotencyKey: `f194-e2e:${tenant.id}:${index}`,
    });
    expect(resultado.ok).toBe(true);
  }

  /** Nove pessoas à frente: a pessoa fica em 10º, fora das 8 do ranking. */
  for (let index = 0; index < 9; index += 1) {
    const id = randomUUID();
    await e2eDb.user.create({
      data: { id, name: `Na frente ${index} ${RUN_ID}`, email: `f194.frente.${index}.${RUN_ID}@example.test`, emailVerified: true },
    });
    await linkUser({ tenantId: tenant.id, userId: id, kind: 'PARTICIPANT' });
    await awardForEvent({
      tenantId: tenant.id,
      userId: id,
      source: 'BONUS',
      amount: 500 + index,
      reason: 'à frente',
      idempotencyKey: `f194-e2e:${tenant.id}:frente:${index}`,
    });
  }

  // ── 1. O participante ──────────────────────────────────────────────────────
  await entrar(page, pessoa.email);
  await page.goto(`/t/${tenant.slug}/conquistas`);

  await expect(page.getByTestId(`mission-${credenciamento}`)).toBeVisible();
  await expect(page.getByTestId(`mission-${credenciamento}`)).toContainText('Faça 2 credenciamentos');
  await expect(page.getByTestId(`mission-${pareceres}`)).toHaveCount(0);

  await expect(page.getByTestId('leaderboard-self')).toContainText('10º');
  await expect(page.getByTestId('leaderboard-self')).toContainText('26 XP');

  const todos = page.getByTestId('xp-history-all');
  await expect(todos).toContainText('26 lançamentos');
  await todos.click();
  await expect(page).toHaveURL(new RegExp(`/t/${tenant.slug}/conquistas/extrato$`));
  await expect(page.getByTestId('xp-history-full').locator('li')).toHaveCount(25);
  await expect(page.getByTestId('xp-history-pagination')).toContainText('Página 1 de 2');
  await page.getByTestId('xp-history-next').click();
  await expect(page.getByTestId('xp-history-pagination')).toContainText('Página 2 de 2');
  await expect(page.getByTestId('xp-history-full').locator('li')).toHaveCount(1);
  await expect(page.getByTestId('xp-history-full')).toContainText('Bônus 1');

  // ── 2. Quem revisa vê a missão de parecer ─────────────────────────────────
  await entrar(page, revisora.email);
  await page.goto(`/t/${tenant.slug}/conquistas`);
  await expect(page.getByTestId(`mission-${pareceres}`)).toBeVisible();
  await expect(page.getByTestId(`mission-destination-${pareceres}`)).toHaveText(/Ver meus pareceres/);
});
