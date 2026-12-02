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
 * FASE 160 — Streaming Skeletons (`loading.tsx`) + Toast Global Acessível.
 *
 * Prova de ponta a ponta que:
 * 1. `<Toaster />` está montado globalmente no `RootLayout` com `aria-live="polite"`.
 * 2. Acionar `<CopyButton />` no Mídia Kit do evento exibe o toast acessível
 *    `[data-testid="koveno-toast"]` com `role="status"` e botão funcional de fechamento.
 */
test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

async function criarAdmin(
  page: import('@playwright/test').Page,
  tenantId: string,
): Promise<{ id: string; email: string }> {
  const email = `f160.toast.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;
  const response = await page.request.post('/api/auth/sign-up/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { name: `Admin F160 ${RUN_ID}`, email, password: PASSWORD },
  });
  if (!response.ok()) throw new Error(`Falha ao cadastrar admin: HTTP ${response.status()}`);

  const user = await e2eDb.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  await linkUser({ tenantId, userId: user.id, kind: 'MEMBER' });
  await grantRole({ tenantId, userId: user.id, role: 'ADMIN' });
  return { id: user.id, email };
}

test('FASE 160: CopyButton dispara toast global acessível e permite dispensá-lo', async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);

  await context.grantPermissions(['clipboard-read', 'clipboard-write'], {
    origin: 'http://localhost:3000',
  });

  const tenant = await createTenant({
    label: 'f160-toast',
    name: `Instituição F160 ${RUN_ID}`,
  });

  const event = await createEvent({
    tenantId: tenant.id,
    slug: `evento-f160-${RUN_ID}`,
    title: `Congresso F160 ${RUN_ID}`,
  });

  const admin = await criarAdmin(page, tenant.id);
  await signOut(page);
  const loginRes = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email: admin.email, password: PASSWORD },
  });
  expect(loginRes.ok()).toBe(true);

  await page.goto(`/t/${tenant.slug}/administracao/eventos/${event.id}/midiakit`);

  // Toaster montado globalmente no RootLayout
  const toaster = page.getByTestId('koveno-toaster');
  await expect(toaster).toBeAttached();
  await expect(toaster).toHaveAttribute('aria-live', 'polite');

  // Clica no CopyButton da barra superior do Mídia Kit
  const copyBtn = page.getByRole('button', { name: /Copiar link/i }).first();
  await expect(copyBtn).toBeVisible();
  await copyBtn.click();

  // Toast aparece com role="status" e tom success
  const toastEl = page.getByTestId('koveno-toast').first();
  await expect(toastEl).toBeVisible();
  await expect(toastEl).toHaveAttribute('role', 'status');
  await expect(toastEl).toHaveAttribute('data-tone', 'success');
  await expect(toastEl).toContainText('Copiado para a área de transferência.');

  // Fecha o toast pelo botão acessível
  await toastEl.getByTestId('koveno-toast-close').click();
  await expect(page.getByTestId('koveno-toast')).toHaveCount(0);
});
