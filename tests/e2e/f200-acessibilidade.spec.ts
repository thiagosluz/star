/**
 * FASE 200 — as telas que a auditoria encontrou com barreira, medidas no navegador.
 *
 * Cada uma responde quatro perguntas: o axe acha violação WCAG AA? Há um `<main>` e um
 * `<h1>`? Todo alvo clicável tem 24 px? Alguma coisa alarga a página num celular?
 * As fixtures nascem pelos serviços reais; o que se mede aqui é a tela pronta.
 */
import AxeBuilder from '@axe-core/playwright';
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
  signInWithPassword,
} from './helpers';
import { defaultMediaKitContent } from '../../src/domain/sponsors/media-kit-rules';
import { defaultSurveyQuestions } from '../../src/domain/surveys/survey-rules';
import { createRaffle, drawRaffle } from '../../src/lib/raffles/raffle-service';
import { saveEventMediaKit } from '../../src/lib/sponsors/media-kit-service';
import { saveEventSurvey } from '../../src/lib/surveys/survey-service';

const PASSWORD = 'senha-forte-e2e-2026';

let slug: string;
let eventId: string;
let eventSlug: string;
let activityId: string;
let speakerId: string;
let raffleId: string;
let adminEmail: string;
let participantEmail: string;

test.beforeAll(async ({ playwright, baseURL }) => {
  test.setTimeout(120_000);
  const tenant = await createTenant({ label: 'f200', name: `Instituição Acessível ${RUN_ID}` });
  slug = tenant.slug;
  const event = await createEvent({ tenantId: tenant.id, slug: `evento-f200-${RUN_ID}`, title: `Congresso F200 ${RUN_ID}` });
  eventId = event.id;
  eventSlug = event.slug;
  const activity = await createActivity({ tenantId: tenant.id, eventId, slug: 'oficina-f200', title: 'Oficina F200' });
  activityId = activity.id;

  const cadastrar = async (name: string, role: 'ADMIN' | 'PARTICIPANT') => {
    const api = await playwright.request.newContext({ baseURL });
    try {
      const email = `f200.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;
      const resposta = await api.post('/api/auth/sign-up/email', {
        headers: { origin: 'http://localhost:3000' },
        data: { name, email, password: PASSWORD },
      });
      if (!resposta.ok()) throw new Error(`Falha ao cadastrar ${name}: HTTP ${resposta.status()}`);
      const user = await e2eDb.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
      await linkUser({ tenantId: tenant.id, userId: user.id, kind: role === 'ADMIN' ? 'MEMBER' : 'PARTICIPANT' });
      await grantRole({ tenantId: tenant.id, userId: user.id, role });
      return { id: user.id, email };
    } finally {
      await api.dispose();
    }
  };
  const admin = await cadastrar('Organizadora F200', 'ADMIN');
  adminEmail = admin.email;
  // Nome comprido de propósito: foi a linha do sorteado que alargou a auditoria.
  const pessoas = [
    await cadastrar('Maria Aparecida dos Santos Albuquerque de Vasconcelos', 'PARTICIPANT'),
    await cadastrar('Bento F200', 'PARTICIPANT'),
  ];
  participantEmail = pessoas[0]!.email;

  speakerId = randomUUID();
  const agora = new Date();
  await e2eDb.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true)`;
    await tx.speakerProfile.create({
      data: { id: speakerId, tenantId: tenant.id, name: 'Palestrante F200', bio: 'Uma biografia curta.' },
    });
    await tx.activitySpeaker.create({ data: { tenantId: tenant.id, activityId, speakerProfileId: speakerId, displayOrder: 0 } });
    for (const pessoa of pessoas) {
      for (const atividade of [null, activityId]) {
        await tx.registration.create({
          data: { id: randomUUID(), tenantId: tenant.id, eventId, activityId: atividade, userId: pessoa.id, status: 'CONFIRMED' },
        });
      }
      await tx.attendance.create({
        data: {
          id: randomUUID(),
          tenantId: tenant.id,
          eventId,
          activityId,
          userId: pessoa.id,
          status: 'PRESENT',
          source: 'MANUAL_STAFF',
          checkedInAt: agora,
          minutesAttended: 60,
        },
      });
    }
    // Rascunho com três blocos: a tela com mais alvos do painel é o editor cheio.
    await tx.eventPage.create({
      data: {
        tenantId: tenant.id,
        eventId,
        slug: 'principal',
        isHome: true,
        title: 'Página F200',
        isPublished: false,
        blocks: {
          create: ['Sobre', 'Como chegar', 'Contato'].map((heading, displayOrder) => ({
            tenantId: tenant.id,
            type: 'RICH_TEXT' as const,
            displayOrder,
            isVisible: true,
            content: { heading, body: 'Texto do bloco.' },
          })),
        },
      },
    });
    await tx.participantMessage.create({
      data: { id: randomUUID(), tenantId: tenant.id, userId: pessoas[0]!.id, subject: 'Recado F200', body: 'Ainda não lido.', dedupeKey: `f200:${RUN_ID}` },
    });
  });

  const base = { tenantId: tenant.id, eventId, actorId: admin.id };
  const sorteio = await createRaffle({
    ...base,
    title: 'Sorteio F200',
    scope: 'EVENT',
    minAttendanceMinutes: 0,
    winnersCount: 1,
    alternatesCount: 1,
    isPublic: true,
    allowPriorEventWinners: true,
  });
  if (!sorteio.ok) throw new Error(sorteio.message);
  raffleId = sorteio.raffleId;
  const apurado = await drawRaffle({ tenantId: tenant.id, raffleId, actorId: admin.id });
  if (!apurado.ok) throw new Error(apurado.message);

  const pesquisa = await saveEventSurvey({
    ...base,
    title: 'Como foi?',
    description: 'Conte para a organização.',
    status: 'OPEN',
    anonymousResponses: false,
    certificateGate: 'OPTIONAL',
    xpReward: 0,
    questions: [
      ...defaultSurveyQuestions(),
      { id: 'texto', label: 'O que faltou?', type: 'TEXT', required: false, options: [] },
    ],
  });
  if (!pesquisa.ok) throw new Error(pesquisa.message);

  const kit = await saveEventMediaKit({
    ...base,
    layout: 'CREATIVE',
    primaryColor: '#0f6f8c',
    secondaryColor: '#e8a33d',
    coverImageUrl: null,
    avatarImageUrl: null,
    isPublished: true,
    content: defaultMediaKitContent({ brandName: 'Congresso F200' }),
  });
  if (!kit.ok) throw new Error(kit.message);
});

