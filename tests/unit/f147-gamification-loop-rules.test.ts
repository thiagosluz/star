import { describe, expect, it } from 'vitest';

import {
  buildGamificationLoopSummary,
  formatGamificationNavBadge,
  shouldShowGamificationLoop,
} from '@/domain/gamification/dashboard-loop-rules';
import { buildMobileBottomNavItems } from '@/domain/navigation/mobile-bottom-nav-rules';

describe('FASE 147 · Loop visível de gamificação no painel e na navegação', () => {
  it('oculta a faixa no painel quando não há sinal de gamificação e exibe com XP, carta, ofensiva ou recompensa', () => {
    const empty = {
      progress: {
        totalXp: 0,
        level: 1,
        title: 'Iniciante',
        xpToNextLevel: 100,
        levelRatio: 0,
      },
      currentStreak: 0,
      cardsCollected: 0,
      claimableTasks: 0,
    };

    expect(shouldShowGamificationLoop(empty)).toBe(false);
    expect(shouldShowGamificationLoop({ ...empty, progress: { ...empty.progress, totalXp: 25 } })).toBe(true);
    expect(shouldShowGamificationLoop({ ...empty, claimableTasks: 1 })).toBe(true);
    expect(shouldShowGamificationLoop({ ...empty, cardsCollected: 1 })).toBe(true);
    expect(shouldShowGamificationLoop({ ...empty, currentStreak: 2 })).toBe(true);
  });

  it('formata o badge de navegação com limite 9+ e retorna null para 0 ou negativo', () => {
    expect(formatGamificationNavBadge(0)).toBeNull();
    expect(formatGamificationNavBadge(-3)).toBeNull();
    expect(formatGamificationNavBadge(1)).toBe('1');
    expect(formatGamificationNavBadge(9)).toBe('9');
    expect(formatGamificationNavBadge(10)).toBe('9+');
  });

  it('monta resumo com CTA de resgate quando há recompensas pendentes e respeita nível máximo', () => {
    const withReward = buildGamificationLoopSummary({
      progress: {
        totalXp: 150,
        level: 2,
        title: 'Participante',
        xpToNextLevel: 50,
        levelRatio: 0.5,
      },
      currentStreak: 3,
      cardsCollected: 2,
      claimableTasks: 1,
    });

    expect(withReward.headline).toBe('Nível 2 · Participante');
    expect(withReward.xpSummary).toBe('150 XP · faltam 50 XP para o próximo nível');
    expect(withReward.progressPercent).toBe(50);
    expect(withReward.streakLabel).toBe('Ofensiva de 3 dias');
    expect(withReward.cardsLabel).toBe('2 cartas no álbum');
    expect(withReward.claimableLabel).toBe('1 recompensa para resgatar');
    expect(withReward.primaryCtaLabel).toBe('Resgatar recompensas');

    const maxLevel = buildGamificationLoopSummary({
      progress: {
        totalXp: 5000,
        level: 50,
        title: 'Lenda',
        xpToNextLevel: 0,
        levelRatio: 1,
      },
      currentStreak: 0,
      cardsCollected: 0,
      claimableTasks: 0,
    });

    expect(maxLevel.xpSummary).toBe('5000 XP · nível máximo atingido');
    expect(maxLevel.streakLabel).toBeNull();
    expect(maxLevel.cardsLabel).toBeNull();
    expect(maxLevel.claimableLabel).toBeNull();
    expect(maxLevel.primaryCtaLabel).toBe('Ver conquistas');
  });

  it('propaga o badge de recompensas resgatáveis para o item Conquistas da barra inferior mobile', () => {
    const withoutBadge = buildMobileBottomNavItems({
      tenantSlug: 'demo',
      canCheckIn: false,
      claimableRewardsCount: 0,
    });
    expect(withoutBadge.find((item) => item.key === 'achievements')?.badge).toBeNull();

    const withBadge = buildMobileBottomNavItems({
      tenantSlug: 'demo',
      canCheckIn: false,
      claimableRewardsCount: 3,
    });
    expect(withBadge.find((item) => item.key === 'achievements')?.badge).toBe('3');
  });
});
