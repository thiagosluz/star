import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

import { RUN_ID, cleanupRun, createActivity, createEvent, createTenant, e2eDb, grantRole, linkUser, signOut } from './helpers';

const PASSWORD = 'senha-forte-e2e-2026';

/**
 * FASE 184 — P1 do participante, da equipe e do convidado, no navegador:
 *  1. a confirmação da inscrição leva aos minicursos, e o minicurso não pede o
 *     consentimento de novo (ADR-658);
 *  2. "Minhas inscrições" não conta a palestra incluída nem oferece "Cancelar" nela;
 *  3. o painel diz o próximo compromisso e o título não depende do gênero do nome
 *     (ADR-652/653);
 *  4. "Eventos" no menu fica dentro da conta (ADR-655);
 *  5. a equipe do evento entra no lado "Equipe" e o balcão mostra só a leitura,
 *     com o resto em "Configurar balcão" (ADR-654/659);
 *  6. o convite pendente oferece "Reenviar o convite" (ADR-652).
 */
test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

async function createAccount(page: Page, label: string): Promise<{ id: string; email: string }> {
  const email = `f184.${label}.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;
  const cadastro = await page.request.post('/api/auth/sign-up/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { name: `${label} F184 ${RUN_ID}`, email, password: PASSWORD },
  });
  expect(cadastro.ok()).toBe(true);
  const user = await e2eDb.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  return { id: user.id, email };
}

async function signIn(page: Page, email: string) {
  await signOut(page);
  const login = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email, password: PASSWORD },
  });
  expect(login.ok()).toBe(true);
}

test('FASE 184: o caminho do participante, da equipe e do convidado', async ({ page }) => {
  test.setTimeout(180_000);

  const tenant = await createTenant({ label: 'f184', name: `Instituição F184 ${RUN_ID}` });
  const event = await createEvent({
    tenantId: tenant.id,
    slug: `simposio-f184-${RUN_ID}`,
    title: `Simpósio F184 ${RUN_ID}`,
    startsAtOffsetDays: 1,
  });
  const palestra = await createActivity({
    tenantId: tenant.id,
    eventId: event.id,
    slug: `palestra-f184-${RUN_ID}`,
    title: `Palestra aberta F184 ${RUN_ID}`,
    type: 'LECTURE',
    requiresRegistration: false,
    startsAtOffsetDays: 3,
  });
  const minicurso = await createActivity({
    tenantId: tenant.id,
    eventId: event.id,
    slug: `minicurso-f184-${RUN_ID}`,
    title: `Minicurso F184 ${RUN_ID}`,
    type: 'MINI_COURSE',
    requiresRegistration: true,
    capacity: 30,
    startsAtOffsetDays: 2,
  });

  const participante = await createAccount(page, 'participante');
  await linkUser({ tenantId: tenant.id, userId: participante.id, kind: 'PARTICIPANT' });
  await grantRole({ tenantId: tenant.id, userId: participante.id, role: 'PARTICIPANT' });
  await signIn(page, participante.email);

  // ── 1. A confirmação leva ao minicurso, e o minicurso não pergunta de novo ──
  await page.goto(`/t/${tenant.slug}/eventos/${event.slug}/inscricao`);
  await page.getByRole('checkbox', { name: /tratamento dos meus dados/i }).check();
  await page.getByRole('button', { name: /confirmar inscrição no evento/i }).click();
  const proximos = page.getByTestId('enrolled-next-individual');
  await expect(proximos).toBeVisible({ timeout: 30_000 });
  await proximos.getByRole('link', { name: `Inscrever-se em ${minicurso.title}` }).click();

  await expect(page).toHaveURL(new RegExp(`/atividades/${minicurso.slug}$`));
  await expect(page.getByTestId('registration-consent-reused')).toContainText('já foram registrados');
  await expect(page.getByRole('checkbox', { name: /autorizo o tratamento/i })).toHaveCount(0);
  await page.getByRole('button', { name: /confirmar inscrição/i }).click();
  await expect(page.getByTestId('registration-status')).toContainText(/inscrição confirmada/i, { timeout: 15_000 });

  const linhaDoMinicurso = await e2eDb.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true)`;
    return tx.registration.findFirstOrThrow({
      where: { userId: participante.id, activityId: minicurso.id },
      select: { consentData: true },
    });
  });
  expect(linhaDoMinicurso.consentData).toBe(true);

  // ── 2. A palestra incluída não conta como escolha nem oferece "Cancelar" ─────
  await page.goto(`/t/${tenant.slug}/minhas-inscricoes`);
  const resumo = page.getByTestId('my-registrations-summary');
  await expect(resumo).toContainText('2 inscrições');
  await expect(page.getByTestId('my-registrations-included')).toContainText('+ 1 atividade incluída pelo evento');
  const linhaDaPalestra = page.getByTestId('my-registration').filter({ hasText: palestra.title });
  await expect(linhaDaPalestra.getByTestId('registration-included-note')).toBeVisible();
  await expect(linhaDaPalestra.getByRole('button', { name: /cancelar/i })).toHaveCount(0);

  // ── 3. O painel responde "o que eu faço agora?" ─────────────────────────────
  await page.goto(`/t/${tenant.slug}/dashboard`);
  await expect(page.getByRole('heading', { level: 1, name: `Painel · ${tenant.name}` })).toBeVisible();
  const compromisso = page.getByTestId('dashboard-next-commitment');
  await expect(compromisso).toContainText('Seu próximo compromisso');
  await expect(compromisso).toContainText(minicurso.title);
  await expect(compromisso.getByRole('link', { name: 'Ver minha agenda' })).toHaveAttribute(
    'href',
    `/t/${tenant.slug}/minha-agenda?evento=${event.id}`,
  );

  // ── 4. "Eventos" fica dentro da conta ───────────────────────────────────────
  await page.goto(`/t/${tenant.slug}/explorar`);
  await expect(page.getByTestId('explore-events')).toContainText(event.title);
  await expect(page.getByRole('link', { name: 'Eventos', exact: true }).first()).toHaveAttribute(
    'href',
    `/t/${tenant.slug}/explorar`,
  );

  // ── 5. A equipe do evento começa no lado "Equipe" e o balcão é a leitura ─────
  const equipe = await createAccount(page, 'equipe');
  await linkUser({ tenantId: tenant.id, userId: equipe.id, kind: 'MEMBER' });
  await grantRole({ tenantId: tenant.id, userId: equipe.id, role: 'STAFF', scope: 'EVENT', eventId: event.id });
  await signIn(page, equipe.email);

  await page.goto(`/t/${tenant.slug}/dashboard`);
  await expect(page.getByTestId('nav-view-organizador').first()).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('nav-view-organizador').first()).toContainText('Equipe');

  await page.goto(`/t/${tenant.slug}/credenciamento?evento=${event.id}`);
  await expect(page.getByTestId('monitor-code')).toBeVisible();
  const ajustes = page.getByTestId('monitor-settings');
  await expect(ajustes).not.toHaveAttribute('open', '');
  await expect(page.getByTestId('monitor-settings-summary')).toContainText('Configurar balcão');
  await expect(page.getByTestId('monitor-mode-selector')).toBeHidden();
  await page.getByTestId('monitor-settings-summary').click();
  await expect(page.getByTestId('monitor-mode-selector')).toBeVisible();

  // ── 6. O convite pendente tem caminho ───────────────────────────────────────
  const convidada = await createAccount(page, 'convidada');
  await linkUser({ tenantId: tenant.id, userId: convidada.id, status: 'INVITED' });
  await grantRole({ tenantId: tenant.id, userId: convidada.id, role: 'REVIEWER' });
  await signIn(page, convidada.email);

  await page.goto('/selecionar-instituicao');
  const linha = page.getByTestId('tenant-options').locator('li', { hasText: tenant.name });
  await expect(linha.getByTestId('tenant-invite-hint')).toContainText('abra o link do e-mail para aceitar');
  await linha.getByTestId('tenant-invite-resend').click();
  // Sem convite gravado para o endereço, o servidor diz isso — e não finge que enviou.
  await expect(linha.getByTestId('tenant-invite-resend-feedback')).toContainText('Não há convite em aberto', {
    timeout: 15_000,
  });
});
