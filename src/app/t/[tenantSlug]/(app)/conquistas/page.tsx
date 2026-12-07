import { missionLockedLabel } from '@/domain/gamification/mission-sequence-rules';
import Link from 'next/link';
import { Medal, Sparkles, Trophy } from 'lucide-react';

import { requirePagePermission } from '@/lib/auth/guard-page';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { formatDateTimePtBr } from '@/domain/shared/date-format';
import { Alert } from '@/components/ui';
import { pluralPt } from '@/domain/shared/text-rules';
import { TASK_KIND_LABELS, PROGRESS_STATUS_LABELS } from '@/domain/gamification/task-rules';
import { XP_SOURCE_LABELS } from '@/domain/gamification/xp-rules';
import {
  getEventLeaderboard,
  getLeaderboard,
  getXpProfile,
  listRankingEvents,
  listXpHistory,
} from '@/lib/gamification/xp-service';
import { resolveRankingEvent } from '@/domain/gamification/leaderboard-rules';
import { listMissions } from '@/lib/gamification/task-service';
import { XpProgressPanel } from '@/components/gamification/xp-progress';
import { MissionList } from '@/components/gamification/mission-list';
import { PageHeader } from '@/components/ui';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';
import { claimMissionAction } from '@/app/actions/gamification-actions';

export const metadata = { title: 'Minhas conquistas' };
export const dynamic = 'force-dynamic';

/**
 * Painel de conquistas do participante.
 *
 * Reúne três leituras que só fazem sentido juntas: onde eu estou (XP, nível,
 * ofensiva), o que eu posso fazer agora (missões) e o que eu já fiz (extrato).
 * Separar isso em três telas obrigaria o participante a caçar a informação.
 */
