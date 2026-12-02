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
 * FASE 161 — Command Palette (`Ctrl+K`) + Code-Splitting (`next/dynamic`) + UI Otimista.
 *
 * Prova de ponta a ponta que:
 * 1. Dentro de um evento, pressionar `Control+k` abre o Command Palette com os atalhos
 *    contextuais do evento atual.
 * 2. Digitar "midia kit" (sem acento) filtra instantaneamente para o Mídia Kit e
 *    pressionar `Enter` navega diretamente para `/midiakit`, renderizando o editor
 *    carregado via `next/dynamic`.
 */
test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

async function criarAdmin(
  page: import('@playwright/test').Page,
  tenantId: string,
): Promise<{ id: string; email: string }> {
  const email = `f161.palette.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;
  const response = await page.request.post('/api/auth/sign-up/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { name: `Admin F161 ${RUN_ID}`, email, password: PASSWORD },
  });
  if (!response.ok()) throw new Error(`Falha ao cadastrar admin: HTTP ${response.status()}`);

  const user = await e2eDb.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  await linkUser({ tenantId, userId: user.id, kind: 'MEMBER' });
  await grantRole({ tenantId, userId: user.id, role: 'ADMIN' });
  return { id: user.id, email };
}

test('FASE 161: Ctrl+K abre Command Palette contextual do evento e navega para Mídia Kit', async ({
  page,
}) => {
  test.setTimeout(180_000);

  const tenant = await createTenant({
    label: 'f161-palette',
    name: `Instituição F161 ${RUN_ID}`,
  });

  const event = await createEvent({
    tenantId: tenant.id,
    slug: `evento-f161-${RUN_ID}`,
    title: `Simpósio F161 ${RUN_ID}`,
  });

  const admin = await criarAdmin(page, tenant.id);
  await signOut(page);
  const loginRes = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email: admin.email, password: PASSWORD },
  });
  expect(loginRes.ok()).toBe(true);

  await page.goto(`/t/${tenant.slug}/administracao/eventos/${event.id}`);

  // Botão visível na barra lateral anuncia o atalho Ctrl+K e também abre a busca rápida
  const trigger = page.getByTestId('command-palette-trigger');
  await expect(trigger).toBeVisible();
  await expect(trigger).toContainText('Ctrl+K');
  await trigger.click();
  const dialog = page.getByTestId('command-palette-dialog');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  // Abre Command Palette com Ctrl+K
  await page.keyboard.press('Control+k');
  await expect(dialog).toBeVisible();

  // Filtra sem acento por "midia kit" e navega com Enter
  const input = page.getByTestId('command-palette-input');
  await expect(input).toBeFocused();
  await input.fill('midia kit');

  const firstOption = page.getByTestId('command-palette-option').first();
  await expect(firstOption).toContainText('Mídia Kit de patrocínio');
  await input.press('Enter');

  // Confirma navegação e renderização do editor carregado via next/dynamic
  await page.waitForURL(`**/administracao/eventos/${event.id}/midiakit`);
  await expect(page.getByTestId('mediakit-top-bar')).toBeVisible();
});
