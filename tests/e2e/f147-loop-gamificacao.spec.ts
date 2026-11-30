/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  E2E — FASE 147: Loop Visível de Gamificação no Painel e Navegação (ADR-546)
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { expect, test } from '@playwright/test';

import {
  RUN_ID,
  cleanupRun,
  createTenant,
  e2eDb,
  grantRole,
  linkUser,
  uniqueEmail,
} from './helpers';

const PASSWORD = 'senha-forte-e2e-2026';

let tenantSlug: string;
let tenantId: string;
let participantEmail: string;

test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

test.beforeAll(async ({ playwright, baseURL }) => {
  const api = await playwright.request.newContext({ baseURL });

  try {
    const tenant = await createTenant({ label: 'f147-loop', name: `Instituição F147 ${RUN_ID}` });
    tenantId = tenant.id;
    tenantSlug = tenant.slug;

    const email = uniqueEmail('f147');
    const res = await api.post('/api/auth/sign-up/email', {
      headers: { origin: 'http://localhost:3000' },
      data: { name: 'Participante Loop F147', email, password: PASSWORD },
    });
    if (!res.ok()) {
      throw new Error(`Falha ao cadastrar participante: HTTP ${res.status()} ${await res.text()}`);
    }
    const user = await e2eDb.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    participantEmail = email;

    await linkUser({ userId: user.id, tenantId, kind: 'PARTICIPANT' });
    await grantRole({ userId: user.id, tenantId, role: 'PARTICIPANT', scope: 'TENANT' });

    await e2eDb.userXpProfile.create({
      data: {
        tenantId,
        userId: user.id,
        totalXp: 120,
        seasonXp: 120,
        level: 2,
        currentStreak: 3,
        longestStreak: 3,
      },
    });

    const task = await e2eDb.taskDefinition.create({
      data: {
        tenantId,
        slug: `missao-f147-${RUN_ID}`,
        name: 'Primeira presença F147',
        description: 'Conclua seu primeiro credenciamento.',
        kind: 'ONE_OFF',
        trigger: 'CHECKIN',
        target: { count: 1 },
        xpReward: 50,
        isActive: true,
        isVisible: true,
      },
    });

    await e2eDb.userTaskProgress.create({
      data: {
        tenantId,
        userId: user.id,
        taskDefinitionId: task.id,
        status: 'COMPLETED',
        progress: 1,
        target: 1,
        periodKey: 'once',
        completedAt: new Date(),
      },
    });
  } finally {
    await api.dispose();
  }
});

test('FASE 147 — painel exibe progresso e recompensa pendente, menu e barra mobile mostram badge e resgate limpa marcador', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(participantEmail);
  await page.getByLabel('Senha').fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL(new RegExp(`/t/${tenantSlug}/dashboard$`));

  const strip = page.getByTestId('dashboard-gamification-loop');
  await expect(strip).toBeVisible();
  await expect(strip.getByTestId('dashboard-xp-headline')).toContainText('Nível 2');
  await expect(strip.getByTestId('dashboard-xp-summary')).toContainText('120 XP');
  await expect(strip.getByTestId('dashboard-streak')).toContainText('Ofensiva de 3 dias');
  await expect(strip.getByTestId('dashboard-claimable-badge')).toContainText(
    '1 recompensa para resgatar',
  );

  // Badge no menu lateral desktop
  await expect(page.getByTestId('nav-link-badge').first()).toHaveText('1');

  // Badge na barra inferior mobile
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId('mobile-nav-badge-achievements')).toHaveText('1');

  // Voltar ao desktop e clicar no CTA de resgate
  await page.setViewportSize({ width: 1280, height: 900 });
  await strip.getByTestId('dashboard-gamification-cta').click();
  await expect(page).toHaveURL(new RegExp(`/t/${tenantSlug}/conquistas$`));

  await page.getByRole('button', { name: /Resgatar/i }).click();
  await expect(page.getByTestId('claimable-count')).toHaveCount(0);

  // Voltar ao painel: marcador de resgate some, mas o progresso atualizado continua visível
  await page.goto(`/t/${tenantSlug}/dashboard`);
  await expect(page.getByTestId('dashboard-gamification-loop')).toBeVisible();
  await expect(page.getByTestId('dashboard-xp-summary')).toContainText('170 XP');
  await expect(page.getByTestId('dashboard-claimable-badge')).toHaveCount(0);
  await expect(page.getByTestId('nav-link-badge')).toHaveCount(0);
});
