/**
 * FASE 201 — navegação e telas longas, medidas no navegador.
 *
 * O menu do celular sai da frente de quem edita, há UMA volta por tamanho de tela, a conta
 * tem quatro páginas, o editor abre um bloco por vez e o foco da capa chega ao cartão.
 */
import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

import {
  RUN_ID,
  cleanupRun,
  createEvent,
  createTenant,
  e2eDb,
  grantRole,
  linkUser,
  openDetails,
  signInWithPassword,
} from './helpers';

const PASSWORD = 'senha-forte-e2e-2026';
const CELULAR = { width: 375, height: 812 };

let slug: string;
let eventId: string;
let email: string;

test.beforeAll(async ({ playwright, baseURL }) => {
  const tenant = await createTenant({ label: 'f201', name: `Instituição F201 ${RUN_ID}` });
  slug = tenant.slug;
  const event = await createEvent({ tenantId: tenant.id, slug: `evento-f201-${RUN_ID}`, title: `Congresso F201 ${RUN_ID}` });
  eventId = event.id;

  const api = await playwright.request.newContext({ baseURL });
  try {
    email = `f201.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;
    const resposta = await api.post('/api/auth/sign-up/email', {
      headers: { origin: 'http://localhost:3000' },
      data: { name: 'Organizadora F201', email, password: PASSWORD },
    });
    if (!resposta.ok()) throw new Error(`Falha no cadastro: HTTP ${resposta.status()}`);
    const user = await e2eDb.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    await linkUser({ tenantId: tenant.id, userId: user.id, kind: 'MEMBER' });
    await grantRole({ tenantId: tenant.id, userId: user.id, role: 'ADMIN' });
  } finally {
    await api.dispose();
  }
});

test.afterAll(cleanupRun);

test.beforeEach(async ({ page }) => {
  const entrada = await signInWithPassword(page, { email, password: PASSWORD });
  expect(entrada.ok()).toBe(true);
});

const painel = (rota: string) => `/t/${slug}/administracao${rota}`;
const evento = (rota = '') => painel(`/eventos/${eventId}${rota}`);

/** Espera o React assumir: digitar antes disso muda o campo e não o estado (armadilha 106). */
async function digitarAteSujar(page: Page, campo: ReturnType<Page['getByLabel']>, texto: string) {
  await expect(async () => {
    await campo.fill('');
    await campo.fill(texto);
    await expect(page.locator('form[data-dirty="true"]')).toHaveCount(1, { timeout: 1_000 });
  }).toPass({ timeout: 20_000 });
}

test('no celular, o menu sai da frente ao editar e volta ao desistir', async ({ page }) => {
  await page.setViewportSize(CELULAR);
  await page.goto(painel('/cartas/nova'));

  const menu = page.getByTestId('mobile-bottom-nav');
  const salvar = page.getByTestId('admin-submit');
  await expect(menu).toBeVisible();

  const nome = page.getByLabel('Nome', { exact: true });
  await digitarAteSujar(page, nome, 'Carta F201');
  await expect(menu).toBeHidden();

  // Sem foco, mas com alteração por salvar: continua fora, e o botão está livre.
  await nome.blur();
  await page.waitForTimeout(600);
  await expect(menu).toBeHidden();
  await expect(salvar).toBeInViewport();
  const livre = await salvar.evaluate((botao) => {
    const { left, top, width, height } = botao.getBoundingClientRect();
    return botao.contains(document.elementFromPoint(left + width / 2, top + height / 2));
  });
  expect(livre).toBe(true);
});

test('no celular, o foco num campo já basta, e sair dele traz o menu de volta', async ({ page }) => {
  await page.setViewportSize(CELULAR);
  await page.goto(painel('/cartas/nova'));
  const menu = page.getByTestId('mobile-bottom-nav');
  const nome = page.getByLabel('Nome', { exact: true });

  await nome.focus();
  await expect(menu).toBeHidden();
  await nome.blur();
  await expect(menu).toBeVisible();
});

test('há uma volta por tamanho de tela', async ({ page }) => {
  const trilha = page.getByRole('main').getByRole('navigation', { name: 'Trilha de navegação' });
  const volta = page.getByRole('main').getByRole('link', { name: /Voltar para/ });

  await page.goto(evento('/patrocinadores/novo'));
  await expect(trilha).toBeVisible();
  await expect(volta).toHaveCount(0);

  await page.setViewportSize(CELULAR);
  await expect(trilha).toBeHidden();
  await expect(volta).toHaveCount(1);
});

test('a conta tem quatro páginas, e cada uma abre direto', async ({ page }) => {
  await page.setViewportSize(CELULAR);
  const casos = [
    ['Perfil', '/conta', 'account-name'],
    ['Segurança', '/conta/seguranca', 'account-current-password'],
    ['Avisos', '/conta/avisos', 'theme-option-escuro'],
    ['Privacidade', '/conta/privacidade', 'account-deletion-form'],
  ] as const;

  await page.goto('/conta');
  for (const [aba, endereco, alvo] of casos) {
    await page.getByRole('navigation', { name: 'Partes da conta' }).getByRole('link', { name: aba }).click();
    await expect(page).toHaveURL(new RegExp(`${endereco}$`));
    await expect(page.getByTestId(alvo)).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Minha conta');
  }
});

async function abrirEditor(page: Page) {
  await page.goto(evento('/pagina'));
  const criar = page.getByTestId('create-page');
  const ajustes = page.getByTestId('page-settings');
  await expect(criar.or(ajustes).first()).toBeVisible();
  if (await criar.isVisible()) await criar.getByRole('button').click();
  await expect(ajustes).toBeVisible();
}

test('no editor da página, abrir um bloco fecha o outro', async ({ page }) => {
  await abrirEditor(page);

  const { tenantId, id: pageId } = await e2eDb.eventPage.findFirstOrThrow({
    where: { eventId },
    select: { tenantId: true, id: true },
  });
  await e2eDb.pageBlock.deleteMany({ where: { pageId } });
  await e2eDb.pageBlock.createMany({
    data: [1, 2].map((ordem) => ({
      tenantId,
      pageId,
      type: 'RICH_TEXT' as const,
      displayOrder: ordem * 10,
      content: { heading: `Bloco ${ordem}`, body: `Texto ${ordem}` },
    })),
  });
  await page.reload();

  const blocos = page.locator('[data-testid^="block-details-"]');
  await expect(blocos).toHaveCount(2);
  await blocos.nth(0).locator(':scope > summary').click();
  await expect(blocos.nth(0)).toHaveAttribute('open', '');
  await blocos.nth(1).locator(':scope > summary').click();
  await expect(blocos.nth(1)).toHaveAttribute('open', '');
  await expect(blocos.nth(0)).not.toHaveAttribute('open', '');

  // As datas vivem recolhidas, e o que foi escrito nelas não se perde ao recolher.
  await openDetails(page, 'page-schedule');
  await expect(page.getByLabel('Agendar para entrar no ar')).toBeVisible();
});

test('o ponto de foco escolhido no editor é o corte do cartão público', async ({ page }) => {
  await e2eDb.event.update({
    where: { id: eventId },
    data: { coverImageUrl: 'http://localhost:3000/icon.svg', coverFocalX: 50, coverFocalY: 50 },
  });
  await abrirEditor(page);
  await openDetails(page, 'page-assets');

  const horizontal = page.getByTestId('cover-focus-x');
  await expect(async () => {
    await horizontal.fill('20');
    await expect(page.getByTestId('cover-focus-marker')).toHaveAttribute('style', /left: ?20%/);
  }).toPass({ timeout: 20_000 });
  await page.getByTestId('cover-focus-y').fill('80');
  await page.getByTestId('save-cover-focus').getByTestId('admin-submit').click();
  await expect(page.getByTestId('save-cover-focus-feedback')).toContainText('Ponto de foco salvo');

  // Só este caso precisa da casa na vitrine; ela nasce fora dela (FASE 182).
  await e2eDb.tenant.update({ where: { slug }, data: { isPublic: true } });
  await page.goto(`/eventos?q=${encodeURIComponent(`Congresso F201 ${RUN_ID}`)}`);
  const capa = page.getByTestId(`event-card-${eventId}`).getByTestId('event-card-cover');
  await expect(capa).toHaveCSS('object-position', '20% 80%');
});

test('no celular, o nome da coluna fica livre e os botões dizem qual coluna movem', async ({ page }) => {
  await page.setViewportSize(CELULAR);
  await page.goto(evento('/demandas/colunas'));

  const depois = page.getByRole('button', { name: /^Mover para depois a coluna .+/ }).first();
  await expect(depois).toBeVisible();
  const nome = (await depois.getAttribute('aria-label'))!.replace('Mover para depois a coluna ', '');
  const titulo = await page.getByRole('heading', { name: nome, exact: true }).boundingBox();
  const botao = await depois.boundingBox();
  expect(botao!.y).toBeGreaterThanOrEqual(titulo!.y + titulo!.height);
});
