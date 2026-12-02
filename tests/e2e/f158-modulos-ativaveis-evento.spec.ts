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
 * FASE 158 — Módulos Ativáveis por Evento (Perfis de Complexidade).
 *
 * Prova de ponta a ponta que:
 * 1. Evento recém-criado nasce em modo fail-open com todos os módulos visíveis
 *    (ex.: Finanças, Mídia Kit, Chamadas de trabalhos) e sem banner de módulos ocultos.
 * 2. Em `/dados#modulos`, aplicar o perfil "Workshop / Evento Simples" e salvar
 *    oculta os módulos opcionais na raiz do evento e exibe o banner discreto com
 *    atalho "Gerenciar módulos".
 * 3. Voltar para "Congresso Completo" restaura todos os cartões sem perda de dados.
 */
test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

async function criarAdmin(
  page: import('@playwright/test').Page,
  tenantId: string,
): Promise<{ id: string; email: string }> {
  const email = `f158.modulos.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;
  const response = await page.request.post('/api/auth/sign-up/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { name: `Admin F158 ${RUN_ID}`, email, password: PASSWORD },
  });
  if (!response.ok()) throw new Error(`Falha ao cadastrar admin: HTTP ${response.status()}`);

  const user = await e2eDb.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  await linkUser({ tenantId, userId: user.id, kind: 'MEMBER' });
  await grantRole({ tenantId, userId: user.id, role: 'ADMIN' });
  return { id: user.id, email };
}

test('FASE 158: alternar perfil de módulos do evento limpa e restaura o painel da raiz', async ({
  page,
}) => {
  test.setTimeout(180_000);

  const tenant = await createTenant({
    label: 'f158-modulos',
    name: `Instituição F158 ${RUN_ID}`,
  });

  const event = await createEvent({
    tenantId: tenant.id,
    slug: `evento-f158-${RUN_ID}`,
    title: `Workshop F158 ${RUN_ID}`,
  });

  const admin = await criarAdmin(page, tenant.id);
  await signOut(page);
  const loginRes = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email: admin.email, password: PASSWORD },
  });
  expect(loginRes.ok()).toBe(true);

  const rootUrl = `/t/${tenant.slug}/administracao/eventos/${event.id}`;
  const dataUrl = `${rootUrl}/dados`;

  // 1) Fail-open: todos os cartões visíveis e nenhum banner de ocultos
  await page.goto(rootUrl);
  await expect(page.getByTestId('event-area-financeiro')).toBeVisible();
  await expect(page.getByTestId('event-area-midiakit')).toBeVisible();
  await expect(page.getByTestId('calls-link')).toBeVisible();
  await expect(page.getByTestId('event-modules-hidden-banner')).toHaveCount(0);

  // 2) Vai em Dados do evento -> aplica perfil "Workshop / Evento Simples" e salva
  await page.goto(dataUrl);
  await expect(page.getByTestId('event-modules-section')).toBeVisible();
  await page.getByTestId('event-modules-preset-simple').click();
  await page.getByTestId('event-modules-save').click();
  await expect(page.getByTestId('event-modules-feedback')).toContainText(
    'Módulos do evento atualizados',
    { timeout: 30_000 },
  );

  // 3) Raiz do evento agora oculta Finanças, Mídia Kit e Chamadas, mas mantém essenciais
  await page.goto(rootUrl);
  await expect(page.getByTestId('event-area-financeiro')).toHaveCount(0);
  await expect(page.getByTestId('event-area-midiakit')).toHaveCount(0);
  await expect(page.getByTestId('calls-link')).toHaveCount(0);
  await expect(page.getByTestId('event-area-programacao')).toBeVisible();
  await expect(page.getByTestId('event-area-certificados')).toBeVisible();
  await expect(page.getByTestId('event-modules-hidden-banner')).toContainText(
    '6 módulos opcionais ocultos',
  );

  // 4) Clica em "Gerenciar módulos" e restaura "Congresso Completo"
  await page.getByTestId('event-modules-manage-link').click();
  await page.waitForURL(`**${dataUrl}#modulos`);
  await page.getByTestId('event-modules-preset-full').click();
  await page.getByTestId('event-modules-save').click();
  await expect(page.getByTestId('event-modules-feedback')).toContainText(
    'Módulos do evento atualizados',
    { timeout: 30_000 },
  );

  await page.goto(rootUrl);
  await expect(page.getByTestId('event-area-financeiro')).toBeVisible();
  await expect(page.getByTestId('event-area-midiakit')).toBeVisible();
  await expect(page.getByTestId('event-modules-hidden-banner')).toHaveCount(0);
});
