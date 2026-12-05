import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

import { RUN_ID, cleanupRun, createEvent, createTenant, e2eDb, grantRole, linkUser, openDetails, signOut } from './helpers';

const PASSWORD = 'senha-forte-e2e-2026';

/**
 * FASE 177 — no navegador de verdade, com a resposta do servidor SEGURADA:
 *  1. no quadro de demandas, Alt + ↓ troca a ordem na hora, o cartão fica marcado
 *     "salvando" enquanto a escrita está em voo, e o banco termina na mesma ordem;
 *  2. na caixa de entrada, a resposta entra na conversa "enviando…" antes de o
 *     servidor responder, e depois fica como resposta gravada.
 *
 * Segurar a resposta é o que distingue "otimista" de "rápido": sem o atraso, o teste
 * passaria também com a tela esperando o servidor.
 */
test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

/** Atrasa as Server Actions (POST na própria página) para a tela ser vista no meio. */
async function segurarAcoes(page: Page, ms: number): Promise<void> {
  await page.route('**/t/**', async (route) => {
    if (route.request().method() === 'POST' && route.request().headers()['next-action']) {
      await new Promise((resolve) => setTimeout(resolve, ms));
    }
    await route.continue();
  });
}

test('FASE 177: quadro e recados reagem antes da resposta do servidor', async ({ page }) => {
  test.setTimeout(120_000);

  const tenant = await createTenant({ label: 'f177-otimista', name: `Instituição F177 ${RUN_ID}` });
  const email = `f177.admin.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;
  const cadastro = await page.request.post('/api/auth/sign-up/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { name: `Admin F177 ${RUN_ID}`, email, password: PASSWORD },
  });
  expect(cadastro.ok()).toBe(true);
  const admin = await e2eDb.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  await linkUser({ tenantId: tenant.id, userId: admin.id, kind: 'MEMBER' });
  await grantRole({ tenantId: tenant.id, userId: admin.id, role: 'ADMIN' });

  const evento = await createEvent({ tenantId: tenant.id, slug: `f177-${RUN_ID}`, title: `Evento F177 ${RUN_ID}` });
  const quadro = await e2eDb.demandBoard.create({ data: { tenantId: tenant.id, eventId: evento.id } });
  const coluna = await e2eDb.demandColumn.create({
    data: { tenantId: tenant.id, boardId: quadro.id, name: 'A fazer', position: 0 },
  });
  await e2eDb.demandColumn.create({
    data: { tenantId: tenant.id, boardId: quadro.id, name: 'Feito', position: 1, isDone: true },
  });
  const titulos = ['Crachás', 'Coffee', 'Som'];
  const demandas = [];
  for (const [indice, titulo] of titulos.entries()) {
    demandas.push(
      await e2eDb.demand.create({
        data: {
          tenantId: tenant.id,
          boardId: quadro.id,
          eventId: evento.id,
          columnId: coluna.id,
          title: `${titulo} ${RUN_ID}`,
          position: (indice + 1) * 10,
        },
      }),
    );
  }

  await signOut(page);
  const login = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email, password: PASSWORD },
  });
  expect(login.ok()).toBe(true);

  // ── 1. Quadro ─────────────────────────────────────────────────────────────
  await page.goto(`/t/${tenant.slug}/administracao/eventos/${evento.id}/demandas`);
  const colunaNaTela = page.getByTestId(`demand-column-${coluna.id}`);
  const ordem = () => colunaNaTela.getByRole('article').evaluateAll((cards) => cards.map((card) => card.getAttribute('data-demand-title')));
  await expect.poll(ordem).toEqual(titulos.map((titulo) => `${titulo} ${RUN_ID}`));

  await segurarAcoes(page, 1_500);
  const primeiro = page.getByTestId(`demand-card-${demandas[0]!.id}`);
  await primeiro.focus();
  await page.keyboard.press('Alt+ArrowDown');

  /** Antes da resposta: a ordem já mudou e o cartão diz que está salvando. */
  await expect.poll(ordem, { timeout: 1_000 }).toEqual([`Coffee ${RUN_ID}`, `Crachás ${RUN_ID}`, `Som ${RUN_ID}`]);
  await expect(primeiro).toHaveAttribute('data-pending', 'true');

  /** Depois: o servidor confirma, a marca sai, e o banco tem a mesma ordem. */
  await expect(primeiro).not.toHaveAttribute('data-pending', 'true', { timeout: 15_000 });
  await expect(page.getByTestId('demand-board-announce')).toContainText('2ª');
  const noBanco = await e2eDb.demand.findMany({
    where: { columnId: coluna.id },
    orderBy: [{ position: 'asc' }, { id: 'asc' }],
    select: { title: true },
  });
  expect(noBanco.map((demanda) => demanda.title)).toEqual([`Coffee ${RUN_ID}`, `Crachás ${RUN_ID}`, `Som ${RUN_ID}`]);

  // ── 2. Recados ────────────────────────────────────────────────────────────
  const recado = await e2eDb.participantMessage.create({
    data: {
      tenantId: tenant.id,
      userId: admin.id,
      eventId: evento.id,
      subject: 'Retirada do kit',
      body: 'Você já retirou o kit?',
      dedupeKey: `f177-recado-${RUN_ID}`,
    },
  });

  await page.goto(`/t/${tenant.slug}/minhas-mensagens`);
  await openDetails(page, `inbox-reply-toggle-${recado.id}`);
  await page.getByTestId(`inbox-reply-body-${recado.id}`).fill('Retirei na terça.');
  await page.getByTestId(`inbox-reply-submit-${recado.id}`).click();

  const pendente = page.getByTestId(`inbox-reply-pending-${recado.id}`);
  await expect(pendente).toBeVisible({ timeout: 1_000 });
  await expect(pendente).toContainText('Você · enviando…');

  await expect(page.getByTestId(`inbox-reply-result-${recado.id}`)).toContainText(/enviada/i, { timeout: 15_000 });
  await expect(pendente).toHaveCount(0);
  await expect(page.getByTestId(`inbox-thread-${recado.id}`)).toContainText('Retirei na terça.');
  expect(await e2eDb.participantMessage.count({ where: { parentId: recado.id } })).toBe(1);
});
