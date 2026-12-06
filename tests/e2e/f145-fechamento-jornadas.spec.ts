/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  E2E — FASE 145: Fechamento de Jornadas (Sucessos Acionáveis, CTA Consciente
 *  e Empty States com Próximo Passo · ADR-544)
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { expect, test } from '@playwright/test';

import {
  RUN_ID,
  cleanupRun,
  createEvent,
  createTenant,
  e2eDb,
  grantRole,
  linkUser,
  signOut,
  uniqueEmail,
} from './helpers';

const PASSWORD = 'senha-forte-e2e-2026';

let tenantSlug: string;
let tenantId: string;
let eventSlug: string;
let ownerEmail: string;
let participantEmail: string;

test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

async function signUp(
  api: import('@playwright/test').APIRequestContext,
  name: string,
): Promise<{ id: string; email: string }> {
  const email = uniqueEmail('f145');
  const res = await api.post('/api/auth/sign-up/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { name, email, password: PASSWORD },
  });
  if (!res.ok()) {
    throw new Error(`Falha ao cadastrar ${name}: HTTP ${res.status()} ${await res.text()}`);
  }
  const user = await e2eDb.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  return { id: user.id, email };
}

test.beforeAll(async ({ playwright, baseURL }) => {
  const api = await playwright.request.newContext({ baseURL });

  try {
    const tenant = await createTenant({ label: 'f145-ux', name: `Instituição F145 ${RUN_ID}` });
    tenantId = tenant.id;
    tenantSlug = tenant.slug;

    eventSlug = `congresso-f145-${RUN_ID}`;
    await createEvent({
      tenantId,
      slug: eventSlug,
      title: `Congresso F145 ${RUN_ID}`,
    });

    const owner = await signUp(api, 'Organizadora F145');
    ownerEmail = owner.email;
    await linkUser({ userId: owner.id, tenantId, kind: 'MEMBER' });
    await grantRole({ userId: owner.id, tenantId, role: 'OWNER', scope: 'TENANT' });

    const participant = await signUp(api, 'Participante F145');
    participantEmail = participant.email;
    await linkUser({ userId: participant.id, tenantId, kind: 'PARTICIPANT' });
    await grantRole({ userId: participant.id, tenantId, role: 'PARTICIPANT', scope: 'TENANT' });
  } finally {
    await api.dispose();
  }
});

test('FASE 145 — empty state de /meu-cracha, sucesso acionável na inscrição e CTA consciente na página pública', async ({
  page,
}) => {
  await signOut(page);
  const login = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email: participantEmail, password: PASSWORD },
  });
  expect(login.ok()).toBe(true);

  // 1. /meu-cracha vazio oferece CTA direto para /eventos
  await page.goto(`/t/${tenantSlug}/meu-cracha`);
  await expect(page.getByTestId('own-badge-empty-cta')).toHaveAttribute(
    'href',
    `/t/${tenantSlug}/eventos`,
  );

  // 2. Inscreve-se no evento e vê links acionáveis no cartão de confirmação
  await page.goto(`/t/${tenantSlug}/eventos/${eventSlug}/inscricao`);
  await page.locator('input[name="consentData"]').check();
  await page.getByRole('button', { name: /confirmar inscrição no evento/i }).click();

  const nextSteps = page.getByTestId('event-registration-next-steps');
  await expect(nextSteps).toBeVisible({ timeout: 10_000 });
  await expect(nextSteps.getByTestId('event-registration-go-badge')).toHaveAttribute(
    'href',
    new RegExp(`^/t/${tenantSlug}/meu-cracha`),
  );
  await expect(nextSteps.getByTestId('event-registration-go-registrations')).toHaveAttribute(
    'href',
    `/t/${tenantSlug}/minhas-inscricoes`,
  );
  await expect(nextSteps.getByTestId('event-registration-go-agenda')).toHaveAttribute(
    'href',
    `/t/${tenantSlug}/minha-agenda`,
  );

  // 3. Ao voltar para a página pública do evento, o CTA reconhece a inscrição ativa
  await page.goto(`/t/${tenantSlug}/eventos/${eventSlug}`);
  await expect(page.getByTestId('event-registration-status-badge')).toContainText(
    'Você já está inscrito',
  );
  await expect(page.getByTestId('event-registration-cta')).toContainText('Ver meu crachá');
});

test('FASE 145 — pós-criação de evento oferece CTA direto "Configurar evento"', async ({
  page,
}) => {
  await signOut(page);
  const login = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email: ownerEmail, password: PASSWORD },
  });
  expect(login.ok()).toBe(true);

  await page.goto(`/t/${tenantSlug}/administracao/eventos/novo`);
  const form = page.getByTestId('create-event');
  await form.locator('input[name="title"]').fill(`Semana F145 ${RUN_ID}`);
  await form.getByTestId('event-create-advanced').locator('summary').click();
  await form.locator('input[name="slug"]').fill(`semana-f145-${RUN_ID}`);
  await form.getByTestId('admin-submit').click();

  const nextLink = page.getByTestId('create-event-next-link');
  await expect(nextLink).toBeVisible({ timeout: 10_000 });
  await expect(nextLink).toContainText('Configurar evento');
  const href = await nextLink.getAttribute('href');
  expect(href).toMatch(new RegExp(`^/t/${tenantSlug}/administracao/eventos/[0-9a-f-]{36}$`));
});
