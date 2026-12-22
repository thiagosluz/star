/**
 * E2E — FASE 197: o quadro de demandas mostra primeiro o que se usa.
 *
 *  1. o atalho filtra exatamente o que conta, mantém a vista, e "Limpar" não tira do Gantt;
 *  2. criar com duas pessoas, e na ficha mudar de coluna e de responsáveis;
 *  3. as colunas têm página própria, e a que tem demanda não oferece exclusão;
 *  4. o Gantt e o calendário abrem em hoje e nomeiam a atrasada que ficou para trás —
 *     no celular o calendário é uma lista;
 *  5. sem JavaScript, atalho, filtro e criação continuam funcionando.
 */
import { randomUUID } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';

import { RUN_ID, cleanupRun, createEvent, createTenant, e2eDb, grantRole, linkUser, signOut } from './helpers';
import { createDemand } from '../../src/lib/events/demand-service';
import { addDaysToDayKey, dueAtFromDay, localDayKey } from '../../src/domain/events/demand-rules';

const PASSWORD = 'Koveno#2026';
const FUSO = 'America/Bahia';
const hoje = localDayKey(new Date(), FUSO);

let tenantId: string;
let slug: string;
let eventId: string;
let atrasadaId: string;
let hojeId: string;
let admin: { id: string; email: string; name: string };
let ana: { id: string; email: string; name: string };

const quadro = () => `/t/${slug}/administracao/eventos/${eventId}/demandas`;

