/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  E2E — FASE 153: Pesquisa de Satisfação Pós-Evento (Construtor + Resposta + XP)
 *
 *  Prova na interface real + banco real:
 *    1. Organização acessa "Pesquisa de satisfação" pelo cartão em Resultado na
 *       raiz do evento, configura e abre a pesquisa (`SOFT_PROMPT`, +50 XP);
 *    2. Participante inscrito abre `/certificados`, vê o banner convidativo da
 *       pesquisa, responde (NPS 10, 5 estrelas, acertos e melhorias) e recebe
 *       confirmação com crédito de +50 XP;
 *    3. Organização recarrega o painel e enxerga `1` resposta e NPS `+100`.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';

import {
  RUN_ID,
  cleanupRun,
  createEvent,
  createTenant,
  e2eDb,
  grantRole,
  linkUser,
  signOut,
} from './helpers';

const PASSWORD = 'senha-forte-e2e-2026';

test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

async function criarUsuario(
  page: import('@playwright/test').Page,
  tenantId: string,
  opts: { prefix: string; name: string; role: 'ADMIN' | 'PARTICIPANT' },
): Promise<{ id: string; email: string }> {
  const email = `${opts.prefix}.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;
  const response = await page.request.post('/api/auth/sign-up/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { name: opts.name, email, password: PASSWORD },
  });
  if (!response.ok()) throw new Error(`Falha ao cadastrar usuário: HTTP ${response.status()}`);

  const user = await e2eDb.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  await linkUser({
    tenantId,
    userId: user.id,
    kind: opts.role === 'ADMIN' ? 'MEMBER' : 'PARTICIPANT',
  });
  await grantRole({ tenantId, userId: user.id, role: opts.role });
  return { id: user.id, email };
}

test('FASE 153: configurar pesquisa pós-evento, exibir convite em certificados e registrar resposta com XP', async ({
  page,
}) => {
  test.setTimeout(180_000);

  const tenant = await createTenant({
    label: 'f153-pesquisa',
    name: `Instituição Pesquisa ${RUN_ID}`,
  });

  const event = await createEvent({
    tenantId: tenant.id,
    slug: `evento-pesquisa-${RUN_ID}`,
    title: `Fórum Pós-Evento ${RUN_ID}`,
  });

  const admin = await criarUsuario(page, tenant.id, {
    prefix: 'f153.admin',
    name: `Admin Pesquisa ${RUN_ID}`,
    role: 'ADMIN',
  });

  const participant = await criarUsuario(page, tenant.id, {
    prefix: 'f153.part',
    name: `Participante Pesquisa ${RUN_ID}`,
    role: 'PARTICIPANT',
  });

  // Inscreve o participante no evento para torná-lo elegível à pesquisa
  await e2eDb.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true)`;
    await tx.registration.create({
      data: {
        id: randomUUID(),
        tenantId: tenant.id,
        eventId: event.id,
        userId: participant.id,
        status: 'CONFIRMED',
      },
    });
  });

  // 1) Admin entra, abre raiz do evento e clica no cartão "Pesquisa de satisfação" em Resultado
  await signOut(page);
  const adminLogin = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email: admin.email, password: PASSWORD },
  });
  expect(adminLogin.ok()).toBe(true);

  await page.goto(`/t/${tenant.slug}/administracao/eventos/${event.id}`);
  await page.getByTestId('event-area-pesquisa').click();
  await expect(page).toHaveURL(new RegExp(`/administracao/eventos/${event.id}/pesquisa$`));

  // Abre a pesquisa com SOFT_PROMPT e +50 XP
  await page.getByTestId('survey-status-select').selectOption('OPEN');
  await page.getByTestId('survey-gate-soft_prompt').check();
  await page.getByTestId('survey-xp-input').fill('50');
  await page.getByTestId('survey-save').click();
  await expect(page.getByTestId('survey-save-feedback')).toContainText('Pesquisa salva e aberta');

  // 2) Participante entra, vai em /certificados, vê convite da pesquisa e responde
  await signOut(page);
  const partLogin = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email: participant.email, password: PASSWORD },
  });
  expect(partLogin.ok()).toBe(true);

  await page.goto(`/t/${tenant.slug}/certificados`);
  const promptBanner = page.getByTestId(`certificate-survey-prompt-${event.slug}`);
  await expect(promptBanner).toBeVisible();
  await promptBanner.getByRole('link', { name: 'Responder pesquisa' }).click();
  await expect(page).toHaveURL(new RegExp(`/eventos/${event.slug}/pesquisa$`));

  await page.getByTestId('survey-nps-10').click();
  await page.getByTestId('survey-overall-5').click();
  await page.getByTestId('survey-highlights').fill('Excelente organização e palestrantes!');
  await page.getByTestId('survey-improvements').fill('Mais tempo para networking nos intervalos.');
  await page.getByTestId('survey-submit').click();

  await expect(page.getByTestId('survey-already-responded')).toContainText('+50 XP');

  // Confirma no banco real que o XP foi creditado idempotentemente
  const xpRow = await e2eDb.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true)`;
    return tx.xpTransaction.findFirst({
      where: { tenantId: tenant.id, userId: participant.id, eventId: event.id },
      select: { amount: true },
    });
  });
  expect(xpRow?.amount).toBe(50);

  // 3) Admin reentra e vê 1 resposta + NPS +100
  await signOut(page);
  const adminRelogin = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email: admin.email, password: PASSWORD },
  });
  expect(adminRelogin.ok()).toBe(true);

  await page.goto(`/t/${tenant.slug}/administracao/eventos/${event.id}/pesquisa`);
  await expect(page.getByTestId('survey-total-responses')).toHaveText('1');
  await expect(page.getByTestId('survey-nps-score')).toHaveText('+100');
});