export default async function AchievementsPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ ranking?: string }>;
}) {
  const { tenantSlug } = await params;
  const { ranking } = await searchParams;

  const { tenantId, userId } = await requirePagePermission({
    tenantSlug,
    permission: PERMISSIONS.XP_READ_OWN,
  });

  /**
   * O ranking do evento só é oferecido para evento em que a pessoa pontuou
   * (F179 · ADR-633); o `?ranking=` fora dessa lista cai no da instituição.
   */
  const rankingEvents = await listRankingEvents(tenantId, userId);
  const rankingEventId = resolveRankingEvent(
    ranking,
    rankingEvents.map((event) => event.id),
  );
  const rankingEvent = rankingEvents.find((event) => event.id === rankingEventId) ?? null;

  const [profileResult, missionsResult, historyResult, leaderboardResult] = await Promise.all([
    getXpProfile(tenantId, userId),
    listMissions(tenantId, userId),
    listXpHistory(tenantId, userId, 12),
    rankingEventId
      ? getEventLeaderboard(tenantId, rankingEventId, { limit: 8, currentUserId: userId })
      : getLeaderboard(tenantId, { limit: 8, currentUserId: userId }),
  ]);

  if (!profileResult.ok) {
    return (
      <main className="max-w-4xl">
        <p className="rounded-lg border border-destructive/40 bg-card p-5 text-sm text-destructive">
          {profileResult.message}
        </p>
      </main>
    );
  }

  const { profile } = profileResult;
  const missions = missionsResult.ok ? missionsResult.missions : [];
  const timezone = missionsResult.ok ? missionsResult.timezone : 'UTC';
  const history = historyResult.ok ? historyResult.entries : [];
  const leaderboard = leaderboardResult.ok ? leaderboardResult.entries : [];

  const claimable = missions.filter((mission) => mission.claimable).length;

  return (
    <main className="max-w-5xl space-y-8">
      <PageHeader
        title="Minhas conquistas"
        eyebrow={TENANT_NAV_GROUPS.participacao}
        icon={<Trophy className="size-6 text-warning" aria-hidden />}
        description="Cada ação no evento vale XP. Missões concluídas precisam ser resgatadas por você."
      />

      {/*
        O resgate é o momento da recompensa (o XP só entra nele), e a lista de missões
        fica abaixo do painel de XP: quem concluía não via o botão. A F178 trouxe o
        aviso para o topo — e para o sino (B3).
      */}
      {claimable > 0 ? (
        <Alert tone="warning" data-testid="claimable-count">
          <span className="font-medium">
            {pluralPt(claimable, 'recompensa', 'recompensas')} esperando resgate.
          </span>{' '}
          <a href="#missoes" className="font-medium underline underline-offset-4">
            Ir para as missões
          </a>
        </Alert>
      ) : null}

      <XpProgressPanel
        progress={profile.progress}
        currentStreak={profile.currentStreak}
        longestStreak={profile.longestStreak}
        rank={profile.rank}
        rankedCount={profile.rankedCount}
        seasonXp={profile.seasonXp}
        cardsCollected={profile.cardsCollected}
        tasksCompleted={profile.tasksCompleted}
      />

      <section className="space-y-3" aria-labelledby="missoes">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="missoes" className="text-lg font-semibold tracking-tight">
            Missões
          </h2>
        </div>

        <MissionList
          tenantSlug={tenantSlug}
          action={claimMissionAction}
          missions={missions.map((mission) => ({
            taskDefinitionId: mission.taskDefinitionId,
            name: mission.name,
            description: mission.description,
            kindLabel: TASK_KIND_LABELS[mission.kind] ?? mission.kind,
            triggerLabel: mission.triggerLabel,
            xpReward: mission.xpReward,
            rewardCardSlug: mission.rewardCardSlug,
            rewardCard: mission.rewardCard,
            destination: mission.destination
              ? { label: mission.destination.label, href: tenantPath(tenantSlug, mission.destination.path) }
              : null,
            deadlineLabel: mission.expiresAt ? `Até ${formatDateTimePtBr(mission.expiresAt, timezone)}` : null,
            progress: mission.progress,
            target: mission.target,
            ratio: mission.ratio,
            status: mission.status,
            claimable: mission.claimable,
            statusLabel: PROGRESS_STATUS_LABELS[mission.status] ?? mission.status,
            lockedLabel: mission.lockedBy ? missionLockedLabel(mission.lockedBy) : null,
          }))}
        />
      </section>

      {/**
        * F184 (P6): item de grade tem `min-width: auto` — o extrato com texto truncado
        * empurrava a coluna para 486 px e a tela inteira rolava de lado a 375 px.
        * `minmax(0,1fr)` deixa o `truncate` fazer o trabalho dele.
        */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
        <section className="min-w-0 space-y-3" aria-labelledby="extrato">
          <h2 id="extrato" className="text-lg font-semibold tracking-tight">
            Extrato de XP
          </h2>

          {history.length === 0 ? (
            <div className="space-y-3 rounded-lg border border-border bg-card p-6">
              <p className="text-sm text-muted-foreground">
                Nenhum XP registrado ainda. Faça o credenciamento no evento para começar.
              </p>
              <Link
                href={tenantPath(tenantSlug, '/explorar')}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3.5 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted"
              >
                Ver eventos disponíveis
              </Link>
            </div>
          ) : (
            <ul className="divide-y divide-border rounded-lg border border-border bg-card" data-testid="xp-history">
              {history.map((entry) => (
                <li key={entry.id} className="flex items-center justify-between gap-3 p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm">
                      {XP_SOURCE_LABELS[entry.source] ?? entry.source}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {formatDateTimePtBr(entry.createdAt)}
                      {entry.reason ? ` · ${entry.reason}` : ''}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 code-data text-sm ${
                      entry.amount >= 0 ? 'text-success-strong' : 'text-destructive'
                    }`}
                  >
                    {entry.amount >= 0 ? '+' : ''}
                    {entry.amount}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="min-w-0 space-y-3" aria-labelledby="ranking">
          <h2 id="ranking" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <Medal className="size-4 text-warning" aria-hidden />
            {rankingEvent ? `Ranking de ${rankingEvent.title}` : 'Ranking da instituição'}
          </h2>

          {rankingEvents.length > 0 ? (
            <nav className="flex flex-wrap gap-2 text-xs" aria-label="Escolher o ranking" data-testid="ranking-tabs">
              <Link
                href={`${tenantPath(tenantSlug, '/conquistas')}#ranking`}
                aria-current={rankingEvent ? undefined : 'page'}
                className="rounded-full border border-border px-3 py-1 aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
              >
                Instituição
              </Link>
              {rankingEvents.map((event) => (
                <Link
                  key={event.id}
                  href={`${tenantPath(tenantSlug, '/conquistas')}?ranking=${event.id}#ranking`}
                  aria-current={rankingEvent?.id === event.id ? 'page' : undefined}
                  className="max-w-[16rem] truncate rounded-full border border-border px-3 py-1 aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
                  data-testid={`ranking-tab-${event.id}`}
                >
                  {event.title}
                </Link>
              ))}
            </nav>
          ) : null}

          {leaderboard.length === 0 ? (
            <p className="rounded-lg border border-border bg-card p-6 text-sm text-muted-foreground">
              {rankingEvent ? 'Ninguém pontuou ainda neste evento.' : 'Ninguém pontuou ainda nesta instituição.'}
            </p>
          ) : (
            <ol className="divide-y divide-border rounded-lg border border-border bg-card" data-testid="leaderboard">
              {leaderboard.map((entry) => (
                <li
                  key={entry.userId}
                  className={`flex items-center justify-between gap-3 p-3 ${
                    entry.isCurrentUser ? 'bg-muted/60' : ''
                  }`}
                  data-testid={`leaderboard-${entry.position}`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="w-6 shrink-0 text-center code-data text-sm text-muted-foreground">
                      {entry.position}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {entry.name}
                        {entry.isCurrentUser ? ' (você)' : ''}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {entry.title} · {pluralPt(entry.cardsCollected, 'carta', 'cartas')}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 code-data text-sm">
                    {entry.totalXp.toLocaleString('pt-BR')}
                  </span>
                </li>
              ))}
            </ol>
          )}

          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Sparkles className="size-3.5" aria-hidden />
            {rankingEvent
              ? 'O XP aqui é só o deste evento. O ranking mostra apenas nome, título e XP — nunca dados de contato.'
              : 'O ranking mostra apenas nome, título e XP — nunca dados de contato.'}
          </p>
        </section>
      </div>

      <nav className="text-sm">
        <Link
          href={tenantPath(tenantSlug, '/cartas')}
          className="font-medium underline underline-offset-4"
        >
          Ver meu álbum de cartas →
        </Link>
      </nav>
    </main>
  );
}