test.beforeAll(async ({ playwright, baseURL }) => {
  const api = await playwright.request.newContext({ baseURL });
  try {
    const tenant = await createTenant({ label: `f197-${RUN_ID}`, name: `Instituição F197 ${RUN_ID}` });
    tenantId = tenant.id;
    slug = tenant.slug;
    eventId = (await createEvent({ tenantId, slug: `ev-f197-${RUN_ID}`, title: `Evento F197 ${RUN_ID}`, status: 'REGISTRATION_OPEN', capacity: 50 })).id;

    const pessoa = async (name: string) => {
      const email = `f197.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;
      const response = await api.post('/api/auth/sign-up/email', { headers: { origin: 'http://localhost:3000' }, data: { name, email, password: PASSWORD } });
      if (!response.ok()) throw new Error(`Falha ao cadastrar: HTTP ${response.status()}`);
      const user = await e2eDb.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
      await linkUser({ tenantId, userId: user.id, kind: 'MEMBER' });
      return { id: user.id, email, name };
    };
    admin = await pessoa(`Coordenação ${RUN_ID}`);
    ana = await pessoa(`Ana ${RUN_ID}`);
    await grantRole({ tenantId, userId: admin.id, role: 'ADMIN' });

    const criar = async (title: string, dia: string | null, assigneeIds: string[]) => {
      const result = await createDemand({
        tenantId, eventId, actorId: admin.id, title, assigneeIds,
        startAt: dia ? dueAtFromDay(dia, FUSO) : null,
        dueAt: dia ? dueAtFromDay(dia, FUSO) : null,
      });
      if (!result.ok) throw new Error(result.message);
      return result.demandId;
    };
    atrasadaId = await criar('Fechar o som', addDaysToDayKey(hoje, -70), [ana.id]);
    hojeId = await criar('Imprimir as listas', hoje, [admin.id]);
    await criar('Escolher o banner', null, []);
  } finally {
    await api.dispose();
  }
});

test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

async function entrar(page: Page) {
  await signOut(page);
  const response = await page.request.post('/api/auth/sign-in/email', { headers: { origin: 'http://localhost:3000' }, data: { email: admin.email, password: PASSWORD } });
  if (!response.ok()) throw new Error(`Falha ao autenticar: HTTP ${response.status()}`);
}

const cartoes = (page: Page) => page.locator('[data-demand-id]');

test('1. o atalho mostra o que conta, mantém a vista, e limpar não tira do Gantt', async ({ page }) => {
  await entrar(page);
  await page.goto(quadro());

  for (const [chave, total] of [['overdue', 1], ['dueToday', 1], ['unassigned', 1], ['mine', 1], ['open', 3]] as const) {
    const atalho = page.getByTestId(`demand-summary-${chave}`);
    await expect(atalho).toContainText(String(total));
    await atalho.click();
    await expect(atalho).toHaveAttribute('aria-current', 'true');
    await expect(cartoes(page)).toHaveCount(total);
    await expect(page.getByTestId('demand-filter-result')).toContainText(`Mostrando ${total} de 3`);
    await atalho.click();
    await expect(atalho).not.toHaveAttribute('aria-current', 'true');
  }
  await expect(page.getByTestId('demand-filter-result')).toHaveCount(0);

  await page.goto(`${quadro()}?vista=gantt`);
  await page.getByTestId('demand-summary-overdue').click();
  await expect(page).toHaveURL(/vista=gantt.*situacao=OVERDUE|situacao=OVERDUE.*vista=gantt/);
  await page.getByTestId('demand-filter-clear').click();
  await expect(page).not.toHaveURL(/situacao=/);
  await expect(page.getByTestId('demand-gantt')).toBeVisible();
});

test('2. criar com duas pessoas, e na ficha mudar a coluna e os responsáveis', async ({ page }) => {
  await entrar(page);
  await page.goto(quadro());
  await page.getByTestId('demand-create').locator(':scope > summary').click();

  const titulo = `Montar o palco ${RUN_ID}`;
  const form = page.getByTestId('demand-create-form');
  await form.getByTestId('demand-title').fill(titulo);
  await form.getByLabel(ana.name).check();
  await form.getByLabel(admin.name).check();
  await form.getByTestId('inline-submit').click();

  const buscar = () => e2eDb.demand.findFirst({ where: { eventId, title: titulo }, select: { id: true, columnId: true, assignees: { select: { userId: true } } } });
  await expect.poll(async () => (await buscar())?.assignees.length, { timeout: 30_000 }).toBe(2);
  const criada = (await buscar())!;

  await page.goto(`${quadro()}/${criada.id}`);
  await expect(page.getByTestId('demand-detail-column')).toHaveText('A fazer');
  await page.getByTestId('demand-detail-column-select').selectOption({ label: 'Em andamento' });
  await page.getByTestId('demand-detail-move').getByTestId('inline-submit').click();
  await expect(page.getByTestId('demand-detail-column')).toHaveText('Em andamento', { timeout: 30_000 });

  await page.getByTestId('demand-detail-edit').locator(':scope > summary').click();
  const edicao = page.getByTestId('demand-edit-form');
  await edicao.getByLabel(admin.name).uncheck();
  await edicao.getByTestId('inline-submit').click();
  await expect(page.getByTestId('demand-detail-people')).toHaveText(ana.name, { timeout: 30_000 });
  expect((await buscar())!.assignees).toEqual([{ userId: ana.id }]);

  await e2eDb.demand.delete({ where: { id: criada.id } });
});

test('3. as colunas têm página própria; a que tem demanda explica por que não se exclui', async ({ page }) => {
  await entrar(page);
  await page.goto(quadro());
  await page.getByTestId('demand-columns-link').click();
  await expect(page.getByTestId('demand-columns-config')).toBeVisible();

  const colunas = await e2eDb.demandColumn.findMany({ where: { board: { eventId } }, orderBy: { position: 'asc' }, select: { id: true } });
  const [cheia, vazia] = [colunas[0]!.id, colunas[1]!.id];

  await page.getByTestId(`demand-column-edit-${cheia}`).locator('summary').click();
  await expect(page.getByTestId(`demand-column-edit-${cheia}`)).toContainText('mova antes as demandas');
  await expect(page.getByTestId(`demand-column-delete-${cheia}`)).toHaveCount(0);

  await page.getByTestId(`demand-column-edit-${vazia}`).locator('summary').click();
  await expect(page.getByTestId(`demand-column-delete-${vazia}`)).toBeVisible();
  await page.getByTestId(`demand-column-name-${vazia}`).fill('Fazendo');
  await page.getByTestId(`demand-column-rename-${vazia}`).getByTestId('inline-submit').click();
  await expect(page.getByTestId(`demand-column-row-${vazia}`).getByRole('heading')).toHaveText('Fazendo', { timeout: 30_000 });

  /** Abrir o quadro de novo não recria a coluna com o nome antigo. */
  await page.goto(quadro());
  expect(await e2eDb.demandColumn.count({ where: { board: { eventId } } })).toBe(colunas.length);
  await e2eDb.demandColumn.update({ where: { id: vazia }, data: { name: 'Em andamento' } });
});

test('4. Gantt e calendário abrem em hoje e nomeiam a atrasada; no celular o mês é lista', async ({ page }) => {
  await entrar(page);
  await page.goto(`${quadro()}?vista=gantt`);
  await expect(page.getByTestId(`demand-gantt-bar-${hojeId}`)).toBeVisible();
  await expect(page.getByTestId('demand-gantt-axis').locator('[aria-current="date"]')).toHaveCount(1);
  await expect(page.getByTestId('demand-gantt-overdue-behind').getByRole('link')).toHaveAttribute('href', `${quadro()}/${atrasadaId}`);
  await expect(page.getByTestId('demand-gantt-today')).toHaveCount(0);
  await page.getByTestId('demand-gantt-next').click();
  await page.getByTestId('demand-gantt-today').click();
  await expect(page.getByTestId(`demand-gantt-bar-${hojeId}`)).toBeVisible();

  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`${quadro()}?vista=calendario`);
  await expect(page.getByTestId('demand-calendar-list').getByRole('link', { name: /Imprimir as listas/ })).toBeVisible();
  await expect(page.getByTestId(`demand-calendar-cell-${hoje}`)).toBeHidden();
  await expect(page.getByTestId('demand-calendar-overdue-behind')).toContainText('Fechar o som');
});

test('5. sem JavaScript: atalho, filtro e criação', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  try {
    await entrar(page);
    await page.goto(quadro());
    await page.getByTestId('demand-summary-overdue').click();
    await expect(cartoes(page)).toHaveCount(1);
    await page.getByTestId('demand-filter-clear').click();

    await page.getByTestId('demand-filters-more').locator('summary').click();
    await page.getByTestId('demand-filter-situation').selectOption('DUE_TODAY');
    await page.getByTestId('demand-filter-apply').click();
    await expect(cartoes(page)).toHaveCount(1);
    await expect(page.getByTestId('demand-filters-more')).toContainText('Filtros (1)');

    const titulo = `Sem bundle ${RUN_ID}`;
    await page.goto(quadro());
    await page.getByTestId('demand-create').locator(':scope > summary').click();
    await page.getByTestId('demand-title').fill(titulo);
    await page.getByTestId('demand-create-form').getByLabel(ana.name).check();
    await page.getByTestId('demand-create-form').getByTestId('inline-submit').click();
    await expect.poll(() => e2eDb.demandAssignee.count({ where: { userId: ana.id, demand: { title: titulo } } }), { timeout: 30_000 }).toBe(1);
  } finally {
    await context.close();
  }
});
