import { BarChart3 } from 'lucide-react';

import { requirePagePermission } from '@/lib/auth/guard-page';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { pluralPt } from '@/domain/shared/text-rules';
import {
  formatRate,
  funnelBottleneck,
  funnelRates,
  oneActionAwayLabel,
} from '@/domain/gamification/engagement-rules';
import { readGamificationEngagement } from '@/lib/gamification/engagement-service';
import { withTenant } from '@/lib/db/tenant-client';
import { AppLink, EmptyState, PageHeader } from '@/components/ui';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';

export const metadata = { title: 'Engajamento da gamificação' };
export const dynamic = 'force-dynamic';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  ENGAJAMENTO (FASE 179 · ADR-631)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 *  Três perguntas do organizador, numa tela: em que degrau cada missão perde gente,
 *  quem está a um passo de concluir, e que carta ninguém consegue. A tela é LEITURA
 *  (uma transação) e a ação fica onde já existe: editar a missão, ligar o resgate
 *  automático, mudar a carta.
 */
export default async function EngagementPage({ params }: { params: Promise<{ tenantSlug: string }> }) {
  const { tenantSlug } = await params;
  const { tenantId } = await requirePagePermission({ tenantSlug, permission: PERMISSIONS.TASK_MANAGE });

  const engagement = await withTenant(tenantId, (tx) => readGamificationEngagement(tx, { tenantId }));
  const missoesUrl = tenantPath(tenantSlug, '/administracao/missoes');

  return (
    <main className="page-tabela space-y-8">
      <PageHeader
        title="Engajamento"
        eyebrow={TENANT_NAV_GROUPS.operacao}
        icon={<BarChart3 className="size-6 text-primary" aria-hidden />}
        description="Quantas pessoas começam, concluem e resgatam cada missão — e quais cartas circulam."
        breadcrumbs={[
          { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
          { label: 'Missões', href: missoesUrl },
          { label: 'Engajamento' },
        ]}
      />

      <section className="space-y-4" aria-labelledby="funil-missoes">
        <h2 id="funil-missoes" className="text-lg font-semibold tracking-tight">
          Funil por missão
        </h2>

        {engagement.missions.length === 0 ? (
          <EmptyState
            title="Nenhuma missão ainda"
            description="O funil aparece quando houver missões. Um pacote pronto cria as primeiras em um clique."
            action={
              <AppLink href={missoesUrl} className="text-sm font-medium underline underline-offset-2">
                Ir para Missões
              </AppLink>
            }
          />
        ) : (
          <ul className="space-y-3" data-testid="engagement-missions">
            {engagement.missions.map((mission) => {
              const rates = funnelRates(mission);
              const bottleneck = funnelBottleneck(mission, { autoClaim: mission.autoClaim });
              const away = oneActionAwayLabel(mission.oneActionAwayTotal);

              return (
                <li
                  key={mission.id}
                  className="space-y-3 rounded-xl border border-border bg-card p-5 text-sm shadow-sm"
                  data-testid={`engagement-mission-${mission.id}`}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-base font-semibold tracking-tight">{mission.name}</p>
                    <AppLink
                      href={tenantPath(tenantSlug, `/administracao/missoes/${mission.id}/editar`)}
                      className="text-xs font-medium underline underline-offset-2"
                    >
                      Editar missão
                    </AppLink>
                  </div>

                  <dl className="grid grid-cols-3 gap-2 text-center" data-testid={`engagement-funnel-${mission.id}`}>
                    <div className="rounded-lg bg-muted/50 p-2">
                      <dt className="text-xs text-muted-foreground">Começaram</dt>
                      <dd className="text-lg font-semibold" data-testid="funnel-started">
                        {mission.started}
                      </dd>
                    </div>
                    <div className="rounded-lg bg-muted/50 p-2">
                      <dt className="text-xs text-muted-foreground">Concluíram</dt>
                      <dd className="text-lg font-semibold" data-testid="funnel-completed">
                        {mission.completed}
                      </dd>
                      <dd className="text-xs text-muted-foreground" data-testid="funnel-completion-rate">
                        {formatRate(rates.completionRate)} de quem começou
                      </dd>
                    </div>
                    <div className="rounded-lg bg-muted/50 p-2">
                      <dt className="text-xs text-muted-foreground">
                        {mission.autoClaim ? 'Receberam (automático)' : 'Resgataram'}
                      </dt>
                      <dd className="text-lg font-semibold" data-testid="funnel-claimed">
                        {mission.claimed}
                      </dd>
                      <dd className="text-xs text-muted-foreground" data-testid="funnel-claim-rate">
                        {formatRate(rates.claimRate)} de quem concluiu
                      </dd>
                    </div>
                  </dl>

                  {bottleneck ? (
                    <p
                      className="text-xs font-medium text-warning-strong"
                      data-testid={`engagement-bottleneck-${mission.id}`}
                    >
                      {bottleneck.message}
                    </p>
                  ) : null}

                  {away ? (
                    <div className="text-xs" data-testid={`engagement-away-${mission.id}`}>
                      <p className="font-medium">{away}:</p>
                      <p className="text-muted-foreground">
                        {mission.oneActionAway.map((person) => person.name).join(', ')}
                        {mission.oneActionAwayTotal > mission.oneActionAway.length
                          ? ` e mais ${mission.oneActionAwayTotal - mission.oneActionAway.length}`
                          : ''}
                      </p>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="space-y-4" aria-labelledby="cartas-circulacao">
        <h2 id="cartas-circulacao" className="text-lg font-semibold tracking-tight">
          Cartas
        </h2>
        {engagement.cards.total === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma carta ativa no catálogo.</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-border bg-card p-5 text-sm shadow-sm" data-testid="engagement-cards-most">
              <h3 className="mb-2 font-semibold">Mais obtidas</h3>
              {engagement.cards.most.length === 0 ? (
                <p className="text-muted-foreground">Ninguém ganhou carta ainda.</p>
              ) : (
                <ol className="space-y-1">
                  {engagement.cards.most.map((card) => (
                    <li key={card.id} className="flex justify-between gap-2">
                      <span>{card.name}</span>
                      <span className="text-muted-foreground">{pluralPt(card.owners, 'pessoa', 'pessoas')}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
            <div className="rounded-xl border border-border bg-card p-5 text-sm shadow-sm" data-testid="engagement-cards-least">
              <h3 className="mb-2 font-semibold">Menos obtidas</h3>
              {engagement.cards.least.length === 0 ? (
                <p className="text-muted-foreground">Todas as cartas já aparecem em “Mais obtidas”.</p>
              ) : (
                <ol className="space-y-1">
                  {engagement.cards.least.map((card) => (
                    <li key={card.id} className="flex justify-between gap-2">
                      <span>{card.name}</span>
                      <span className="text-muted-foreground">
                        {card.owners === 0 ? 'ninguém tem' : pluralPt(card.owners, 'pessoa', 'pessoas')}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
