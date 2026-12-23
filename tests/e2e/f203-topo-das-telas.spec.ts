/**
 * FASE 203 — o topo das telas, medido no navegador.
 *
 * Percorre TODOS os itens do menu e as áreas do evento: o nome do menu é o título, o ícone é o
 * mesmo, o título fica na mesma altura, há 32 px até o conteúdo e os botões ficam à direita no
 * computador e abaixo do texto no celular.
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
  signInWithPassword,
} from './helpers';

const PASSWORD = 'senha-forte-e2e-2026';
const EVENTO = `Congresso F203 ${RUN_ID}`;

let slug: string;
let eventId: string;
let email: string;

test.beforeAll(async ({ playwright, baseURL }) => {
  const tenant = await createTenant({ label: 'f203', name: `Instituição F203 ${RUN_ID}` });
  slug = tenant.slug;
  eventId = (await createEvent({ tenantId: tenant.id, slug: `evento-f203-${RUN_ID}`, title: EVENTO })).id;

  const api = await playwright.request.newContext({ baseURL });
  try {
    email = `f203.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;
    const resposta = await api.post('/api/auth/sign-up/email', {
      headers: { origin: 'http://localhost:3000' },
      data: { name: 'Dona F203', email, password: PASSWORD },
    });
    if (!resposta.ok()) throw new Error(`Falha no cadastro: HTTP ${resposta.status()}`);
    const user = await e2eDb.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    await linkUser({ tenantId: tenant.id, userId: user.id, kind: 'MEMBER' });
    for (const role of ['OWNER', 'PARTICIPANT', 'REVIEWER'] as const) {
      await grantRole({ tenantId: tenant.id, userId: user.id, role });
    }
  } finally {
    await api.dispose();
  }
});

test.afterAll(cleanupRun);

test.beforeEach(async ({ page }) => {
  expect((await signInWithPassword(page, { email, password: PASSWORD })).ok()).toBe(true);
});

interface Medida {
  titulo: string;
  linha: string | null;
  icone: { nome: string; largura: number; cor: string } | null;
  marca: string;
  topo: number;
  respiro: number | null;
  trilha: boolean;
  linhasDaDescricao: number;
  acoes: 'direita' | 'abaixo' | null;
}

/** Tudo o que a regra promete, lido do que o navegador desenhou. */
async function medir(page: Page, url: string): Promise<Medida> {
  await page.goto(url);
  await expect(page.locator('main header h1').first()).toBeVisible();
  return page.evaluate(() => {
    const h1 = document.querySelector<HTMLElement>('main header h1')!;
    const header = h1.closest('header')!;
    const svg = h1.parentElement!.querySelector<SVGElement>(':scope > svg');
    const texto = h1.parentElement!.parentElement!;
    const acoes = texto.nextElementSibling;
    const descricao = [...texto.querySelectorAll<HTMLElement>(':scope > p')].at(-1);
    const temDescricao = descricao?.previousElementSibling?.contains(h1) ? descricao : null;
    let seguinte = header.nextElementSibling;
    while (seguinte && seguinte.getBoundingClientRect().height === 0) seguinte = seguinte.nextElementSibling;
    const amostra = document.createElement('i');
    amostra.className = 'text-primary';
    header.append(amostra);
    const marca = getComputedStyle(amostra).color;
    amostra.remove();
    const caixaDoTexto = texto.getBoundingClientRect();
    const caixaDasAcoes = acoes?.getBoundingClientRect();
    return {
      titulo: h1.textContent ?? '',
      linha: texto.firstElementChild?.tagName === 'P' ? texto.firstElementChild.textContent : null,
      icone: svg
        ? {
            nome: [...svg.classList].filter((classe) => classe.startsWith('lucide-')).sort().join(' '),
            largura: svg.getBoundingClientRect().width,
            cor: getComputedStyle(svg).color,
          }
        : null,
      marca,
      topo: Math.round(h1.getBoundingClientRect().top + window.scrollY),
      respiro: seguinte
        ? Math.round(seguinte.getBoundingClientRect().top - header.getBoundingClientRect().bottom)
        : null,
      trilha: header.querySelector('nav') !== null,
      linhasDaDescricao: temDescricao ? Math.round(temDescricao.getBoundingClientRect().height / 20) : 0,
      acoes: caixaDasAcoes
        ? caixaDasAcoes.left >= caixaDoTexto.right - 1
          ? ('direita' as const)
          : ('abaixo' as const)
        : null,
    };
  });
}

