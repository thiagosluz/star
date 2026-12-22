import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { RUN_ID, cleanupRun, createEvent, createTenant, e2eDb } from './helpers';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  FASE 173 · O TEMA NÃO PRODUZ PÁGINA ILEGÍVEL · O AVISO DE COOKIES É UMA FAIXA
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 *  O defeito: com uma cor principal clara (amarelo, por exemplo), o rótulo BRANCO fixo
 *  do topo e do botão sumia. A régua aqui é o que o navegador PINTOU — a cor computada
 *  do topo, convertida em pixel e comparada pela conta do WCAG contra as duas pontas do
 *  degradê —, e não a variável que o servidor declarou.
 */
const TENANT_LABEL = `f173-tema-${RUN_ID}`;
const AMARELO = '#fde047';
const DESTAQUE_CLARO = '#fef9c3';

let tenantSlug: string;
let eventoAmarelo: string;

/** Converte qualquer cor CSS em [r, g, b] pelo pixel que ela pinta (oklch/lab incluídos). */
function pixel(page: Page, cor: string): Promise<[number, number, number]> {
  return page.evaluate((valor) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const contexto = canvas.getContext('2d')!;
    contexto.fillStyle = valor;
    contexto.fillRect(0, 0, 1, 1);
    const [r, g, b] = contexto.getImageData(0, 0, 1, 1).data;
    return [r, g, b] as [number, number, number];
  }, cor);
}

function luminancia([r, g, b]: [number, number, number]): number {
  const canal = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b);
}

function contraste(a: [number, number, number], b: [number, number, number]): number {
  const [la, lb] = [luminancia(a), luminancia(b)];
  const claro = Math.max(la, lb);
  const escuro = Math.min(la, lb);
  return (claro + 0.05) / (escuro + 0.05);
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  const tenant = await createTenant({ label: TENANT_LABEL, name: `Instituição do tema claro ${RUN_ID}` });
  tenantSlug = tenant.slug;

  const evento = await createEvent({
    tenantId: tenant.id,
    slug: `amarelo-${RUN_ID}`,
    title: `Festival amarelo ${RUN_ID}`,
    summary: 'Evento cujo organizador escolheu uma cor principal clara.',
  });
  eventoAmarelo = evento.slug;

  await e2eDb.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true)`;
    await tx.event.update({
      where: { id: evento.id },
      data: {
        theme: { primaryColor: AMARELO, accentColor: DESTAQUE_CLARO, heroStyle: 'gradient', colorMode: 'light' },
      },
    });
  });
});

test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

test('1. cor principal clara: o título do topo é legível sobre as duas pontas do degradê', async ({ page }) => {
  await page.goto(`/t/${tenantSlug}/eventos/${eventoAmarelo}`);

  const topo = page.locator('.ef-hero-gradient').first();
  await expect(topo).toBeVisible();

  const rotulo = await pixel(page, await topo.evaluate((el) => getComputedStyle(el).color));
  expect(rotulo, 'o rótulo deixou de ser o branco fixo').not.toEqual([255, 255, 255]);

  // O fim do degradê é a mesma conta do CSS: 55% da principal com o destaque.
  const fim = await pixel(page, `color-mix(in srgb, ${AMARELO} 55%, ${DESTAQUE_CLARO})`);
  const pior = Math.min(contraste(rotulo, await pixel(page, AMARELO)), contraste(rotulo, fim));
  expect(pior, `contraste do título medido em ${pior.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
});

test('2. o aviso de cookies é uma faixa curta, sem nome técnico, com as duas escolhas', async ({ page }) => {
  await page.context().clearCookies();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');

  const banner = page.getByTestId('cookie-consent-banner');
  await expect(banner).toBeVisible();
  await expect(banner).not.toContainText('ef_tema');
  await expect(banner).not.toContainText('ef_nav');
  await expect(banner.getByTestId('cookie-consent-essential')).toHaveText('Só essenciais');
  await expect(banner.getByTestId('cookie-consent-all')).toHaveText('Aceitar preferências');
  await expect(banner.getByTestId('cookie-banner-privacy-link')).toHaveAttribute('href', '/privacidade#cookies');

  const desktop = (await banner.boundingBox())!;
  expect(desktop.height, `altura no computador: ${desktop.height}px (uma linha)`).toBeLessThanOrEqual(64);

  await page.setViewportSize({ width: 390, height: 844 });
  const celular = (await banner.boundingBox())!;
  expect(celular.height, `altura no celular: ${celular.height}px`).toBeLessThanOrEqual(120);
  // No fluxo, no topo: a faixa não flutua sobre o conteúdo nem sobre a barra do celular.
  expect(celular.y, 'a faixa abre a página').toBeLessThanOrEqual(8);
  expect(await banner.evaluate((el) => getComputedStyle(el).position)).toBe('static');

  // Nada muda no que é gravado: a escolha continua a mesma de antes.
  await page.getByTestId('cookie-consent-essential').click();
  await expect(banner).toBeHidden();
  const cookies = await page.context().cookies();
  expect(cookies.find((c) => c.name === 'ef_consentimento')?.value).toContain('ESSENTIAL_ONLY');
});

for (const modo of ['claro', 'escuro'] as const) {
  test(`3. axe no modo ${modo}: a faixa de cookies e o topo amarelo sem violação AA`, async ({ page, baseURL }) => {
    await page.context().clearCookies();
    await page.context().addCookies([{ name: 'ef_tema', value: modo, url: baseURL! }]);
    await page.goto(`/t/${tenantSlug}/eventos/${eventoAmarelo}`);
    await expect(page.getByTestId('cookie-consent-banner')).toBeVisible();

    const resultado = await new AxeBuilder({ page })
      .include('[data-testid="cookie-consent-banner"]')
      .include('.ef-hero-gradient')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();

    expect(
      resultado.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`),
    ).toEqual([]);
  });
}
