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

/**
 * FASE 163 — Crachá Virtual com Verso Personalizável e Giro 3D.
 *
 * Prova de ponta a ponta que:
 * 1. Organizador ativa e personaliza o verso em `/administracao/eventos/[id]/cracha-verso` (F183: saiu de Dados)
 *    (estilo, foil, título, Wi-Fi + senha, aviso rápido e patrocinador).
 * 2. Participante abre `/meu-cracha?evento=[id]` com a frente (QR) visível por padrão
 *    (`data-flipped="false"`), toca em "Ver verso do crachá" (`data-flipped="true"`),
 *    copia a senha do Wi-Fi (disparando Toast global) e retorna à frente ("Voltar para o QR").
 */
test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

async function criarAdminInscrito(
  page: import('@playwright/test').Page,
  tenantId: string,
  eventId: string,
): Promise<{ id: string; email: string }> {
  const email = `f163.badge.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;
  const response = await page.request.post('/api/auth/sign-up/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { name: `Admin F163 ${RUN_ID}`, email, password: PASSWORD },
  });
  if (!response.ok()) throw new Error(`Falha ao cadastrar admin: HTTP ${response.status()}`);

  const user = await e2eDb.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  await linkUser({ tenantId, userId: user.id, kind: 'MEMBER' });
  await grantRole({ tenantId, userId: user.id, role: 'ADMIN' });

  await e2eDb.registration.create({
    data: {
      id: randomUUID(),
      tenantId,
      eventId,
      userId: user.id,
      status: 'CONFIRMED',
    },
  });

  return { id: user.id, email };
}

test('FASE 163: personalizar verso do crachá em /dados ativa giro 3D e Wi-Fi em /meu-cracha', async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);

  await context.grantPermissions(['clipboard-read', 'clipboard-write'], {
    origin: 'http://localhost:3000',
  });

  const tenant = await createTenant({
    label: 'f163-badge-back',
    name: `Instituição F163 ${RUN_ID}`,
  });

  const event = await createEvent({
    tenantId: tenant.id,
    slug: `evento-f163-${RUN_ID}`,
    title: `Congresso F163 ${RUN_ID}`,
  });

  const admin = await criarAdminInscrito(page, tenant.id, event.id);
  await signOut(page);
  const loginRes = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email: admin.email, password: PASSWORD },
  });
  expect(loginRes.ok()).toBe(true);

  // 1) Configura o verso em /cracha-verso (F183 · ADR-647)
  await page.goto(`/t/${tenant.slug}/administracao/eventos/${event.id}/cracha-verso`);
  await expect(page.getByTestId('event-badge-back-section')).toBeVisible();

  await page.getByTestId('badge-back-enabled').check();
  await page.getByTestId('badge-back-foil').check();
  await page.getByTestId('badge-back-headline').fill('Bem-vindo ao Congresso 2026!');
  await page.getByTestId('badge-back-wifi-network').fill('Koveno-Eventos-5G');
  await page.getByTestId('badge-back-wifi-password').fill('congresso2026');
  await page.getByTestId('badge-back-info-note').fill('Auditório Central · Bloco B');
  await page.getByTestId('badge-back-sponsor-label').fill('Oferecimento: TechParceiro');

  await page.getByTestId('badge-back-save').click();
  await expect(page.getByTestId('badge-back-feedback')).toContainText(
    'Verso do crachá virtual salvo e ativado',
  );

  // 2) Abre /meu-cracha: frente (QR) visível por padrão, gira para o verso e volta
  await page.goto(`/t/${tenant.slug}/meu-cracha?evento=${event.id}`);
  const flipCard = page.getByTestId('own-badge-flip-card');
  await expect(flipCard).toHaveAttribute('data-flipped', 'false');

  await page.getByTestId('own-badge-flip-to-back').click();
  await expect(flipCard).toHaveAttribute('data-flipped', 'true');

  const backFace = page.getByTestId('own-badge-back');
  await expect(backFace).toHaveAttribute('data-foil', 'true');
  await expect(backFace).toContainText('Bem-vindo ao Congresso 2026!');
  await expect(backFace).toContainText('Koveno-Eventos-5G');
  await expect(backFace).toContainText('Auditório Central · Bloco B');
  await expect(backFace).toContainText('Oferecimento: TechParceiro');

  // Copia senha do Wi-Fi e confirma Toast global
  await page.getByTestId('own-badge-copy-wifi').click();
  await expect(page.getByTestId('koveno-toast').first()).toContainText('Senha do Wi-Fi copiada.');

  // Volta para a frente (QR)
  await page.getByTestId('own-badge-flip-to-front').click();
  await expect(flipCard).toHaveAttribute('data-flipped', 'false');
});
