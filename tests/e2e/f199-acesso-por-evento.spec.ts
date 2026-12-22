/**
 * FASE 199 — quem organiza UM evento chega a ele pelo menu, abre todas as áreas e não
 * tromba em "acesso negado"; o outro evento continua fechado. E a plataforma só abre
 * com o segundo fator, ligado de verdade.
 */
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

import {
  RUN_ID,
  cleanupRun,
  createActivity,
  createEvent,
  createTenant,
  e2eDb,
  grantPlatformRole,
  grantRole,
  linkUser,
  signInWithPassword,
  signOut,
  totpFromBase32,
} from './helpers';

const SENHA = `Senha-F199-${randomUUID().slice(0, 8)}`;
const ORIGEM = 'http://localhost:3000';

let tenantId: string;
let slug: string;
let meu: { id: string; slug: string };
let outro: { id: string; slug: string };

async function criarConta(api: APIRequestContext, rotulo: string) {
  const email = `f199-${rotulo}-${RUN_ID}@example.test`;
  const resposta = await api.post('/api/auth/sign-up/email', {
    headers: { origin: ORIGEM },
    data: { email, password: SENHA, name: `${rotulo} F199 ${RUN_ID}` },
  });
  expect(resposta.ok(), await resposta.text()).toBe(true);
  return { id: ((await resposta.json()) as { user: { id: string } }).user.id, email };
}

async function entrar(page: Page, email: string) {
  const resposta = await signInWithPassword(page, { email, password: SENHA });
  expect(resposta.ok(), `sign-in ${email}: ${resposta.status()}`).toBe(true);
}

/** Uma pessoa com o papel só no evento dela. */
async function doEvento(api: APIRequestContext, rotulo: string, role: 'ORGANIZER' | 'FINANCE' | 'CHAIR') {
  const conta = await criarConta(api, rotulo);
  await linkUser({ tenantId, userId: conta.id });
  await grantRole({ tenantId, userId: conta.id, role, scope: 'EVENT', eventId: meu.id });
  return conta;
}

/** Para onde o endereço leva, sem abrir a tela: 200, ou o destino do desvio. */
async function destino(page: Page, href: string): Promise<string> {
  const resposta = await page.request.get(href, { maxRedirects: 0 });
  return resposta.status() >= 300 && resposta.status() < 400
    ? (resposta.headers().location ?? 'desvio sem destino')
    : String(resposta.status());
}

/** Os endereços do painel que a tela aberta oferece (sem API, âncora ou outra instituição). */
async function linksDaTela(page: Page): Promise<string[]> {
  const hrefs = await page.locator('main a[href]').evaluateAll((links) =>
    links.map((link) => link.getAttribute('href') ?? ''),
  );
  return [
    ...new Set(hrefs.filter((href) => href.startsWith(`/t/${slug}/`)).map((href) => href.split('#')[0]!)),
  ];
}

test.beforeAll(async () => {
  const tenant = await createTenant({ label: 'f199', name: `Instituição F199 ${RUN_ID}` });
  tenantId = tenant.id;
  slug = tenant.slug;
  meu = await createEvent({ tenantId, slug: `meu-${RUN_ID}`, title: `Evento da pessoa ${RUN_ID}`, status: 'PUBLISHED' });
  outro = await createEvent({ tenantId, slug: `outro-${RUN_ID}`, title: `Evento alheio ${RUN_ID}`, status: 'PUBLISHED' });
  await createActivity({
    tenantId,
    eventId: meu.id,
    slug: `mesa-${RUN_ID}`,
    title: 'Mesa de abertura',
    requiresRegistration: true,
  });
});

test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

test('organizador do evento: do menu à área, sem nenhum link que recuse', async ({ page, request }) => {
  test.setTimeout(150_000);
  const conta = await doEvento(request, 'organizador', 'ORGANIZER');
  await entrar(page, conta.email);

  await page.goto(`/t/${slug}/dashboard`);
  await page.getByRole('link', { name: 'Gestão de eventos' }).first().click();
  await expect(page).toHaveURL(new RegExp(`/t/${slug}/administracao/eventos$`));

  // Só o evento dela, e nada do que é da instituição.
  await expect(page.getByTestId(`manage-${meu.slug}`)).toBeVisible();
  await expect(page.getByTestId(`manage-${outro.slug}`)).toHaveCount(0);
  await expect(page.getByTestId('btn-novo-evento')).toHaveCount(0);

  await page.getByTestId(`manage-${meu.slug}`).click();
  await expect(page).toHaveURL(new RegExp(`/eventos/${meu.id}$`));
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  // A raiz e cada tela que ela oferece; em cada uma, todos os links que ela mostra.
  const raiz = page.url();
  const telas = (await linksDaTela(page)).filter((href) => href.includes(`/eventos/${meu.id}/`));
  expect(telas.length).toBeGreaterThan(12);

  const conferidos = new Map<string, string>();
  const recusados: string[] = [];
  for (const tela of [raiz, ...telas]) {
    await page.goto(tela);
    expect(page.url(), tela).not.toContain('acesso=negado');
    for (const href of await linksDaTela(page)) {
      if (!conferidos.has(href)) conferidos.set(href, await destino(page, href));
      if (conferidos.get(href)!.includes('acesso=negado')) recusados.push(`${tela} → ${href}`);
    }
  }
  expect(conferidos.size).toBeGreaterThan(25);
  expect(recusados).toEqual([]);
});

