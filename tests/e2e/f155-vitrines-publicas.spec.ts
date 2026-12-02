import { expect, test } from '@playwright/test';

/**
 * FASE 155 — Atualização das Vitrines Públicas (`/` e `/para-instituicoes`).
 *
 * Verifica:
 * 1. `/` exibe a jornada do participante atualizada (4 pilares cobrindo agenda,
 *    credenciamento offline, Anais/gamificação e certificados/pós-evento NPS) e o
 *    banner institucional com os 6 ganhos sem jargão técnico.
 * 2. `/para-instituicoes` exibe a grade 3×3 (9 diferenciais de ponta a ponta),
 *    a seção "Antes · Durante · Depois" e os planos atualizados, sem erros no console.
 */
test.describe('FASE 155 — Vitrines Públicas (/ e /para-instituicoes)', () => {
  test('exibe vitrine principal e página para instituições atualizadas sem erros de console', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // 1. Página inicial (/)
    await page.goto('/');

    const journey = page.getByTestId('participant-journey-section');
    await expect(journey).toBeVisible();
    await expect(
      journey.getByRole('heading', { name: /toda a jornada do evento: da inscrição ao pós-evento/i }),
    ).toBeVisible();
    await expect(journey.locator('[data-testid^="journey-pillar-"]')).toHaveCount(4);
    await expect(journey).toContainText(/Inscrições & Agenda Pessoal/i);
    await expect(journey).toContainText(/Credenciamento Inteligente/i);
    await expect(journey).toContainText(/Trabalhos, Anais & Gamificação/i);
    await expect(journey).toContainText(/Certificados & Pós-Evento/i);

    const banner = page.getByTestId('institutions-banner-section');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText(/Dados 100% isolados por instituição e prontos para LGPD/i);
    await expect(banner).toContainText(/Mídia Kit ao vivo/i);
    await expect(banner).toContainText(/Pesquisa pós-evento com NPS/i);
    await expect(banner).not.toContainText(/Row-Level Security/i);

    // 2. Navega para /para-instituicoes
    await banner.getByRole('link', { name: /Conheça a plataforma para instituições/i }).click();
    await page.waitForURL('**/para-instituicoes');

    await expect(page.getByTestId('para-instituicoes-page')).toBeVisible();

    const differentials = page.getByTestId('differentials-section');
    await expect(differentials).toBeVisible();
    await expect(
      differentials.getByRole('heading', {
        name: /Da captação de patrocínio à prestação de contas/i,
      }),
    ).toBeVisible();
    await expect(differentials.locator('[data-testid^="differential-card-"]')).toHaveCount(9);
    await expect(differentials).toContainText(/Mídia Kit & Captação de Patrocínio/i);
    await expect(differentials).toContainText(/Finanças, Fomento & Prestação de Contas/i);
    await expect(differentials).toContainText(/Submissões, Revisão por Pares & Anais/i);
    await expect(differentials).toContainText(/Pesquisa Pós-Evento, NPS & Relatórios/i);

    const lifecycle = page.getByTestId('lifecycle-section');
    await expect(lifecycle).toBeVisible();
    await expect(lifecycle.getByTestId('lifecycle-stage-antes')).toBeVisible();
    await expect(lifecycle.getByTestId('lifecycle-stage-durante')).toBeVisible();
    await expect(lifecycle.getByTestId('lifecycle-stage-depois')).toBeVisible();

    const plans = page.getByTestId('plans-section');
    await expect(plans).toBeVisible();
    await expect(plans).toContainText(/Mídia Kit público/i);
    await expect(plans).toContainText(/editais de fomento/i);

    expect(pageErrors).toEqual([]);
  });
});
