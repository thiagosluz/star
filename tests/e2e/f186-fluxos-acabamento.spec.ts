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
  openDetails,
  signOut,
} from './helpers';

const PASSWORD = 'senha-forte-e2e-2026';

function localInput(daysFromNow: number, hour: number): string {
  const target = new Date(Date.now() + daysFromNow * 86_400_000);
  const year = target.getUTCFullYear();
  const month = String(target.getUTCMonth() + 1).padStart(2, '0');
  const day = String(target.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}T${String(hour).padStart(2, '0')}:00`;
}

async function createAccount(page: Page, label: string): Promise<{ id: string; name: string; email: string }> {
  const email = `f186.${label}.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;
  const name = `${label} F186 ${RUN_ID}`;
  const res = await page.request.post('/api/auth/sign-up/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { name, email, password: PASSWORD },
  });
  expect(res.ok()).toBe(true);
  const user = await e2eDb.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  return { id: user.id, name, email };
}

async function signIn(page: Page, email: string) {
  await signOut(page);
  const res = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email, password: PASSWORD },
  });
  expect(res.ok()).toBe(true);
}

async function asTenant<T>(
  tenantId: string,
  work: (tx: Parameters<Parameters<typeof e2eDb.$transaction>[0]>[0]) => Promise<T>,
): Promise<T> {
  return e2eDb.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
    return work(tx);
  });
}

test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

