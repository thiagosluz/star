/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Loop visível de gamificação no painel e na navegação (FASE 147 · ADR-546)
 *
 *  Regras puras (sem Prisma nem Next) que transformam o perfil de XP/missões
 *  em um resumo compacto para o `/dashboard` e em um marcador discreto de
 *  recompensas pendentes de resgate no menu lateral e na barra inferior mobile.
 *
 *  Por que `shouldShowGamificationLoop` exige pelo menos um sinal real:
 *  um administrador que nunca participou de um evento (0 XP, 0 cartas, 0
 *  ofensiva, 0 missões prontas) não precisa de um cartão vazio competindo com
 *  os atalhos operacionais; assim que a pessoa ganha o primeiro XP, conquista
 *  uma carta ou libera uma recompensa, o loop aparece no painel automaticamente.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import type { XpProgress } from '@/domain/gamification/xp-rules';
import { pluralPt } from '@/domain/shared/text-rules';

export interface GamificationLoopInput {
  readonly progress: Pick<
    XpProgress,
    'totalXp' | 'level' | 'title' | 'xpToNextLevel' | 'levelRatio'
  >;
  readonly currentStreak: number;
  readonly cardsCollected: number;
  readonly claimableTasks: number;
}

export interface GamificationLoopSummary {
  /** Ex.: "Nível 3 · Explorador" */
  readonly headline: string;
  /** Ex.: "250 XP · faltam 50 XP para o próximo nível" */
  readonly xpSummary: string;
  /** Percentual inteiro [0..100] para a barra de progresso acessível. */
  readonly progressPercent: number;
  /** Ex.: "Ofensiva de 4 dias" ou `null` quando não há ofensiva ativa. */
  readonly streakLabel: string | null;
  /** Ex.: "2 cartas no álbum" ou `null` quando 0. */
  readonly cardsLabel: string | null;
  /** Ex.: "2 recompensas para resgatar" ou `null` quando 0. */
  readonly claimableLabel: string | null;
  /** CTA principal do bloco: resgatar quando há recompensa, senão ver conquistas. */
  readonly primaryCtaLabel: string;
}

/** O painel exibe a faixa de gamificação quando há qualquer sinal ativo da pessoa. */
export function shouldShowGamificationLoop(input: GamificationLoopInput): boolean {
  return (
    input.progress.totalXp > 0 ||
    input.claimableTasks > 0 ||
    input.cardsCollected > 0 ||
    input.currentStreak > 0
  );
}

/** Badge curto para o menu lateral e barra mobile (`null` quando 0, `"9+"` acima de 9). */
export function formatGamificationNavBadge(claimableTasks: number): string | null {
  if (!Number.isFinite(claimableTasks) || claimableTasks <= 0) return null;
  const count = Math.floor(claimableTasks);
  return count > 9 ? '9+' : String(count);
}

export function buildGamificationLoopSummary(
  input: GamificationLoopInput,
): GamificationLoopSummary {
  const { progress, currentStreak, cardsCollected, claimableTasks } = input;
  const remaining = Math.max(0, progress.xpToNextLevel);
  const progressPercent = Math.min(100, Math.max(0, Math.round(progress.levelRatio * 100)));

  const xpSummary =
    remaining > 0
      ? `${progress.totalXp} XP · faltam ${remaining} XP para o próximo nível`
      : `${progress.totalXp} XP · nível máximo atingido`;

  const streakLabel =
    currentStreak > 0 ? `Ofensiva de ${pluralPt(currentStreak, 'dia', 'dias')}` : null;

  const cardsLabel =
    cardsCollected > 0
      ? `${pluralPt(cardsCollected, 'carta', 'cartas')} no álbum`
      : null;

  const claimableLabel =
    claimableTasks > 0
      ? `${pluralPt(claimableTasks, 'recompensa', 'recompensas')} para resgatar`
      : null;

  return {
    headline: `Nível ${progress.level} · ${progress.title}`,
    xpSummary,
    progressPercent,
    streakLabel,
    cardsLabel,
    claimableLabel,
    primaryCtaLabel: claimableTasks > 0 ? 'Resgatar recompensas' : 'Ver conquistas',
  };
}
