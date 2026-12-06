import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

import { RUN_ID, cleanupRun, createTenant, e2eDb, grantRole, linkUser, signOut } from './helpers';
import { sendParticipantMessage } from '../../src/lib/participants/message-service';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  A CAIXA DE ENTRADA COM MUITOS RECADOS
 *
 *  Doze recados: a lista mostra 10 por página, em linhas recolhidas (o não lido
 *  chega aberto), e os filtros (situação, busca) vivem na URL — funcionam sem
 *  JavaScript e a contagem de cada filtro bate com o que o clique entrega.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
const PASSWORD = 'Koveno#2026';

let tenantSlug: string;
let pessoa: { id: string; email: string };

async function signUpVia(api: import('@playwright/test').APIRequestContext, name: string) {
  const email = `caixa.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;
  const response = await api.post('/api/auth/sign-up/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { name, email, password: PASSWORD },
  });
  if (!response.ok()) throw new Error(`Falha ao cadastrar ${name}: HTTP ${response.status()}`);
  const user = await e2eDb.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  return { id: user.id, email };
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ playwright, baseURL }) => {
  const api = await playwright.request.newContext({ baseURL });
  try {
    const tenant = await createTenant({ label: `caixa-${RUN_ID}`, name: `Instituição da caixa ${RUN_ID}` });
    tenantSlug = tenant.slug;

    pessoa = await signUpVia(api, 'Pessoa da caixa');
    const equipe = await signUpVia(api, 'Equipe da caixa');
    await linkUser({ tenantId: tenant.id, userId: pessoa.id, kind: 'PARTICIPANT' });
    await grantRole({ tenantId: tenant.id, userId: pessoa.id, role: 'PARTICIPANT' });
    await linkUser({ tenantId: tenant.id, userId: equipe.id });
    await grantRole({ tenantId: tenant.id, userId: equipe.id, role: 'ADMIN' });

    for (let index = 1; index <= 12; index += 1) {
      const sent = await sendParticipantMessage({
        tenantId: tenant.id,
        tenantSlug,
        actorId: equipe.id,
        userIds: [pessoa.id],
        subject: index === 7 ? 'Retirada do kit de inscrição' : `Aviso número ${index}`,
        body: `Corpo do recado ${index}.`,
      });
      if (!sent.ok) throw new Error(sent.message);
    }
  } finally {
    await api.dispose();
  }
});

/**
 * FASE 182 (P0-9): este arquivo não limpava a própria instituição — 21 "Instituição
 * da caixa XXXX" públicas acumularam no diretório do banco de desenvolvimento.
 */
test.afterAll(async () => {
  await cleanupRun();
});

test('a caixa pagina, filtra e busca sem perder o que importa', async ({ page }) => {
  await signOut(page);
  const login = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email: pessoa.email, password: PASSWORD },
  });
  expect(login.ok()).toBe(true);

  await page.goto(`/t/${tenantSlug}/minhas-mensagens`);

  /** 10 por página, e o resto anunciado. */
  const list = page.getByTestId('inbox-list');
  await expect(list).toBeVisible({ timeout: 30_000 });
  await expect(list.locator(':scope > li')).toHaveCount(10);
  await expect(page.getByTestId('inbox-pagination')).toContainText('1–10 de 12');
  await expect(page.getByTestId('inbox-filter-nao-lidas')).toContainText('12');

  /** Só a não lida mais recente chega aberta — doze abertas refaziam a parede. */
  await expect(page.locator('[data-testid^="inbox-toggle-"][open]')).toHaveCount(1);

  await page.getByRole('link', { name: 'Mais antigas' }).click();
  await expect(page).toHaveURL(/pagina=2/);
  await expect(list.locator(':scope > li')).toHaveCount(2);

  /** A busca ignora acento e caixa: "inscricao" acha "inscrição". */
  await page.getByTestId('inbox-search').fill('INSCRICAO');
  await page.getByTestId('inbox-search').press('Enter');
  await expect(page).toHaveURL(/busca=INSCRICAO/);
  await expect(list.locator(':scope > li')).toHaveCount(1);
  await expect(list).toContainText('Retirada do kit de inscrição');
  await expect(page.getByTestId('inbox-pagination')).toHaveCount(0);

  /** Marcar como lida e filtrar: a lida sai de "Não lidas". */
  const recado = list.locator(':scope > li').first();
  await recado.getByRole('button', { name: 'Marcar como lida' }).click();
  await expect(recado.locator('[data-testid^="inbox-read-"]')).toBeVisible({ timeout: 20_000 });

  /**
   * O "lida" aparece ANTES da resposta do servidor (ADR-621), e navegar antes de a
   * Server Action gravar a cancelaria. Esperar "um POST" não serve: o sino também
   * faz POST e respondia primeiro. A prova é o banco.
   */
  await expect
    .poll(() => e2eDb.participantMessage.count({ where: { userId: pessoa.id, direction: 'OUTBOUND', readAt: null } }), {
      timeout: 20_000,
    })
    .toBe(11);

  await page.goto(`/t/${tenantSlug}/minhas-mensagens?filtro=nao-lidas`);
  await expect(page.getByTestId('inbox-filter-nao-lidas')).toContainText('11');
  await expect(page.getByTestId('inbox-list')).not.toContainText('Retirada do kit de inscrição');

  await page.goto(`/t/${tenantSlug}/minhas-mensagens?filtro=nao-lidas&busca=nada-assim`);
  await expect(page.getByTestId('inbox-filter-empty')).toBeVisible();

  /** "Marcar todas como lidas" zera a contagem de uma vez. */
  await page.goto(`/t/${tenantSlug}/minhas-mensagens`);
  await page.getByTestId('inbox-mark-all').click();
  await expect(page.getByTestId('inbox-filter-nao-lidas')).toContainText('0', { timeout: 20_000 });
  await expect(page.getByTestId('inbox-mark-all')).toHaveCount(0);
});
