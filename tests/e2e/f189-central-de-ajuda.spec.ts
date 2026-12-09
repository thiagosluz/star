/**
 * FASE 189 — a central de ajuda no navegador.
 *
 * O caminho de quem chega sem saber: a central abre pelo menu, mostra os perfis do
 * acesso da pessoa, a trilha em ordem, a busca sem acento, o guia com "Abrir esta
 * tela", o "?" com os passos da tela em que a pessoa está e o "Isto ajudou?" — que
 * guarda SÓ a contagem. A ajuda pública não entrega guia de tela interna, e a
 * plataforma lê as contagens.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

import { RUN_ID, cleanupRun, createTenant, e2eDb, grantPlatformRole, grantRole, linkUser, signOut } from './helpers';

const PASSWORD = 'senha-forte-e2e-2026';
const VOTADO = 'minhas-inscricoes';
let contagemOriginal: { helpful: number; notHelpful: number } | null = null;

async function createAccount(page: Page, label: string, name: string) {
  const email = `f189.${label}.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;
  const res = await page.request.post('/api/auth/sign-up/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { name, email, password: PASSWORD },
  });
  expect(res.ok()).toBe(true);
  const user = await e2eDb.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  return { id: user.id, email };
}

async function signIn(page: Page, email: string) {
  await signOut(page);
  const res = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email, password: PASSWORD },
  });
  expect(res.ok()).toBe(true);
}

/** O portão do resto do produto: nada sério ou crítico, nos dois temas. */
async function semViolacoes(page: Page, tela: string) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // A régua da F50: no meio da transição para o escuro o axe lê a cor do instante, e a
  // mesma tela passa sozinha e reprova sob carga (aconteceu na suíte inteira).
  await page.addStyleTag({
    content: '*, *::before, *::after { animation: none !important; transition: none !important; }',
  });
  await page.waitForLoadState('load');
  await page.evaluate(() => document.fonts?.ready);
  const claro = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  const graves = claro.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(graves.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), `axe em ${tela}`).toEqual([]);

  await page.evaluate(() => {
    document.documentElement.classList.add('dark');
    document.documentElement.dataset.tema = 'escuro';
  });
  const escuro = await new AxeBuilder({ page }).withRules(['color-contrast']).exclude('[data-theme-mode]:not(.ef-theme)').analyze();
  expect(escuro.violations.flatMap((v) => v.nodes.map((n) => n.target.join(' '))), `contraste escuro em ${tela}`).toEqual([]);
  await page.evaluate(() => {
    document.documentElement.classList.remove('dark');
    delete document.documentElement.dataset.tema;
  });
}

test.beforeAll(async () => {
  contagemOriginal = await e2eDb.helpFeedback.findUnique({
    where: { articleSlug: VOTADO },
    select: { helpful: true, notHelpful: true, reasonNotFound: true, reasonMissingCase: true, reasonDidNotWork: true },
  });
});

test.afterAll(async () => {
  // O voto do teste não fica na contagem que a plataforma lê.
  if (contagemOriginal) {
    await e2eDb.helpFeedback.update({ where: { articleSlug: VOTADO }, data: contagemOriginal });
  } else {
    await e2eDb.helpFeedback.deleteMany({ where: { articleSlug: VOTADO } });
  }
  await cleanupRun();
  await e2eDb.$disconnect();
});