test.describe('FASE 186 — acabamento dos fluxos que escrevem', () => {
  test('1. organizador: redirect pós-criação, evento no ar 4/4, fuso humano, atividade (Maratona + adicionar outra) e trilha', async ({
    page,
    context,
  }) => {
    test.setTimeout(180_000);
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], {
      origin: 'http://localhost:3000',
    });

    const tenant = await createTenant({ label: 'f186-org', name: `Instituição F186 ${RUN_ID}` });
    const dona = await createAccount(page, 'dona');
    await linkUser({ tenantId: tenant.id, userId: dona.id, kind: 'MEMBER' });
    await grantRole({ tenantId: tenant.id, userId: dona.id, role: 'OWNER' });

    await signIn(page, dona.email);

    // ── Criar evento com prazo + template → redireciona direto à raiz do evento ──
    await page.goto(`/t/${tenant.slug}/administracao/eventos/novo`);
    const formEvento = page.getByTestId('create-event');
    const eventSlug = `simposio-f186-${RUN_ID}`;
    await page.getByTestId('event-create-template-workshop_rapido').click();
    await formEvento.getByLabel('Título').fill(`Simpósio F186 ${RUN_ID}`);
    await openDetails(page, 'event-create-advanced');
    await formEvento.getByLabel('Identificador (URL)').fill(eventSlug);
    await formEvento.getByLabel('Inscrições fecham em').fill(localInput(10, 18));
    await formEvento.getByTestId('admin-submit').click();

    await expect(page).toHaveURL(
      new RegExp(`/t/${tenant.slug}/administracao/eventos/[0-9a-f-]{36}\\?`),
      { timeout: 20_000 },
    );
    await expect(page.getByTestId('event-created-notice')).toContainText('Evento criado.');
    await expect(page.getByTestId('create-event-toast')).toHaveCount(0);

    const created = await e2eDb.event.findFirstOrThrow({
      where: { tenantId: tenant.id, slug: eventSlug },
      select: { id: true },
    });

    // ── Publicar página do evento → aviso traz nome da cidade em português ──────
    await page.goto(`/t/${tenant.slug}/administracao/eventos/${created.id}/pagina`);
    const savePageForm = page.getByTestId('save-page');
    await savePageForm.getByLabel('Publicar a página agora').check();
    await savePageForm.getByTestId('admin-submit').click();

    const savePageFeedback = page.getByTestId('save-page-feedback');
    await expect(savePageFeedback).toContainText(/horário de /i, { timeout: 20_000 });
    await expect(savePageFeedback).not.toContainText('America/Bahia.');
    await expect(page.getByTestId('save-page-toast')).toHaveCount(0);

    // ── Nova atividade: Maratona no select + "Salvar e adicionar outra" + redirect ──
    await page.goto(`/t/${tenant.slug}/administracao/eventos/${created.id}/programacao/nova`);
    const formAtiv = page.getByTestId('create-activity');
    const tipoSelect = formAtiv.getByLabel('Tipo');
    await expect(tipoSelect.locator('option[value="HACKATHON"]')).toHaveText('Maratona');
    await expect(tipoSelect).not.toContainText('Hackathon');

    await formAtiv.getByLabel('Título').fill(`Maratona F186 ${RUN_ID}`);
    await tipoSelect.selectOption('HACKATHON');
    await formAtiv.getByTestId('admin-submit-stay').click();

    await expect(formAtiv.getByTestId('create-activity-feedback')).toContainText('Atividade criada.', {
      timeout: 20_000,
    });
    await expect(page).toHaveURL(new RegExp(`/programacao/nova$`));
    await expect(formAtiv.getByLabel('Título')).toHaveValue('');

    await formAtiv.getByLabel('Título').fill(`Palestra F186 ${RUN_ID}`);
    await formAtiv.getByTestId('admin-submit').click();

    await expect(page).toHaveURL(new RegExp(`/programacao\\?criada=1`), { timeout: 20_000 });
    await expect(page.getByTestId('activity-created-notice')).toContainText('Atividade criada.');
    await expect(page.getByTestId('activity-list')).toContainText('Maratona');

    // ── Trilha com Nome primeiro + chamadas sem "janela antiga" ─────────────────
    await page.goto(`/t/${tenant.slug}/administracao/eventos/${created.id}/chamadas`);
    await expect(page.getByTestId('calls-empty')).not.toContainText('janela antiga');

    await page.getByTestId('tracks-section').locator('summary').first().click();
    await openDetails(page, 'track-create');
    const trackForm = page.getByTestId('create-track');
    const nomeInput = trackForm.getByLabel('Nome');
    const slugInput = trackForm.getByLabel('Identificador');
    const orderOk = await nomeInput.evaluate(
      (el, slugEl) => Boolean(el.compareDocumentPosition(slugEl) & Node.DOCUMENT_POSITION_FOLLOWING),
      await slugInput.elementHandle(),
    );
    expect(orderOk).toBe(true);
    await nomeInput.fill('Trilha Inovação');
    await expect(slugInput).toHaveValue('trilha-inovacao');

    // ── Guia 4/4 → "Seu evento está no ar" com link e botão copiar ──────────────
    await page.goto(`/t/${tenant.slug}/administracao/eventos/${created.id}`);
    await page.getByTestId('event-launch-open-registration').click();

    const liveBanner = page.getByTestId('event-live-banner');
    await expect(liveBanner).toBeVisible({ timeout: 20_000 });
    await expect(liveBanner).toContainText('Seu evento está no ar');
    await expect(page.getByTestId('event-live-public-link')).toHaveAttribute(
      'href',
      `/t/${tenant.slug}/eventos/${eventSlug}`,
    );
    await page.getByTestId('event-live-copy-url').click();
    await expect(page.getByTestId('koveno-toast').first()).toContainText('Endereço da página copiado.');
  });

  test('2. abas de submissão/parecer/comitê, nota com vírgula, palestrante e balcão coerente', async ({
    page,
  }) => {
    test.setTimeout(180_000);

    const tenant = await createTenant({ label: 'f186-fluxos', name: `Instituição F186B ${RUN_ID}` });
    const event = await createEvent({
      tenantId: tenant.id,
      slug: `evento-f186b-${RUN_ID}`,
      title: `Congresso F186B ${RUN_ID}`,
      status: 'REGISTRATION_OPEN',
      startsAtOffsetDays: 10,
      usesCall: true,
    });
    const activity = await createActivity({
      tenantId: tenant.id,
      eventId: event.id,
      slug: `minicurso-f186b-${RUN_ID}`,
      title: `Minicurso F186B ${RUN_ID}`,
    });

    const dona = await createAccount(page, 'dona2');
    await linkUser({ tenantId: tenant.id, userId: dona.id, kind: 'MEMBER' });
    await grantRole({ tenantId: tenant.id, userId: dona.id, role: 'OWNER' });

    const revisora = await createAccount(page, 'revisora2');
    await linkUser({ tenantId: tenant.id, userId: revisora.id, kind: 'MEMBER' });
    await grantRole({ tenantId: tenant.id, userId: revisora.id, role: 'REVIEWER' });

    const participante = await createAccount(page, 'autora2');
    await linkUser({ tenantId: tenant.id, userId: participante.id, kind: 'PARTICIPANT' });
    await grantRole({ tenantId: tenant.id, userId: participante.id, role: 'PARTICIPANT' });
    await grantRole({ tenantId: tenant.id, userId: participante.id, role: 'SPEAKER' });

    const submissionId = randomUUID();
    const assignmentId = randomUUID();
    const reviewId = randomUUID();

    await asTenant(tenant.id, async (tx) => {
      await tx.registration.create({
        data: {
          id: randomUUID(),
          tenantId: tenant.id,
          eventId: event.id,
          userId: participante.id,
          status: 'CONFIRMED',
        },
      });
      await tx.registration.create({
        data: {
          id: randomUUID(),
          tenantId: tenant.id,
          eventId: event.id,
          activityId: activity.id,
          userId: participante.id,
          status: 'CONFIRMED',
        },
      });
      await tx.speakerProfile.create({
        data: {
          id: randomUUID(),
          tenantId: tenant.id,
          userId: participante.id,
          name: participante.name,
          email: participante.email,
          isConfirmed: true,
        },
      });
      await tx.submission.create({
        data: {
          id: submissionId,
          tenantId: tenant.id,
          eventId: event.id,
          protocol: `F186${RUN_ID}`.slice(0, 16).toUpperCase(),
          title: `Artigo F186 ${RUN_ID}`,
          abstract: 'Resumo do artigo submetido para validar título da aba e nota pt-BR.',
          keywords: ['ux', 'koveno'],
          status: 'UNDER_REVIEW',
          submittedById: participante.id,
          submittedAt: new Date(),
          finalScore: 80,
        },
      });
      await tx.reviewAssignment.create({
        data: {
          id: assignmentId,
          tenantId: tenant.id,
          submissionId,
          reviewerId: revisora.id,
          isBlind: true,
          status: 'SUBMITTED',
        },
      });
      await tx.review.create({
        data: {
          id: reviewId,
          tenantId: tenant.id,
          assignmentId,
          submissionId,
          reviewerId: revisora.id,
          status: 'SUBMITTED',
          submittedAt: new Date(),
          scores: { qualidade: 80 },
          weightedScore: 80,
          recommendation: 'ACCEPT',
          feedbackToAuthor: 'Excelente trabalho.',
        },
      });
    });

    // ── Autor: título da aba e nota 80,0 + Ficha de palestrante ──────────────────
    await signIn(page, participante.email);
    await page.goto(`/t/${tenant.slug}/submissoes/${submissionId}`);
    await expect(page).toHaveTitle(/^Submissão · /);
    await expect(page.locator('main')).toContainText('80,0');
    await expect(page.locator('main')).not.toContainText('80.0');

    await page.goto(`/t/${tenant.slug}/palestrante?aba=perfil`);
    await expect(page.getByRole('heading', { level: 2, name: 'Ficha de palestrante' })).toBeVisible();

    // ── Revisor: título da aba sem vazar autor + nota 80,0 ──────────────────────
    await signIn(page, revisora.email);
    await page.goto(`/t/${tenant.slug}/revisoes/${submissionId}`);
    const reviewTitle = await page.title();
    expect(reviewTitle).toMatch(/^Parecer · /);
    expect(reviewTitle).not.toContain(participante.name);
    await expect(page.locator('main')).toContainText('80,0 / 100');

    // ── Comitê + Balcão: título da aba, 80,0 e Participantes elegíveis: 1 ───────
    await signIn(page, dona.email);
    await page.goto(`/t/${tenant.slug}/comite`);
    await expect(page.locator('main')).toContainText('média 80,0');

    await page.goto(`/t/${tenant.slug}/comite/${submissionId}`);
    await expect(page).toHaveTitle(/^Análise da submissão · /);
    await expect(page.getByTestId('received-reviews')).toContainText('80,0');
    await expect(page.getByTestId('decision-form')).toContainText('média 80,0');

    await page.goto(`/t/${tenant.slug}/credenciamento?evento=${event.id}`);
    await expect(page.getByTestId('checkin-desk-summary')).toContainText(
      'Participantes elegíveis: 1 (2 inscrições)',
    );
    await expect(page.getByTestId('queue-total')).toContainText('1 participante na fila');
  });
});
