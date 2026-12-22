/**
 * FASE 188 — catraca de largura: nenhuma tela rola para o lado a 375, 800 e 1024 px.
 *
 * A segunda passada antes do piloto achou a página INTEIRA rolando para o lado em
 * Participantes, Panorama, Financeiro, Página da instituição e nos destaques da home —
 * cada uma por um motivo (item de grade com `min-width: auto` segurando um texto
 * truncado; `sr-only` absoluto escapando do contêiner que rola). Corrigir tela a tela
 * garante que a próxima tela volte a rolar; por isso a medida é feita aqui, em todas,
 * nas três larguras, públicas e autenticadas.
 *
 * A medida é a do documento (`scrollWidth > clientWidth`), que é o que o usuário sente:
 * uma tabela larga DENTRO do seu contêiner com rolagem não conta, e não deve contar.
 */
import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

import {
  RUN_ID,
  cleanupRun,
  createActivity,
  createEvent,
  createTenant,
  e2eDb,
  grantRole,
  linkUser,
  signOut,
} from './helpers';

const PASSWORD = 'senha-forte-e2e-2026';
const LARGURAS = [375, 800, 1024] as const;

async function createAccount(page: Page, label: string, name: string) {
  const email = `f188.${label}.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;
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

/**
 * Mede as rotas nas três larguras e devolve as que rolam para o lado, com o elemento
 * que mais passa da borda — é a pista que encurta a depuração quando a catraca acende.
 */
async function medir(page: Page, rotas: readonly string[]): Promise<string[]> {
  const estouros: string[] = [];
  for (const largura of LARGURAS) {
    await page.setViewportSize({ width: largura, height: 900 });
    for (const rota of rotas) {
      const resposta = await page.goto(rota, { waitUntil: 'load' });
      expect(resposta?.status(), `${rota} respondeu`).toBeLessThan(400);
      const medida = await page.evaluate(() => {
        const doc = document.documentElement;
        if (doc.scrollWidth <= doc.clientWidth) return null;
        let pior = '';
        let maior = doc.clientWidth;
        for (const el of Array.from(document.body.querySelectorAll('*'))) {
          const direita = el.getBoundingClientRect().right;
          if (direita > maior) {
            maior = direita;
            const texto = (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
            pior = `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''} «${texto}» .${String(el.className).slice(0, 60)}`;
          }
        }
        return `${doc.scrollWidth}/${doc.clientWidth} — ${pior}`;
      });
      if (medida) estouros.push(`${largura}px ${rota}: ${medida}`);
    }
  }
  return estouros;
}

test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

test.describe('FASE 188 — nenhuma tela rola para o lado', () => {
  test('telas públicas a 375, 800 e 1024 px', async ({ page }) => {
    test.setTimeout(180_000);
    const tenant = await createTenant({
      label: 'f188-pub',
      name: `Instituição de Nome Bem Comprido para Medir Larguras F188 ${RUN_ID}`,
      isPublic: true,
    });
    const event = await createEvent({
      tenantId: tenant.id,
      slug: `simposio-larguras-${RUN_ID}`,
      title: `Simpósio Internacional de Larguras, Margens e Quebras de Linha ${RUN_ID}`,
    });
    await createActivity({ tenantId: tenant.id, eventId: event.id, slug: `palestra-${RUN_ID}`, title: 'Palestra de abertura' });

    const estouros = await medir(page, [
      '/',
      '/eventos',
      '/organizacoes',
      '/validar/lote',
      '/login',
      '/signup',
      '/privacidade',
      '/ajuda',
      '/ajuda/criar-conta-e-entrar',
      `/t/${tenant.slug}`,
      `/t/${tenant.slug}/eventos/${event.slug}`,
    ]);
    expect(estouros, estouros.join('\n')).toEqual([]);
  });

  test('telas do organizador e do participante a 375, 800 e 1024 px', async ({ page }) => {
    test.setTimeout(300_000);
    const tenant = await createTenant({ label: 'f188-org', name: `Instituição F188 ${RUN_ID}` });
    const event = await createEvent({
      tenantId: tenant.id,
      slug: `congresso-larguras-${RUN_ID}`,
      title: `Congresso de Larguras e Margens ${RUN_ID}`,
    });
    await createActivity({ tenantId: tenant.id, eventId: event.id, slug: `oficina-${RUN_ID}`, title: 'Oficina de medidas' });

    const dona = await createAccount(page, 'dona', `Dona F188 ${RUN_ID}`);
    await linkUser({ tenantId: tenant.id, userId: dona.id, kind: 'MEMBER' });
    await grantRole({ tenantId: tenant.id, userId: dona.id, role: 'OWNER' });
    // Um participante com nome e e-mail longos: é o que alarga as colunas do diretório.
    const longo = await createAccount(
      page,
      'participante-com-endereco-de-email-bem-comprido',
      `Maria Aparecida dos Santos Albuquerque Figueiredo ${RUN_ID}`,
    );
    await linkUser({ tenantId: tenant.id, userId: longo.id, kind: 'PARTICIPANT' });

    await signIn(page, dona.email);
    const t = `/t/${tenant.slug}`;
    const ev = `${t}/administracao/eventos/${event.id}`;
    const estouros = await medir(page, [
      `${t}/dashboard`,
      `${t}/administracao`,
      `${t}/administracao/equipe`,
      `${t}/administracao/pagina`,
      `${t}/administracao/comunicacao`,
      `${t}/administracao/auditoria`,
      `${t}/administracao/certificados`,
      `${t}/administracao/eventos`,
      ev,
      `${ev}/dados`,
      `${ev}/programacao`,
      `${ev}/financeiro`,
      `${ev}/demandas`,
      `${ev}/demandas/colunas`,
      `${ev}/chamadas`,
      `${t}/participantes`,
      `${t}/panorama`,
      `${t}/comite`,
      `${t}/credenciamento?evento=${event.id}`,
      `${t}/explorar`,
      `${t}/minhas-inscricoes`,
      `${t}/certificados`,
      `${t}/ajuda`,
      `${t}/ajuda?perfil=organizador&busca=certificado`,
      `${t}/ajuda/emitir-certificados`,
      '/conta',
      '/conta/seguranca',
      '/conta/avisos',
      '/conta/privacidade',
    ]);
    expect(estouros, estouros.join('\n')).toEqual([]);
  });
});