test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

/** Mede a tela aberta e devolve tudo o que está errado — a falha já diz o que corrigir. */
async function problemasDa(page: Page): Promise<string[]> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important}' });

  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  const violacoes = axe.violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`));

  const estrutura = await page.evaluate(() => {
    const achados: string[] = [];
    const contar = (seletor: string) => document.querySelectorAll(seletor).length;
    if (contar('main') !== 1) achados.push(`${contar('main')} <main>`);
    if (contar('h1') !== 1) achados.push(`${contar('h1')} <h1>`);
    const rodapes = [...document.querySelectorAll('footer')].filter((f) => !f.closest('main,article,section,aside')).length;
    if (rodapes > 1) achados.push(`${rodapes} rodapés de página`);

    let anterior = 0;
    for (const titulo of document.querySelectorAll('h1,h2,h3,h4,h5,h6')) {
      if (!titulo.checkVisibility()) continue;
      const nivel = Number(titulo.tagName[1]);
      if (nivel > anterior + 1) achados.push(`título pula de h${anterior} para h${nivel}: ${titulo.textContent?.trim()}`);
      anterior = nivel;
    }

    // Link no meio da frase é isento (WCAG 2.5.8); campo dentro do rótulo mede o rótulo.
    for (const alvo of document.querySelectorAll('a[href],button,input:not([type=hidden]),select,summary')) {
      if (!alvo.checkVisibility() || getComputedStyle(alvo).display === 'inline') continue;
      const caixa = (alvo.closest('label') ?? alvo).getBoundingClientRect();
      if (caixa.width <= 1 || caixa.height <= 1 || alvo.classList.contains('sr-only')) continue;
      if (caixa.width < 23.5 || caixa.height < 23.5) {
        const nome = alvo.getAttribute('aria-label') ?? alvo.textContent?.trim().slice(0, 40);
        achados.push(`alvo de ${Math.round(caixa.width)}x${Math.round(caixa.height)}: ${alvo.tagName} "${nome}"`);
      }
    }
    return achados;
  });

  await page.setViewportSize({ width: 375, height: 800 });
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await page.setViewportSize({ width: 1280, height: 900 });
  return [...violacoes, ...estrutura, ...(sobra > 0 ? [`rola ${sobra} px para o lado em 375 px`] : [])];
}

async function conferir(page: Page, telas: readonly { caminho: string; pronta: string }[]): Promise<void> {
  for (const { caminho, pronta } of telas) {
    await page.goto(caminho);
    await expect(page.getByTestId(pronta).first(), caminho).toBeVisible({ timeout: 20_000 });
    expect.soft(await problemasDa(page), caminho).toEqual([]);
  }
}

test('telas públicas: instituição, evento, palestrante, mídia kit e as três do sorteio', async ({ page }) => {
  test.setTimeout(150_000);
  const evento = `/t/${slug}/eventos/${eventSlug}`;
  await conferir(page, [
    { caminho: `/t/${slug}`, pronta: 'tenant-page-footer' },
    { caminho: evento, pronta: 'public-raffle-results' },
    { caminho: `${evento}/palestrantes/${speakerId}`, pronta: 'speaker-name' },
    { caminho: `${evento}/midiakit`, pronta: 'mediakit-preview' },
    { caminho: `${evento}/sorteios/${raffleId}`, pronta: 'raffle-result-title' },
    { caminho: `${evento}/sorteios/${raffleId}/auditoria`, pronta: 'audit-rounds' },
    { caminho: `${evento}/sorteios/${raffleId}/palco`, pronta: 'raffle-stage' },
  ]);
});

test('telas da organização: pesquisa, mídia kit, inscritos da atividade e editor da página', async ({ page }) => {
  test.setTimeout(150_000);
  await signInWithPassword(page, { email: adminEmail, password: PASSWORD });
  const evento = `/t/${slug}/administracao/eventos/${eventId}`;
  await conferir(page, [
    { caminho: `${evento}/pesquisa`, pronta: 'survey-save' },
    { caminho: `${evento}/midiakit`, pronta: 'mediakit-save' },
    { caminho: `${evento}/programacao/${activityId}/inscritos`, pronta: 'activity-roster-filters' },
    { caminho: `${evento}/pagina`, pronta: 'block-editor' },
  ]);

  // A tela abre na primeira aba; os campos sem nome estavam espalhados pelas outras.
  await page.goto(`${evento}/midiakit`);
  for (const aba of ['profile', 'metrics', 'demographics', 'portfolio', 'commercial', 'contact', 'inquiries']) {
    await page.getByTestId(`mediakit-tab-${aba}`).click();
    await expect(page.getByTestId(`mediakit-tab-${aba}`)).toHaveAttribute('aria-selected', 'true');
    expect.soft(await problemasDa(page), `mídia kit, aba ${aba}`).toEqual([]);
  }

  // O filtro é navegação: o link escolhido diz que é o atual.
  await page.goto(`${evento}/programacao/${activityId}/inscritos`);
  const filtro = page.getByRole('navigation', { name: 'Filtrar por situação' });
  await expect(filtro.locator('[aria-current="page"]')).toHaveCount(1);
  await expect(page.getByRole('tablist')).toHaveCount(0);
});

test('telas do participante: pesquisa, inscrições e mensagens', async ({ page }) => {
  test.setTimeout(120_000);
  await signInWithPassword(page, { email: participantEmail, password: PASSWORD });
  await conferir(page, [
    { caminho: `/t/${slug}/eventos/${eventSlug}/pesquisa`, pronta: 'survey-submit' },
    { caminho: `/t/${slug}/minhas-inscricoes`, pronta: 'my-registrations' },
    { caminho: `/t/${slug}/minhas-mensagens`, pronta: 'inbox-list' },
  ]);
});
