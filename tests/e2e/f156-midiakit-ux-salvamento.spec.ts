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
 * FASE 156 — Ergonomia de Salvamento, Status Real e Rodapé Fixo no Editor de Mídia Kit.
 *
 * Prova de ponta a ponta que:
 * 1. Marcar "Publicar link público" NÃO mente exibindo "Publicado" no selo salvo:
 *    mantém "Rascunho", acende o selo "Publicação pendente" e muda o CTA para "Salvar e publicar".
 * 2. Editar um campo acende "Alterações não salvas" no rodapé fixo e "Descartar" reverte.
 * 3. Salvar efetiva a publicação, atualiza o selo salvo para "Publicado" e limpa o estado pendente.
 */
test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

async function criarAdmin(
  page: import('@playwright/test').Page,
  tenantId: string,
): Promise<{ id: string; email: string }> {
  const email = `f156.midiakit.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;
  const response = await page.request.post('/api/auth/sign-up/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { name: `Admin F156 ${RUN_ID}`, email, password: PASSWORD },
  });
  if (!response.ok()) throw new Error(`Falha ao cadastrar admin: HTTP ${response.status()}`);

  const user = await e2eDb.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  await linkUser({ tenantId, userId: user.id, kind: 'MEMBER' });
  await grantRole({ tenantId, userId: user.id, role: 'ADMIN' });
  return { id: user.id, email };
}

test('FASE 156: status real fiel ao banco, indicador de pendência, descartar e salvar no rodapé fixo', async ({
  page,
}) => {
  test.setTimeout(180_000);

  const tenant = await createTenant({
    label: 'f156-ux-midiakit',
    name: `Instituição F156 ${RUN_ID}`,
  });

  const event = await createEvent({
    tenantId: tenant.id,
    slug: `evento-f156-${RUN_ID}`,
    title: `Congresso F156 UX ${RUN_ID}`,
  });

  const admin = await criarAdmin(page, tenant.id);
  await signOut(page);
  const loginRes = await page.request.post('/api/auth/sign-in/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { email: admin.email, password: PASSWORD },
  });
  expect(loginRes.ok()).toBe(true);

  await page.goto(`/t/${tenant.slug}/administracao/eventos/${event.id}/midiakit`);

  // 1) Estado inicial limpo: Rascunho salvo, sem pendência
  await expect(page.getByTestId('mediakit-saved-status')).toContainText('Rascunho');
  await expect(page.getByTestId('mediakit-dirty-badge')).toHaveCount(0);
  await expect(page.getByTestId('mediakit-sticky-save-bar')).toHaveAttribute('data-dirty', 'false');

  // 2) Editar bio acende "Alterações não salvas" e botão "Descartar" reverte
  const bioInput = page.getByTestId('mediakit-bio');
  const originalBio = await bioInput.inputValue();
  await bioInput.fill('Texto temporário de teste para validar descarte.');

  await expect(page.getByTestId('mediakit-dirty-badge')).toContainText('Alterações não salvas');
  await expect(page.getByTestId('mediakit-save')).toContainText('Salvar alterações');
  await expect(page.getByTestId('mediakit-discard')).toBeVisible();

  await page.getByTestId('mediakit-discard').click();
  await expect(bioInput).toHaveValue(originalBio);
  await expect(page.getByTestId('mediakit-dirty-badge')).toHaveCount(0);

  // 3) Marcar "Publicar link público" mantém selo salvo como "Rascunho" até clicar em salvar
  await page.getByTestId('mediakit-publish-toggle').check();
  await expect(page.getByTestId('mediakit-saved-status')).toContainText('Rascunho');
  await expect(page.getByTestId('mediakit-dirty-badge')).toContainText('Publicação pendente');
  await expect(page.getByTestId('mediakit-save')).toContainText('Salvar e publicar');

  // 4) Salvar efetiva no banco -> selo vira "Publicado" e pendência some
  await page.getByTestId('mediakit-save').click();
  await expect(page.getByTestId('mediakit-save-feedback')).toContainText('salvo e publicado', {
    timeout: 30_000,
  });
  await expect(page.getByTestId('mediakit-saved-status')).toContainText('Publicado');
  await expect(page.getByTestId('mediakit-dirty-badge')).toHaveCount(0);
  await expect(page.getByTestId('mediakit-sticky-save-bar')).toHaveAttribute('data-dirty', 'false');
});
