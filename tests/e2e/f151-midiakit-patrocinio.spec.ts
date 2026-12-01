/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  E2E — FASE 151: Mídia Kit de Patrocínio (Editor Split-Screen + Link Público)
 *
 *  Prova na interface real + banco real:
 *    1. Acesso ao editor Split-Screen via botão "Mídia Kit" em Patrocinadores;
 *    2. Troca de layout para Criativo e edição com atualização em tempo real na
 *       prévia à direita, publicação do link e salvamento persistido;
 *    3. Acesso anônimo ao link público `/t/<slug>/eventos/<eventSlug>/midiakit`
 *       incrementando `viewCount`, exibindo CTA de WhatsApp e enviando proposta
 *       comercial gravada em `media_kit_inquiries`.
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

async function criarAdmin(
  page: import('@playwright/test').Page,
  tenantId: string,
): Promise<{ id: string; email: string }> {
  const email = `f151.midiakit.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;
  const response = await page.request.post('/api/auth/sign-up/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { name: `Admin Mídia Kit ${RUN_ID}`, email, password: PASSWORD },
  });
  if (!response.ok()) throw new Error(`Falha ao cadastrar admin: HTTP ${response.status()}`);

  const user = await e2eDb.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  await linkUser({ tenantId, userId: user.id, kind: 'MEMBER' });
  await grantRole({ tenantId, userId: user.id, role: 'ADMIN' });
  return { id: user.id, email };
}

test('FASE 151: montar Mídia Kit no editor Split-Screen, publicar link público e receber proposta', async ({
  page,
}) => {
  test.setTimeout(180_000);

  const tenant = await createTenant({
    label: 'f151-midiakit',
    name: `Instituição Mídia Kit ${RUN_ID}`,
  });

  const event = await createEvent({
    tenantId: tenant.id,
    slug: `evento-midiakit-${RUN_ID}`,
    title: `Summit Inovação ${RUN_ID}`,
  });

  const admin = await criarAdmin(page, tenant.id);
  await signOut(page);
  const loginRes = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email: admin.email, password: PASSWORD },
  });
  expect(loginRes.ok()).toBe(true);

  // 1) Abre Patrocinadores e clica em "Mídia Kit"
  await page.goto(`/t/${tenant.slug}/administracao/eventos/${event.id}/patrocinadores`);
  await page.getByTestId('btn-midiakit').click();
  await expect(page).toHaveURL(new RegExp(`/administracao/eventos/${event.id}/midiakit$`));

  // 2) Edita layout + nome + público + contato e vê a prévia ao vivo reagir
  await page.getByTestId('mediakit-layout-creative').click();
  await expect(page.getByTestId('mediakit-preview')).toHaveAttribute('data-layout', 'CREATIVE');

  await page.getByTestId('mediakit-brand-name').fill(`Summit Patrocínio ${RUN_ID}`);
  await expect(page.getByTestId('mediakit-preview')).toContainText(`Summit Patrocínio ${RUN_ID}`);

  await page.getByTestId('mediakit-tab-metrics').click();
  await page.getByTestId('mediakit-expected-audience').fill('1500');
  await expect(page.getByTestId('mediakit-preview')).toContainText('1.500');

  await page.getByTestId('mediakit-tab-contact').click();
  await page.getByTestId('mediakit-contact-email').fill('patrocinio@summit.test');
  await page.getByTestId('mediakit-contact-whatsapp').fill('71999887766');

  // Publica e salva
  await page.getByTestId('mediakit-publish-toggle').check();
  await page.getByTestId('mediakit-save').click();
  await expect(page.getByTestId('mediakit-save-feedback')).toContainText(
    'Mídia Kit salvo e publicado',
    { timeout: 30_000 },
  );

  // 3) Visitante anônimo acessa o link público -> incrementa viewCount e envia proposta
  await signOut(page);
  await page.goto(`/t/${tenant.slug}/eventos/${event.slug}/midiakit`);

  await expect(page.getByTestId('mediakit-preview')).toHaveAttribute('data-layout', 'CREATIVE');
  await expect(page.getByTestId('mediakit-preview')).toContainText(`Summit Patrocínio ${RUN_ID}`);
  await expect(page.getByTestId('mediakit-whatsapp-cta')).toHaveAttribute(
    'href',
    /https:\/\/wa\.me\/5571999887766/,
  );

  await page.getByTestId('mediakit-inquiry-name').fill('Carlos Patrocinador');
  await page.getByTestId('mediakit-inquiry-company').fill('Acme Tech Ltda');
  await page.getByTestId('mediakit-inquiry-email').fill('carlos@acmetech.test');
  await page.getByTestId('mediakit-inquiry-message').fill(
    'Temos interesse na Cota Ouro para o evento deste ano.',
  );
  await page.getByTestId('mediakit-inquiry-submit').click();

  await expect(page.getByTestId('mediakit-inquiry-feedback')).toContainText(
    'Proposta enviada com sucesso',
    { timeout: 30_000 },
  );

  // 4) Confere no banco real: viewCount >= 1 e proposta persistida
  const dbCheck = await e2eDb.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true)`;
    const kit = await tx.eventMediaKit.findFirst({
      where: { tenantId: tenant.id, eventId: event.id },
      select: { viewCount: true, isPublished: true, layout: true },
    });
    const inquiry = await tx.mediaKitInquiry.findFirst({
      where: { tenantId: tenant.id, eventId: event.id, email: 'carlos@acmetech.test' },
      select: { companyName: true, status: true },
    });
    return { kit, inquiry };
  });

  expect(dbCheck.kit?.isPublished).toBe(true);
  expect(dbCheck.kit?.layout).toBe('CREATIVE');
  expect(dbCheck.kit?.viewCount).toBeGreaterThanOrEqual(1);
  expect(dbCheck.inquiry).toEqual({ companyName: 'Acme Tech Ltda', status: 'NEW' });
});
