import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

import { RUN_ID, cleanupRun, createEvent, createTenant, e2eDb, grantRole, linkUser, signOut } from './helpers';
import { awardForEvent, grantCardForTrigger } from '../../src/lib/gamification/reward-engine';

const PASSWORD = 'senha-forte-e2e-2026';

/**
 * FASE 180 — no navegador de verdade:
 *  1. o álbum mostra a coleção do evento com o que falta; a última carta entrega a
 *     carta-bônus e a coleção aparece completa;
 *  2. na página da carta, 3 repetidas viram XP pelo botão (sem JavaScript especial:
 *     é um formulário), a carta sobe para "Nv. 2" e o botão some com 1 cópia;
 *  3. a segunda missão da sequência aparece travada em Conquistas e destrava depois
 *     que a primeira termina; o organizador vê "depois de" no cockpit.
 */
test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

async function criarConta(page: Page, rotulo: string): Promise<{ id: string; email: string }> {
  const email = `f180.${rotulo}.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;
  const cadastro = await page.request.post('/api/auth/sign-up/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { name: `${rotulo} F180 ${RUN_ID}`, email, password: PASSWORD },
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

test('FASE 180: coleção com bônus → troca de repetidas com nível → missão em sequência', async ({ page }) => {
  test.setTimeout(180_000);

  const tenant = await createTenant({ label: 'f180-colecao', name: `Instituição F180 ${RUN_ID}` });
  const admin = await criarConta(page, 'admin');
  await linkUser({ tenantId: tenant.id, userId: admin.id, kind: 'MEMBER' });
  await grantRole({ tenantId: tenant.id, userId: admin.id, role: 'ADMIN' });
  const pessoa = await criarConta(page, 'pessoa');
  await linkUser({ tenantId: tenant.id, userId: pessoa.id, kind: 'PARTICIPANT' });
  await grantRole({ tenantId: tenant.id, userId: pessoa.id, role: 'PARTICIPANT' });
  const evento = await createEvent({ tenantId: tenant.id, slug: `congresso-${RUN_ID}`, title: `Congresso F180 ${RUN_ID}` });

  const carta = async (slug: string, name: string, trigger: 'MANUAL_GRANT' | 'COLLECTION_COMPLETE' = 'MANUAL_GRANT') => {
    const id = randomUUID();
    await e2eDb.cardTemplate.create({
      data: { id, tenantId: tenant.id, slug: `${slug}-${RUN_ID}`, name, rarity: 'RARE', trigger, eventId: evento.id },
    });
    return { id, slug: `${slug}-${RUN_ID}` };
  };
  const abertura = await carta('abertura', 'Abertura do Congresso');
  const plenaria = await carta('plenaria', 'Plenária Final');
  await carta('colecionador', 'Colecionador F180', 'COLLECTION_COMPLETE');
  const dar = async (templateId: string) => {
    const result = await grantCardForTrigger({
      tenantId: tenant.id,
      userId: pessoa.id,
      trigger: 'MANUAL_GRANT',
      templateId,
      eventId: evento.id,
      random: () => 0.999,
    });
    expect(result.ok).toBe(true);
  };

  /** Perfil de XP: a troca credita sobre ele. */
  expect(
    (await awardForEvent({ tenantId: tenant.id, userId: pessoa.id, source: 'REFERRAL', idempotencyKey: `f180-e2e:perfil:${pessoa.id}` })).ok,
  ).toBe(true);
  for (let i = 0; i < 4; i += 1) await dar(abertura.id);

  // ── 1. A coleção no álbum ─────────────────────────────────────────────────
  await entrar(page, pessoa.email);
  await page.goto(`/t/${tenant.slug}/cartas`);
  /** A carta ainda não foi vista: a revelação abre sobre o álbum, e Esc a fecha. */
  const revelacao = page.getByTestId('card-reveal');
  await expect(revelacao).toHaveAttribute('data-phase', 'revealed');
  await expect(revelacao).toContainText('Abertura do Congresso');
  await page.keyboard.press('Escape');
  await expect(revelacao).toHaveCount(0);

  const colecao = page.getByTestId(`album-collection-${evento.id}`);
  await expect(colecao.getByTestId('collection-count')).toHaveText('1 de 2');
  await expect(colecao.getByTestId('collection-missing')).toContainText('Colecionador F180');
  await expect(colecao.getByTestId('collection-missing')).toContainText('Falta 1: Plenária Final');
  await expect(page.getByTestId(`album-card-tradable-${abertura.slug}`)).toBeVisible();

  /**
   * O painel do sino transborda da barra lateral sobre o álbum. Sem `z-30` na barra
   * (`sticky` cria contexto de empilhamento), a carta 3D — que tem `transform` —
   * pintava POR CIMA das notificações. Confere quem está no ponto onde os dois se
   * sobrepõem, não só se o painel é "visível".
   */
  await page.setViewportSize({ width: 1280, height: 900 });
  /** A carta no alto da tela, sob o painel — a barra lateral é `sticky` e o sino fica. */
  await page.getByTestId(`album-card-link-${abertura.slug}`).evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await page.getByTestId('notification-bell-sidebar').click();
  const painel = page.getByTestId('notification-bell-sidebar-panel');
  await expect(painel).toBeVisible();
  const caixaPainel = (await painel.boundingBox())!;
  const caixaCarta = (await page.getByTestId(`album-card-link-${abertura.slug}`).boundingBox())!;
  const x = Math.max(caixaPainel.x, caixaCarta.x) + 5;
  const y = Math.max(caixaPainel.y, caixaCarta.y) + 5;
  expect(x).toBeLessThan(caixaPainel.x + caixaPainel.width);
  expect(y).toBeLessThan(caixaPainel.y + caixaPainel.height);
  const noTopo = await page.evaluate(
    ([px, py]) => Boolean(document.elementFromPoint(px!, py!)?.closest('[data-testid="notification-bell-sidebar-panel"]')),
    [x, y],
  );
  expect(noTopo).toBe(true);
  await page.keyboard.press('Escape');

  await dar(plenaria.id);
  await page.reload();
  await expect(colecao.getByTestId('collection-done')).toContainText('você ganhou Colecionador F180');

  // ── 2. A troca na página da carta ─────────────────────────────────────────
  await page.goto(`/t/${tenant.slug}/cartas/${abertura.slug}`);
  const troca = page.getByTestId('card-trade');
  await expect(troca.getByTestId('card-level')).toHaveText('Nv. 1');
  await troca.getByTestId('trade-for-xp').click();
  await expect(troca.getByTestId('trade-feedback')).toHaveText(
    '3 cópias de “Abertura do Congresso” viraram 30 XP. A carta subiu para o nível 2.',
    { timeout: 30_000 },
  );
  await page.reload();
  await expect(page.getByTestId('card-level-tag')).toHaveText('Nv. 2');
  await expect(page.getByTestId('card-trade').getByTestId('trade-missing')).toHaveText('Faltam 3 repetidas para trocar');
  const ledger = await e2eDb.xpTransaction.findMany({
    where: { tenantId: tenant.id, userId: pessoa.id, source: 'CARD_TRADE' },
    select: { amount: true, eventId: true },
  });
  expect(ledger).toEqual([{ amount: 30, eventId: null }]);

  // ── 3. A sequência de missões ─────────────────────────────────────────────
  const primeira = randomUUID();
  const segunda = randomUUID();
  await e2eDb.taskDefinition.create({
    data: { id: primeira, tenantId: tenant.id, slug: `primeira-${RUN_ID}`, name: 'Primeira presença', kind: 'ONE_OFF', trigger: 'CHECKIN', target: { count: 1 }, xpReward: 10 },
  });
  await e2eDb.taskDefinition.create({
    data: {
      id: segunda,
      tenantId: tenant.id,
      slug: `segunda-${RUN_ID}`,
      name: 'Segunda presença',
      kind: 'ONE_OFF',
      trigger: 'CHECKIN',
      target: { count: 1 },
      xpReward: 10,
      displayOrder: 1,
      prerequisiteTaskId: primeira,
    },
  });

  await page.goto(`/t/${tenant.slug}/conquistas`);
  await expect(page.getByTestId(`mission-locked-${segunda}`)).toHaveText('Libera ao concluir “Primeira presença”');

  expect(
    (await awardForEvent({ tenantId: tenant.id, userId: pessoa.id, source: 'CHECKIN', eventId: evento.id, idempotencyKey: `f180-e2e:checkin:${pessoa.id}` })).ok,
  ).toBe(true);
  await page.reload();
  await expect(page.getByTestId(`mission-${segunda}`)).not.toHaveAttribute('data-locked', 'true');
  await expect(page.getByTestId(`mission-${primeira}`)).toHaveAttribute('data-status', 'COMPLETED');

  await entrar(page, admin.email);
  await page.goto(`/t/${tenant.slug}/administracao/missoes`);
  await expect(page.getByTestId(`admin-mission-summary-${segunda}`)).toContainText('depois de “Primeira presença”');
  await page.goto(`/t/${tenant.slug}/administracao/missoes/${segunda}/editar`);
  await expect(page.getByLabel(/Libera depois de/)).toHaveValue(primeira);
});