test('o outro evento continua fechado, e o painel explica', async ({ page, request }) => {
  const conta = await doEvento(request, 'vizinho', 'ORGANIZER');
  await entrar(page, conta.email);

  for (const tela of ['/dados', '/programacao', '/patrocinadores', '/participantes']) {
    expect(await destino(page, `/t/${slug}/administracao/eventos/${outro.id}${tela}`), tela).toContain(
      'acesso=negado',
    );
  }
  // A raiz do evento e os sorteios voltam para a lista; as outras, para o painel com o motivo.
  expect(await destino(page, `/t/${slug}/administracao/eventos/${outro.id}`)).toMatch(/\/administracao\/eventos$/);
  await page.goto(`/t/${slug}/administracao/eventos/${outro.id}/dados`);
  await expect(page.getByText('Você não tem acesso a essa página')).toBeVisible();

  // A raiz da administração não é beco: leva à lista dela.
  await page.goto(`/t/${slug}/administracao`);
  await expect(page).toHaveURL(new RegExp(`/t/${slug}/administracao/eventos$`));
});

test('financeiro do evento chega aos patrocinadores pela lista, e só a eles', async ({ page, request }) => {
  const conta = await doEvento(request, 'financeiro', 'FINANCE');
  await entrar(page, conta.email);

  await page.goto(`/t/${slug}/administracao/eventos`);
  await expect(page.getByTestId(`manage-${meu.slug}`)).toHaveCount(0);
  await page.getByTestId(`event-area-link-patrocinadores-${meu.slug}`).click();
  await expect(page).toHaveURL(new RegExp(`/eventos/${meu.id}/patrocinadores`));

  expect(await destino(page, `/t/${slug}/administracao/eventos/${meu.id}/programacao`)).toContain('acesso=negado');

  // Cria uma cota de verdade: a tela que abre também grava.
  await page.goto(`/t/${slug}/administracao/eventos/${meu.id}/patrocinadores/cotas/nova`);
  const nome = `Cota F199 ${RUN_ID}`;
  await page.locator('form input[name="name"]').first().fill(nome);
  await page.locator('form:has(input[name="name"]) button[type="submit"]').first().click();
  await expect
    .poll(() => e2eDb.sponsorTier.count({ where: { tenantId, eventId: meu.id, name: nome } }), {
      timeout: 15_000,
    })
    .toBe(1);
});

test('coordenação científica do evento emite certificados do evento dela', async ({ page, request }) => {
  const conta = await doEvento(request, 'coordenacao', 'CHAIR');
  await entrar(page, conta.email);

  await page.goto(`/t/${slug}/dashboard`);
  // O comitê é da instituição: o painel não oferece a porta que recusaria.
  await expect(page.locator(`main a[href^="/t/${slug}/comite"]`)).toHaveCount(0);

  await page.goto(`/t/${slug}/administracao/eventos/${meu.id}/certificados`);
  await expect(page).toHaveURL(/\/certificados$/);
  await expect(page.getByTestId('certificate-inventory-link')).toHaveCount(0);
});

test('a plataforma exige o segundo fator, ligado e usado de verdade', async ({ page, request }) => {
  test.setTimeout(120_000);
  const conta = await criarConta(request, 'plataforma');
  await grantPlatformRole({ userId: conta.id, twoFactor: false });
  await entrar(page, conta.email);

  await page.goto('/superadmin/metricas');
  await expect(page).toHaveURL(/\/conta\/seguranca\?exige=segundo-fator/);
  await expect(page.getByTestId('platform-two-factor-required')).toBeVisible();

  await page.getByTestId('two-factor-password').fill(SENHA);
  await page.getByTestId('two-factor-start').click();
  const chave = (await page.getByTestId('two-factor-manual-key').innerText()).trim();
  await page.getByTestId('two-factor-code').fill(totpFromBase32(chave));
  await page.getByTestId('two-factor-confirm').click();

  // Ligado: a exigência dá lugar ao caminho de volta.
  await expect(page.getByTestId('platform-two-factor-ready')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('link', { name: 'Abrir o painel da plataforma' }).click();
  await expect(page.getByTestId('platform-overview')).toBeVisible();

  // Entrar de novo passa pelo código e cai na plataforma.
  await signOut(page);
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(conta.email);
  await page.getByLabel('Senha').fill(SENHA);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL(/\/login\/dois-fatores/, { timeout: 30_000 });
  await page.getByTestId('challenge-code').fill(totpFromBase32(chave));
  await page.getByTestId('submit-challenge').click();
  await expect(page).toHaveURL(/\/superadmin\/metricas$/, { timeout: 30_000 });

  // Desligar fecha o painel no acesso seguinte.
  await e2eDb.user.update({ where: { id: conta.id }, data: { twoFactorEnabled: false } });
  await page.goto('/superadmin/tenants');
  await expect(page).toHaveURL(/\/conta\/seguranca\?exige=segundo-fator/);
});

test('quem não é da plataforma continua vendo 404', async ({ page, request }) => {
  const conta = await criarConta(request, 'comum');
  await entrar(page, conta.email);
  expect((await page.goto('/superadmin/metricas'))?.status()).toBe(404);
});
