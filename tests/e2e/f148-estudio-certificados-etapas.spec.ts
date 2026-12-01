/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  E2E — FASE 148: Estúdio de Certificados em Rotas Dedicadas e 2 Etapas (ADR-547)
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

import {
  RUN_ID,
  cleanupRun,
  createEvent,
  createTenant,
  e2eDb,
  grantRole,
  linkUser,
  uniqueEmail,
} from './helpers';

const PASSWORD = 'senha-forte-e2e-2026';

let tenantSlug: string;
let tenantId: string;
let eventId: string;
let ownerEmail: string;

test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

test.beforeAll(async ({ playwright, baseURL }) => {
  const api = await playwright.request.newContext({ baseURL });

  try {
    const tenant = await createTenant({
      label: 'f148-cert',
      name: `Instituição Certificados F148 ${RUN_ID}`,
    });
    tenantId = tenant.id;
    tenantSlug = tenant.slug;

    const event = await createEvent({
      tenantId,
      slug: `evento-f148-${randomUUID().slice(0, 6)}-${RUN_ID}`,
      title: `Congresso Certificados F148 ${RUN_ID}`,
      status: 'PUBLISHED',
    });
    eventId = event.id;

    const email = uniqueEmail('f148');
    const res = await api.post('/api/auth/sign-up/email', {
      headers: { origin: 'http://localhost:3000' },
      data: { name: 'Organizadora F148', email, password: PASSWORD },
    });
    if (!res.ok()) {
      throw new Error(`Falha ao cadastrar organizadora: HTTP ${res.status()} ${await res.text()}`);
    }
    const user = await e2eDb.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    ownerEmail = email;

    await linkUser({ userId: user.id, tenantId, kind: 'MEMBER' });
    await grantRole({ userId: user.id, tenantId, role: 'OWNER', scope: 'TENANT' });
  } finally {
    await api.dispose();
  }
});

test('FASE 148 — galeria prioriza modelos prontos antes de herdados, cria em 2 etapas e abre estúdio dedicado com arte e prévia no palco', async ({
  page,
}) => {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(ownerEmail);
  await page.getByLabel('Senha').fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL(new RegExp(`/t/${tenantSlug}/dashboard$`));

  const galleryPath = `/t/${tenantSlug}/administracao/eventos/${eventId}/certificados/modelos`;
  await page.goto(galleryPath);

  // Hierarquia: Começar de um modelo pronto aparece ANTES de Herdados da instituição
  const presetBox = await page.getByTestId('preset-list').boundingBox();
  const inheritedBox = await page.getByTestId('inherited-empty').boundingBox();
  expect(presetBox).not.toBeNull();
  expect(inheritedBox).not.toBeNull();
  expect(presetBox!.y).toBeLessThan(inheritedBox!.y);

  // Etapa 1: clicar em "Criar a partir deste modelo" navega para /novo?preset=faixa-lateral
  await page.getByTestId('preset-use-faixa-lateral').click();
  await expect(page).toHaveURL(new RegExp(`${galleryPath}/novo\\?preset=faixa-lateral$`));
  await expect(page.getByTestId('template-create-step')).toBeVisible();

  await page.getByTestId('template-name').fill('Certificado Oficial F148');
  await page.getByTestId('template-kind').selectOption('ATTENDANCE');
  await page.getByTestId('template-create-step-submit').click();

  // Etapa 2: redireciona para /[templateId]/editar?salvo=1 com Arte de fundo já destravada
  await expect(page).toHaveURL(new RegExp(`${galleryPath}/[0-9a-f-]+/editar\\?salvo=1$`));
  await expect(page.getByTestId('template-saved')).toBeVisible();
  await expect(page.getByTestId('background-file')).toBeVisible();
  await expect(page.getByTestId('background-needs-save')).toHaveCount(0);

  // Posicionamento visual: Arte de fundo vem acima do Palco ao vivo; Adicionar bloco (dropdown) e Atualizar prévia ficam acoplados no cabeçalho do palco
  const bgBox = await page.getByTestId('template-background').boundingBox();
  const toolbarBox = await page.getByTestId('studio-toolbar').boundingBox();
  const previewBtnBox = await page.getByTestId('template-preview-submit').boundingBox();
  expect(bgBox).not.toBeNull();
  expect(toolbarBox).not.toBeNull();
  expect(previewBtnBox).not.toBeNull();
  expect(toolbarBox!.y).toBeGreaterThan(bgBox!.y);
  expect(Math.abs(previewBtnBox!.y - toolbarBox!.y)).toBeLessThan(60);

  // Abrir dropdown "+ Adicionar bloco" e inserir bloco pelo menu acoplado
  await page.getByTestId('studio-add-menu-trigger').click();
  await expect(page.getByTestId('studio-add-menu')).toBeVisible();
  await page.getByTestId('studio-add-signature').click();
  await expect(page.getByTestId('studio-add-menu')).toHaveCount(0);

  // Voltar à galeria e abrir edição dedicada pelo botão "Abrir estúdio"
  await page.goto(galleryPath);
  const editLink = page.locator('[data-testid^="template-edit-"]').first();
  await expect(editLink).toContainText('Abrir estúdio');
  await editLink.click();
  await expect(page).toHaveURL(new RegExp(`${galleryPath}/[0-9a-f-]+/editar$`));
  await expect(page.getByTestId('template-editor')).toBeVisible();
});
