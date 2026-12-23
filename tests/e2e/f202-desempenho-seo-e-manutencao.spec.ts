/**
 * FASE 202 — o que o buscador, o cartão do link e o editor de certificado recebem de verdade.
 */
import { expect, test, type APIRequestContext } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';

import {
  RUN_ID,
  cleanupRun,
  createActivity,
  createEvent,
  createTenant,
  e2eDb,
  grantRole,
  linkUser,
  signInWithPassword,
} from './helpers';

const PASSWORD = 'senha-forte-e2e-2026';
let slug: string;
let eventSlug: string;
let futura: string;
let passada: string;
let email: string;

test.beforeAll(async ({ playwright, baseURL }) => {
  const tenant = await createTenant({ label: 'f202', name: `Instituição F202 ${RUN_ID}` });
  slug = tenant.slug;
  eventSlug = `evento-f202-${RUN_ID}`;
  const event = await createEvent({
    tenantId: tenant.id,
    slug: eventSlug,
    title: `Congresso F202 ${RUN_ID}`,
    startsAt: new Date(Date.now() - 2 * 86_400_000),
    endsAt: new Date(Date.now() + 5 * 86_400_000),
  });
  const base = { tenantId: tenant.id, eventId: event.id };
  futura = (await createActivity({ ...base, slug: 'futura', title: 'Atividade futura', startsAtOffsetDays: 2 })).id;
  passada = (await createActivity({ ...base, slug: 'passada', title: 'Atividade passada', startsAtOffsetDays: -1 })).id;

  const api = await playwright.request.newContext({ baseURL });
  try {
    email = `f202.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;
    const resposta = await api.post('/api/auth/sign-up/email', {
      headers: { origin: 'http://localhost:3000' },
      data: { name: 'Organizadora F202', email, password: PASSWORD },
    });
    if (!resposta.ok()) throw new Error(`Falha no cadastro: HTTP ${resposta.status()}`);
  } finally {
    await api.dispose();
  }
  const user = await e2eDb.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  await linkUser({ tenantId: tenant.id, userId: user.id, kind: 'MEMBER' });
  await grantRole({ tenantId: tenant.id, userId: user.id, role: 'ADMIN' });
  await e2eDb.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true)`;
    for (const activityId of [null, futura, passada]) {
      await tx.registration.create({
        data: { id: randomUUID(), ...base, activityId, userId: user.id, status: 'CONFIRMED', consentData: true },
      });
    }
  });
});

test.afterAll(async () => {
  await cleanupRun();
});

const html = async (request: APIRequestContext, path: string) => {
  const resposta = await request.get(path);
  expect(resposta.status(), path).toBe(200);
  return resposta.text();
};

test('as páginas públicas têm endereço canônico e imagem que abre', async ({ request }) => {
  const imagens = new Set<string>();
  for (const [pedida, canonica] of [
    ['/', '/'],
    ['/eventos?q=teste', '/eventos'],
    ['/eventos?aba=instituicoes', '/eventos?aba=instituicoes'],
    ['/para-instituicoes', '/para-instituicoes'],
    [`/t/${slug}`, `/t/${slug}`],
    [`/t/${slug}/eventos?pagina=1`, `/t/${slug}/eventos`],
    [`/t/${slug}/eventos/${eventSlug}`, `/t/${slug}/eventos/${eventSlug}`],
    [`/t/${slug}/eventos/${eventSlug}/atividades/futura`, `/t/${slug}/eventos/${eventSlug}/atividades/futura`],
  ] as const) {
    const pagina = await html(request, pedida);
    const link = pagina.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
    expect(link, pedida).toBeTruthy();
    const url = new URL(link!);
    expect(url.pathname + url.search, pedida).toBe(canonica);
    const imagem = pagina.match(/<meta property="og:image" content="([^"]+)"/)?.[1];
    expect(imagem, pedida).toBeTruthy();
    imagens.add(new URL(imagem!).pathname);
  }
  for (const caminho of imagens) {
    const imagem = await request.get(caminho);
    expect(imagem.status(), caminho).toBe(200);
    expect(imagem.headers()['content-type']).toContain('image/');
  }
});

test('robots.txt e as duas portas do OAI respondem com as regras novas', async ({ request }) => {
  const robots = await html(request, '/robots.txt');
  expect(robots).toContain('Disallow: /t/*/minha-agenda/');
  expect(robots).not.toMatch(/\/entrar|\/cadastro/);
  expect(await html(request, '/sitemap.xml')).toContain('/para-instituicoes</loc>');
  expect(await html(request, '/api/oai?verb=Identify')).toContain('<Identify>');
});

test('a agenda só oferece levar para o calendário o que ainda não terminou', async ({ page }) => {
  await signInWithPassword(page, { email, password: PASSWORD });
  await page.goto(`/t/${slug}/minha-agenda`);
  await expect(page.getByTestId(`exportacao-${futura}`)).toBeVisible();
  await expect(page.getByTestId(`exportacao-${passada}`)).toHaveCount(0);
});

test('o editor do certificado carrega a arte por endereço, sem embutir no HTML', async ({ page }) => {
  await signInWithPassword(page, { email, password: PASSWORD });
  await page.goto(`/t/${slug}/administracao/certificados/modelos`);
  await page.getByTestId('preset-use-classico-institucional').click();
  await page.getByTestId('template-name').fill(`Modelo F202 ${RUN_ID}`);
  await page.getByTestId('template-create-step-submit').click();
  await expect(page.getByTestId('background-file')).toBeVisible({ timeout: 30_000 });
  const editor = page.url();

  const arteJpeg = await sharp({
    create: { width: 3508, height: 2480, channels: 3, background: '#dbeafe' },
  })
    .jpeg()
    .toBuffer();
  await page.getByTestId('background-file').setInputFiles({
    name: 'arte.jpg', mimeType: 'image/jpeg', buffer: arteJpeg,
  });
  await page.getByTestId('background-submit').click();
  await expect(page.getByTestId('background-ok')).toBeVisible({ timeout: 30_000 });

  const arte = page.waitForResponse((r) => /\/certificados\/modelos\/[^/]+\/arte\?v=/.test(r.url()));
  const documento = await page.goto(editor);
  expect(await documento!.text()).not.toContain('data:image/jpeg');
  const resposta = await arte;
  expect(resposta.status()).toBe(200);
  expect(resposta.headers()['content-type']).toBe('image/jpeg');
  await expect
    .poll(() =>
      page.locator('img[src*="/arte?v="]').first().evaluate((img: HTMLImageElement) => img.naturalWidth),
    )
    .toBeGreaterThan(0);
});
