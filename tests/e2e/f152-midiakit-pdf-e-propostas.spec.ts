/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  E2E — FASE 152: PDF do Mídia Kit (A4 & 16:9), Assistente de Bio e Propostas
 *
 *  Prova na interface real + banco real:
 *    1. Assistente "Melhorar texto" reescreve a bio no editor com indicadores
 *       reais e permite salvar e publicar o Mídia Kit;
 *    2. Exportação vetorial em PDF A4 (`formato=a4`) e Apresentação 16:9
 *       (`formato=presentation`) devolve HTTP 200, `application/pdf` e header
 *       `%PDF-1.4` (além de recusar UUID inválido com 400);
 *    3. Visitante anônimo envia proposta no link público; equipe abre a aba
 *       `7. Propostas`, converte a empresa em patrocinador em 1 clique e
 *       confirma o cadastro real em `/patrocinadores`.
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
  const email = `f152.midiakit.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;
  const response = await page.request.post('/api/auth/sign-up/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { name: `Admin Mídia Kit F152 ${RUN_ID}`, email, password: PASSWORD },
  });
  if (!response.ok()) throw new Error(`Falha ao cadastrar admin: HTTP ${response.status()}`);

  const user = await e2eDb.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  await linkUser({ tenantId, userId: user.id, kind: 'MEMBER' });
  await grantRole({ tenantId, userId: user.id, role: 'ADMIN' });
  return { id: user.id, email };
}

test('FASE 152: melhorar bio, exportar PDFs A4 e 16:9 e converter proposta em patrocinador', async ({
  page,
}) => {
  test.setTimeout(180_000);

  const tenant = await createTenant({
    label: 'f152-midiakit',
    name: `Instituição F152 ${RUN_ID}`,
  });

  const event = await createEvent({
    tenantId: tenant.id,
    slug: `evento-f152-${RUN_ID}`,
    title: `Congresso F152 ${RUN_ID}`,
  });

  const admin = await criarAdmin(page, tenant.id);
  await signOut(page);
  const loginRes = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email: admin.email, password: PASSWORD },
  });
  expect(loginRes.ok()).toBe(true);

  const editorUrl = `/t/${tenant.slug}/administracao/eventos/${event.id}/midiakit`;
  await page.goto(editorUrl);

  // 1) Assistente "Melhorar texto" na bio
  await page.getByTestId('mediakit-bio').fill('Evento anual focado em inovação.');
  await page.getByTestId('mediakit-improve-bio').click();
  await expect(page.getByTestId('mediakit-improve-bio-feedback')).toBeVisible();
  await expect(page.getByTestId('mediakit-bio')).not.toHaveValue('Evento anual focado em inovação.');

  // Publica e salva o Mídia Kit
  await page.getByTestId('mediakit-publish-toggle').check();
  await page.getByTestId('mediakit-save').click();
  await expect(page.getByTestId('mediakit-save-feedback')).toContainText('salvo e publicado');

  // 2) Botões PDF (A4) e PDF (16:9) apontam para a visão fiel à prévia + API vetorial continua 200
  const pdfA4Href = await page.getByTestId('mediakit-export-pdf-a4').getAttribute('href');
  const pdfDeckHref = await page.getByTestId('mediakit-export-pdf-deck').getAttribute('href');
  expect(pdfA4Href).toContain('/midiakit/imprimir?formato=a4');
  expect(pdfDeckHref).toContain('/midiakit/imprimir?formato=presentation');

  const printRes = await page.request.get(pdfA4Href!.replace('&auto=1', ''));
  expect(printRes.status()).toBe(200);
  const printHtml = await printRes.text();
  expect(printHtml).toContain('mediakit-preview');

  const resA4 = await page.request.get(
    `/api/t/${tenant.slug}/midiakit/pdf?eventId=${event.id}&formato=a4`,
  );
  expect(resA4.status()).toBe(200);
  expect(resA4.headers()['content-type']).toContain('application/pdf');
  const bufA4 = await resA4.body();
  expect(bufA4.subarray(0, 8).toString('latin1')).toBe('%PDF-1.4');

  const resDeck = await page.request.get(
    `/api/t/${tenant.slug}/midiakit/pdf?eventId=${event.id}&formato=presentation`,
  );
  expect(resDeck.status()).toBe(200);
  expect(resDeck.headers()['content-type']).toContain('application/pdf');
  const bufDeck = await resDeck.body();
  expect(bufDeck.subarray(0, 8).toString('latin1')).toBe('%PDF-1.4');

  const resBadId = await page.request.get(`/api/t/${tenant.slug}/midiakit/pdf?eventId=nao-e-uuid`);
  expect(resBadId.status()).toBe(400);

  // 3) Visitante anônimo envia proposta no link público
  await signOut(page);
  const companyName = `Aurora Cloud ${RUN_ID}`;
  await page.goto(`/t/${tenant.slug}/eventos/${event.slug}/midiakit`);
  await page.getByTestId('mediakit-inquiry-name').fill('Marina Costa');
  await page.getByTestId('mediakit-inquiry-company').fill(companyName);
  await page.getByTestId('mediakit-inquiry-email').fill(`marina.${RUN_ID}@auroracloud.test`);
  await page.getByTestId('mediakit-inquiry-message').fill(
    'Gostaríamos de patrocinar a cota principal e montar estande interativo no congresso.',
  );
  await page.getByTestId('mediakit-inquiry-submit').click();
  await expect(page.getByTestId('mediakit-inquiry-feedback')).toContainText('Proposta enviada com sucesso');

  // 4) Admin reentra, abre aba 7. Propostas e converte em patrocinador em 1 clique
  const reloginRes = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email: admin.email, password: PASSWORD },
  });
  expect(reloginRes.ok()).toBe(true);

  await page.goto(editorUrl);
  await page.getByTestId('mediakit-tab-inquiries').click();
  await expect(page.getByTestId('mediakit-inquiries-panel')).toContainText(companyName);

  await page.getByTestId('mediakit-convert-sponsor').first().click();
  await expect(page.getByTestId('mediakit-inquiry-action-feedback')).toContainText(companyName);

  // Confirma que o patrocinador nasceu em /patrocinadores
  await page.goto(`/t/${tenant.slug}/administracao/eventos/${event.id}/patrocinadores`);
  await expect(page.locator('body')).toContainText(companyName);
});