test.describe('FASE 189 — central de ajuda', () => {
  test('participante: perfis do seu acesso, trilha, busca sem acento, guia e voto', async ({ page }) => {
    test.setTimeout(120_000);
    const tenant = await createTenant({ label: 'f189-part', name: `Instituição F189 ${RUN_ID}` });
    const pessoa = await createAccount(page, 'participante', `Participante F189 ${RUN_ID}`);
    await linkUser({ tenantId: tenant.id, userId: pessoa.id, kind: 'PARTICIPANT' });
    await signIn(page, pessoa.email);
    const t = `/t/${tenant.slug}`;

    await page.goto(`${t}/dashboard`);
    await page.getByRole('link', { name: 'Ajuda', exact: true }).first().click();
    await expect(page).toHaveURL(new RegExp(`${t}/ajuda$`));

    const perfis = page.getByTestId('help-profile-card');
    await expect(perfis.first()).toBeVisible();
    const chaves = await perfis.evaluateAll((cards) => cards.map((card) => card.getAttribute('data-profile')));
    expect(chaves).toContain('participante');
    expect(chaves).not.toContain('organizador');
    await expect(page.getByTestId('help-show-all')).toContainText('Ver guias de outros perfis');
    await semViolacoes(page, 'central de ajuda');

    await page.locator('[data-testid=help-profile-card][data-profile=participante]').click();
    const trilha = page.getByTestId('help-trail');
    await expect(trilha).toHaveAttribute('data-profile', 'participante');
    await expect(trilha.getByTestId('help-article-link').first()).toBeVisible();

    // "inscricoes", sem acento, acha o guia escrito com acento.
    await page.getByTestId('help-search-input').fill('inscricoes');
    await page.getByTestId('help-search-input').press('Enter');
    const resultados = page.getByTestId('help-results');
    await expect(resultados.locator('mark').first()).toBeVisible();
    await resultados.getByRole('link', { name: /Acompanhar e cancelar suas inscrições/ }).click();

    await expect(page.getByTestId('help-article-title')).toHaveText('Acompanhar e cancelar suas inscrições');
    await expect(page.getByTestId('help-open-screen')).toHaveAttribute('href', `${t}/minhas-inscricoes`);
    await expect(page.getByRole('img').first()).toHaveAttribute('src', /\/ajuda\/capturas\/.+\.jpg$/);
    await semViolacoes(page, 'guia');

    await page.getByTestId('help-feedback-yes').click();
    await expect(page.getByTestId('help-feedback-thanks')).toBeVisible();
    await expect
      .poll(async () => (await e2eDb.helpFeedback.findUnique({ where: { articleSlug: VOTADO } }))?.helpful ?? 0)
      .toBe((contagemOriginal?.helpful ?? 0) + 1);
  });

  test('o "?" abre os passos da tela atual e Esc fecha', async ({ page }) => {
    const tenant = await createTenant({ label: 'f189-ctx', name: `Instituição F189 contexto ${RUN_ID}` });
    const pessoa = await createAccount(page, 'contexto', `Contexto F189 ${RUN_ID}`);
    await linkUser({ tenantId: tenant.id, userId: pessoa.id, kind: 'PARTICIPANT' });
    await signIn(page, pessoa.email);

    await page.goto(`/t/${tenant.slug}/minhas-inscricoes`);
    const gatilho = page.getByTestId('help-context-trigger');
    await expect(gatilho).toHaveAttribute('data-has-guide', 'true');
    await gatilho.click();
    await expect(page.getByTestId('navigation-progress-bar')).toHaveCount(0);
    const painel = page.getByTestId('help-panel');
    await expect(painel).toBeVisible();
    await expect(painel.getByTestId('help-panel-steps')).toBeVisible();
    await expect(painel.getByTestId('help-panel-full')).toHaveAttribute('href', `/t/${tenant.slug}/ajuda/minhas-inscricoes`);

    // Complemento: buscar e abrir outro guia SEM sair da tela em que se estava.
    await painel.getByTestId('help-panel-search').fill('certificado');
    await expect(painel.getByTestId('help-panel-results')).toBeVisible();
    await painel.getByTestId('help-panel-results').getByRole('button').first().click();
    await expect(painel.getByTestId('help-panel-steps')).toBeVisible();
    await expect(painel.getByTestId('help-panel-back')).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/t/${tenant.slug}/minhas-inscricoes$`));

    // Minimizar vira a aba do canto; reabrir volta ao mesmo guia.
    await painel.getByTestId('help-panel-minimize').click();
    await expect(painel).toBeHidden();
    const aba = page.getByTestId('help-panel-restore');
    await expect(aba).toBeFocused();
    await aba.click();
    await expect(painel.getByTestId('help-panel-back')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(painel).toBeHidden();
    await expect(gatilho).toBeFocused();
  });

  test('no celular o painel "?" abre na altura total da tela e não dispara barra azul', async ({ page }) => {
    const tenant = await createTenant({ label: 'f189-mobile', name: `Instituição F189 mobile ${RUN_ID}` });
    const pessoa = await createAccount(page, 'mobile', `Mobile F189 ${RUN_ID}`);
    await linkUser({ tenantId: tenant.id, userId: pessoa.id, kind: 'PARTICIPANT' });
    await signIn(page, pessoa.email);

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(`/t/${tenant.slug}/minha-agenda`);

    const gatilhoMobile = page.getByTestId('help-context-trigger-mobile');
    await expect(gatilhoMobile).toBeVisible();
    await gatilhoMobile.click();

    await expect(page.getByTestId('navigation-progress-bar')).toHaveCount(0);
    const painel = page.getByTestId('help-panel');
    await expect(painel).toBeVisible();
    await expect(painel.getByTestId('help-panel-steps')).toBeVisible();

    const box = await painel.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(700);
    await page.keyboard.press('Escape');
  });

  test('"Não" pergunta o motivo, em opções fechadas, e conta só o motivo', async ({ page }) => {
    const tenant = await createTenant({ label: 'f189-nao', name: `Instituição F189 motivo ${RUN_ID}` });
    const pessoa = await createAccount(page, 'motivo', `Motivo F189 ${RUN_ID}`);
    await linkUser({ tenantId: tenant.id, userId: pessoa.id, kind: 'PARTICIPANT' });
    await signIn(page, pessoa.email);

    const antes = await e2eDb.helpFeedback.findUnique({ where: { articleSlug: VOTADO } });
    await page.goto(`/t/${tenant.slug}/ajuda/${VOTADO}`);
    await page.getByTestId('help-feedback-no').click();
    const motivo = page.getByTestId('help-reason');
    await expect(motivo.getByRole('button')).toHaveCount(3);
    await expect(motivo.locator('textarea, input[type=text]')).toHaveCount(0);
    await page.getByTestId('help-reason-caso').click();
    await expect(page.getByTestId('help-reason-thanks')).toBeVisible();
    await expect
      .poll(async () => (await e2eDb.helpFeedback.findUnique({ where: { articleSlug: VOTADO } }))?.reasonMissingCase ?? 0)
      .toBe((antes?.reasonMissingCase ?? 0) + 1);
    await semViolacoes(page, 'motivo do Não');
  });

  test('dono: guia de organizador com quem pode e o atalho para a tela', async ({ page }) => {
    const tenant = await createTenant({ label: 'f189-org', name: `Instituição F189 org ${RUN_ID}` });
    const dona = await createAccount(page, 'dona', `Dona F189 ${RUN_ID}`);
    await linkUser({ tenantId: tenant.id, userId: dona.id, kind: 'MEMBER' });
    await grantRole({ tenantId: tenant.id, userId: dona.id, role: 'OWNER' });
    await signIn(page, dona.email);

    await page.goto(`/t/${tenant.slug}/ajuda?perfil=organizador`);
    const trilha = page.getByTestId('help-trail');
    await expect(trilha.getByTestId('help-needs-role')).toHaveCount(0);
    await trilha.getByTestId('help-article-link').first().click();
    await expect(page.getByTestId('help-who-can')).not.toBeEmpty();
    await expect(page.getByTestId('help-open-screen')).toBeVisible();
  });

  test('ajuda pública: só guias públicos; guia de tela interna responde 404', async ({ page }) => {
    await signOut(page);
    await page.goto('/ajuda');
    await expect(page.getByTestId('help-home')).toBeVisible();
    await expect(page.getByTestId('help-show-all')).toHaveCount(0);
    await semViolacoes(page, 'ajuda pública');

    const publico = await page.goto('/ajuda/criar-conta-e-entrar');
    expect(publico?.status()).toBe(200);
    const interno = await page.goto('/ajuda/criar-evento');
    expect(interno?.status()).toBe(404);
    const api = await page.request.get('/api/ajuda/criar-evento');
    expect(api.status()).toBe(404);
  });

  test('plataforma lê as contagens, sem quem votou', async ({ page }) => {
    const admin = await createAccount(page, 'superadmin', `Plataforma F189 ${RUN_ID}`);
    await grantPlatformRole({ userId: admin.id });
    await signIn(page, admin.email);
    await page.goto('/superadmin/ajuda');
    await expect(page.getByTestId('platform-help-feedback')).toBeVisible();
    await expect(page.getByTestId('help-feedback-row').first()).toBeVisible();
    await semViolacoes(page, 'contagens da ajuda');
  });
});
