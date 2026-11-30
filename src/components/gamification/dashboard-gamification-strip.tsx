import { ArrowRight, Flame, Layers, Sparkles, Trophy } from 'lucide-react';

import {
  buildGamificationLoopSummary,
  shouldShowGamificationLoop,
  type GamificationLoopInput,
} from '@/domain/gamification/dashboard-loop-rules';
import { tenantPath } from '@/domain/tenancy/resolution';
import { AppLink } from '@/components/ui/app-link';
import { buttonClasses } from '@/components/ui/button';
import { Badge, Card, CardContent } from '@/components/ui';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  FAIXA DE PROGRESSO & CONQUISTAS NO PAINEL (FASE 147 · ADR-546)
 *
 *  Server Component puro (zero JS no cliente) que traz o loop de gamificação
 *  para a tela inicial `/dashboard`: nível, barra de XP, ofensiva, cartas e
 *  recompensas prontas para resgate — com CTAs diretos para `/conquistas` e
 *  `/cartas`. Só renderiza quando há sinal real (`shouldShowGamificationLoop`).
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export function DashboardGamificationStrip({
  tenantSlug,
  input,
}: {
  tenantSlug: string;
  input: GamificationLoopInput;
}) {
  if (!shouldShowGamificationLoop(input)) {
    return null;
  }

  const summary = buildGamificationLoopSummary(input);
  const achievementsHref = tenantPath(tenantSlug, '/conquistas');
  const cardsHref = tenantPath(tenantSlug, '/cartas');

  return (
    <section
      className="space-y-3"
      aria-labelledby="progresso-e-conquistas"
      data-testid="dashboard-gamification-loop"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="progresso-e-conquistas" className="text-sm font-medium">
          Seu progresso e missões
        </h2>
        {summary.claimableLabel ? (
          <Badge tone="warning" data-testid="dashboard-claimable-badge">
            <Sparkles className="size-3" aria-hidden />
            {summary.claimableLabel}
          </Badge>
        ) : null}
      </div>

      <Card>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-warning-soft text-warning-strong">
                <Trophy className="size-5" aria-hidden />
              </span>
              <div className="min-w-0 space-y-1">
                <p className="text-sm font-semibold text-foreground" data-testid="dashboard-xp-headline">
                  {summary.headline}
                </p>
                <p className="text-xs text-muted-foreground" data-testid="dashboard-xp-summary">
                  {summary.xpSummary}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <AppLink
                href={achievementsHref}
                data-testid="dashboard-gamification-cta"
                className={buttonClasses({
                  variant: summary.claimableLabel ? 'primary' : 'outline',
                  size: 'sm',
                })}
              >
                {summary.primaryCtaLabel}
                <ArrowRight className="size-3.5" aria-hidden />
              </AppLink>
              <AppLink
                href={cardsHref}
                data-testid="dashboard-cards-cta"
                className={buttonClasses({ variant: 'ghost', size: 'sm' })}
              >
                <Layers className="size-3.5" aria-hidden />
                {summary.cardsLabel ?? 'Meu álbum'}
              </AppLink>
            </div>
          </div>

          <div className="space-y-1.5">
            <div
              role="progressbar"
              aria-label="Progresso para o próximo nível"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={summary.progressPercent}
              aria-valuetext={`${summary.progressPercent}% do nível atual`}
              className="h-2 w-full overflow-hidden rounded-full bg-surface-high"
            >
              <div
                className="h-full rounded-full bg-primary transition-[width]"
                style={{ width: `${summary.progressPercent}%` }}
              />
            </div>

            {summary.streakLabel ? (
              <p
                className="flex items-center gap-1.5 text-xs text-muted-foreground"
                data-testid="dashboard-streak"
              >
                <Flame className="size-3.5 text-warning-strong" aria-hidden />
                {summary.streakLabel}
              </p>
            ) : null}
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
