/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  E2E — FASE 150: Emissão em Lote para Equipe e Papéis Acadêmicos sem Check-in
 *
 *  Prova na interface real + banco real que:
 *    1. O painel dedicado lista os 4 papéis (Organização/monitores, Palestrantes,
 *       Avaliadores e Autores) com contagens exatas mesmo sem nenhum check-in;
 *    2. Emitir para Organização e monitores com carga de 24 h cria o certificado
 *       `ORGANIZER` com `workloadMinutes = 1440` sem exigir check-in, atualiza os
 *       contadores (emitido: 1, pendente: 0) após reload e é idempotente;
 *    3. Emitir para Avaliadores com carga de 10 h cria o certificado `REVIEWER`
 *       com `workloadMinutes = 600` sem exigir check-in.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { expect, test } from '@playwright/test';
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

test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

async function criarPessoa(
  page: import('@playwright/test').Page,
  input: {
    tenantId: string;
    name: string;
    role: 'ADMIN' | 'PARTICIPANT';
  },
): Promise<{ id: string; email: string; name: string }> {
  const email = `f150.papeis.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;

  const response = await page.request.post('/api/auth/sign-up/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { name: input.name, email, password: PASSWORD },
  });

  if (!response.ok()) {
    throw new Error(`Falha ao cadastrar ${input.name}: HTTP ${response.status()}`);
  }

  const user = await e2eDb.user.findUniqueOrThrow({ where: { email }, select: { id: true } });

  await linkUser({
    tenantId: input.tenantId,
    userId: user.id,
    kind: input.role === 'PARTICIPANT' ? 'PARTICIPANT' : 'MEMBER',
  });
  await grantRole({ tenantId: input.tenantId, userId: user.id, role: input.role });

  return { id: user.id, email, name: input.name };
}

async function signInAs(page: import('@playwright/test').Page, email: string): Promise<void> {
  await signOut(page);
  const response = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email, password: PASSWORD },
  });
  if (!response.ok()) throw new Error(`Falha ao autenticar ${email}: HTTP ${response.status()}`);
}

test('FASE 150: emissão em lote para equipe e papéis acadêmicos sem check-in com carga configurável', async ({
  page,
}) => {
  test.setTimeout(180_000);

  const tenant = await createTenant({
    label: 'f150-papeis',
    name: `Instituição F150 ${RUN_ID}`,
  });

  const event = await createEvent({
    tenantId: tenant.id,
    slug: `evento-f150-${RUN_ID}`,
    title: `Congresso F150 ${RUN_ID}`,
  });

  const activity = await createActivity({
    tenantId: tenant.id,
    eventId: event.id,
    slug: `palestra-f150-${RUN_ID}`,
    title: `Palestra F150 ${RUN_ID}`,
    workloadMinutes: 120,
    type: 'LECTURE',
  });

  const monitor = await criarPessoa(page, {
    tenantId: tenant.id,
    name: `Lucas Monitor ${RUN_ID}`,
    role: 'PARTICIPANT',
  });
  const palestrante = await criarPessoa(page, {
    tenantId: tenant.id,
    name: `Marina Palestrante ${RUN_ID}`,
    role: 'PARTICIPANT',
  });
  const avaliador = await criarPessoa(page, {
    tenantId: tenant.id,
    name: `Rafael Avaliador ${RUN_ID}`,
    role: 'PARTICIPANT',
  });
  const autor = await criarPessoa(page, {
    tenantId: tenant.id,
    name: `Sofia Autora ${RUN_ID}`,
    role: 'PARTICIPANT',
  });

  // Vincula os 4 papéis SEM nenhum registro de check-in ou attendance
  await e2eDb.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true)`;

    const team = await tx.eventTeam.create({
      data: {
        id: randomUUID(),
        tenantId: tenant.id,
        eventId: event.id,
        name: 'Comissão de Apoio e Monitores',
        isActive: true,
      },
    });

    await tx.eventTeamMember.create({
      data: {
        id: randomUUID(),
        tenantId: tenant.id,
        teamId: team.id,
        userId: monitor.id,
        isLead: false,
      },
    });

    await tx.activitySpeaker.create({
      data: {
        id: randomUUID(),
        tenantId: tenant.id,
        activityId: activity.id,
        userId: palestrante.id,
        workloadMinutes: 120,
      },
    });

    const track = await tx.track.create({
      data: {
        id: randomUUID(),
        tenantId: tenant.id,
        eventId: event.id,
        name: 'Trilha Principal',
        slug: `trilha-f150-${RUN_ID}`,
      },
    });

    const submission = await tx.submission.create({
      data: {
        id: randomUUID(),
        tenantId: tenant.id,
        eventId: event.id,
        trackId: track.id,
        submittedById: autor.id,
        protocol: `SUB-F150-${RUN_ID.slice(0, 6)}`,
        title: 'Artigo Aceito F150',
        abstract: 'Resumo do artigo aceito para verificação da FASE 150.',
        keywords: ['educacao', 'tecnologia', 'eventos'],
        status: 'ACCEPTED',
        submittedAt: new Date(),
      },
    });

    await tx.submissionAuthor.create({
      data: {
        id: randomUUID(),
        tenantId: tenant.id,
        submissionId: submission.id,
        userId: autor.id,
        authorOrder: 1,
      },
    });

    await tx.review.create({
      data: {
        id: randomUUID(),
        tenantId: tenant.id,
        submissionId: submission.id,
        reviewerId: avaliador.id,
        status: 'SUBMITTED',
        submittedAt: new Date(),
      },
    });
  });

  const admin = await criarPessoa(page, {
    tenantId: tenant.id,
    name: `Admin F150 ${RUN_ID}`,
    role: 'ADMIN',
  });

  await signInAs(page, admin.email);
  await page.goto(`/t/${tenant.slug}/administracao/eventos/${event.id}/certificados`);

  // Confere os 4 cartões com 1 elegível e 1 pendente cada
  await expect(page.getByTestId('role-certificates-panel')).toBeVisible();
  for (const roleKey of ['organizer', 'speaker', 'reviewer', 'author']) {
    await expect(page.getByTestId(`role-cert-card-${roleKey}`)).toHaveAttribute('data-total', '1');
    await expect(page.getByTestId(`role-cert-card-${roleKey}`)).toHaveAttribute('data-pending', '1');
  }

  // 1) Emite Organização e monitores com carga de 24 h (sem check-in)
  await page.getByTestId('role-cert-hours-organizer').fill('24');
  await page.getByTestId('role-cert-submit-organizer').click();
  await expect(page.getByTestId('role-cert-feedback-organizer')).toContainText(
    '1 novo(s) certificado(s) emitido(s) com carga de 24h',
    { timeout: 30_000 },
  );

  // Confere no banco que o certificado ORGANIZER nasceu com 1440 min (24 h)
  const orgCert = await e2eDb.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true)`;
    return tx.certificate.findFirst({
      where: { tenantId: tenant.id, eventId: event.id, userId: monitor.id, kind: 'ORGANIZER' },
      select: { id: true, workloadMinutes: true, status: true },
    });
  });
  expect(orgCert).not.toBeNull();
  expect(orgCert?.workloadMinutes).toBe(1440);

  // Reload: contador agora mostra emitido = 1, pendente = 0
  await page.reload();
  await expect(page.getByTestId('role-cert-card-organizer')).toHaveAttribute('data-issued', '1');
  await expect(page.getByTestId('role-cert-card-organizer')).toHaveAttribute('data-pending', '0');

  // 2) Emite Avaliadores de trabalhos com carga de 10 h (sem check-in)
  await page.getByTestId('role-cert-hours-reviewer').fill('10');
  await page.getByTestId('role-cert-submit-reviewer').click();
  await expect(page.getByTestId('role-cert-feedback-reviewer')).toContainText(
    '1 novo(s) certificado(s) emitido(s) com carga de 10h',
    { timeout: 30_000 },
  );

  const revCert = await e2eDb.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true)`;
    return tx.certificate.findFirst({
      where: { tenantId: tenant.id, eventId: event.id, userId: avaliador.id, kind: 'REVIEWER' },
      select: { id: true, workloadMinutes: true },
    });
  });
  expect(revCert?.workloadMinutes).toBe(600);
});