function conferirPadrao(medida: Medida, tela: string) {
  expect.soft(medida.icone?.largura, `${tela}: tamanho do ícone`).toBe(24);
  expect.soft(medida.icone?.cor, `${tela}: cor do ícone`).toBe(medida.marca);
  expect.soft(medida.linha, `${tela}: linha acima do título`).toBeTruthy();
  expect.soft(medida.respiro, `${tela}: distância até o conteúdo`).toBe(32);
  expect.soft(medida.linhasDaDescricao, `${tela}: linhas da descrição`).toBeLessThanOrEqual(2);
  expect.soft(medida.acoes, `${tela}: botões`).not.toBe('abaixo');
}

test('cada item do menu abre a tela com o mesmo nome, o mesmo ícone e na mesma altura', async ({ page }) => {
  test.setTimeout(180_000);
  const itens: { href: string; nome: string; icone: string }[] = [];

  /** Os dois modos do menu, porque cada um mostra um lado. */
  for (const partida of ['/dashboard', '/minhas-inscricoes', '/administracao']) {
    await page.goto(`/t/${slug}${partida}`);
    await expect(page.locator('main header h1').first()).toBeVisible();
    for (const modo of [null, 'participante', 'organizador'] as const) {
      if (modo) {
        const botao = page.getByTestId(`nav-view-${modo}`).first();
        if ((await botao.count()) === 0) continue;
        await botao.click();
        await expect(botao).toHaveAttribute('aria-pressed', 'true');
      }
      const vistos = await page.locator('aside nav a[href^="/t/"]').evaluateAll((links) =>
        links.map((link) => ({
          href: link.getAttribute('href') ?? '',
          nome: link.querySelector('span')?.textContent?.trim() || (link.textContent ?? '').trim(),
          icone: [...(link.querySelector('svg')?.classList ?? [])]
            .filter((classe) => classe.startsWith('lucide-'))
            .sort()
            .join(' '),
        })),
      );
      for (const item of vistos) {
        if (item.icone && !itens.some((outro) => outro.href === item.href)) itens.push(item);
      }
    }
  }
  expect(itens.length, itens.map((item) => item.nome).join(', ')).toBeGreaterThan(20);

  const alturas = new Map<number, string[]>();
  for (const item of itens) {
    const medida = await medir(page, item.href);
    expect.soft(medida.titulo, item.href).toBe(item.nome);
    expect.soft(medida.icone?.nome, `${item.nome}: ícone`).toBe(item.icone);
    expect.soft(medida.trilha, `${item.nome}: item do menu não tem trilha`).toBe(false);
    conferirPadrao(medida, item.nome);
    alturas.set(medida.topo, [...(alturas.get(medida.topo) ?? []), item.nome]);
  }
  expect([...alturas.entries()], 'o título não muda de altura entre itens do menu').toHaveLength(1);
});

test('dentro do evento, a linha de cima é o nome do evento e a trilha passa por ele', async ({ page }) => {
  test.setTimeout(180_000);
  const areas = [
    'dados', 'formulario', 'api', 'programacao', 'programacao/nova', 'salas', 'chamadas', 'chamadas/nova', 'equipes',
    'financeiro', 'pagina', 'pagina/midia', 'patrocinadores', 'patrocinadores/novo', 'patrocinadores/cotas/nova',
    'midiakit', 'palestrantes', 'palestrantes/novo', 'participantes', 'confirmacoes', 'demandas', 'demandas/colunas',
    'sorteios', 'certificados', 'certificados/modelos', 'anais', 'reconhecimento', 'pesquisa', 'cracha-verso',
  ];
  const alturas = new Set<number>();
  for (const area of areas) {
    const medida = await medir(page, `/t/${slug}/administracao/eventos/${eventId}/${area}`);
    expect.soft(medida.linha, area).toBe(EVENTO);
    expect.soft(medida.trilha, area).toBe(true);
    if (area !== 'cracha-verso') {
      await expect
        .soft(page.locator('main header nav').getByRole('link', { name: EVENTO, exact: true }), area)
        .toHaveCount(1);
    }
    conferirPadrao(medida, area);
    alturas.add(medida.topo);
  }
  expect([...alturas], 'o título não muda de altura entre as telas do evento').toHaveLength(1);
});

test('no celular, os botões ficam abaixo do texto e nada rola para o lado', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  for (const rota of ['/administracao/eventos', '/participantes', `/administracao/eventos/${eventId}/pagina`]) {
    const medida = await medir(page, `/t/${slug}${rota}`);
    expect.soft(medida.acoes, rota).toBe('abaixo');
    expect.soft(medida.icone?.largura, rota).toBe(24);
    const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect.soft(sobra, rota).toBeLessThanOrEqual(0);
  }
});
