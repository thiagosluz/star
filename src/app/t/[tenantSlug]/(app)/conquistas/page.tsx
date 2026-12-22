import { missionLockedLabel, orderLockedAfterOpen } from '@/domain/gamification/mission-sequence-rules';
import { groupMissionsByEvent } from '@/domain/gamification/mission-event-rules';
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
  countXpHistory,
  listXpHistory,
} from '@/lib/gamification/xp-service';
import { resolveRankingEvent } from '@/domain/gamification/leaderboard-rules';
import { listMissions } from '@/lib/gamification/task-service';
import { XpProgressPanel } from '@/components/gamification/xp-progress';
import { XpEntryText } from '@/components/gamification/xp-entry-text';
import { MissionList, type MissionItem } from '@/components/gamification/mission-list';
import { PageHeader } from '@/components/ui';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';
import { claimMissionAction } from '@/app/actions/gamification-actions';
import { holdsPermission } from '@/domain/rbac/authorization';
import { missionAudience } from '@/domain/gamification/gamification-facts';
import {
  isMissionForViewer,
  missionDeadlineLabel,
  rankingSelfRow,
  xpEntryDetail,
} from '@/domain/gamification/achievements-view-rules';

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

  const { tenantId, userId, principal } = await requirePagePermission({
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

  const [profileResult, missionsResult, historyResult, historyTotal, leaderboardResult] = await Promise.all([
    getXpProfile(tenantId, userId),
    listMissions(tenantId, userId),
    listXpHistory(tenantId, userId, 10),
    countXpHistory(tenantId, userId),
    rankingEventId
      ? getEventLeaderboard(tenantId, rankingEventId, { limit: 8, currentUserId: userId })
      : getLeaderboard(tenantId, { limit: 8, currentUserId: userId }),
  ]);

  if (!profileResult.ok) {
    return (
      <main className="page-tabela">
        <p className="rounded-lg border border-destructive/40 bg-card p-5 text-sm text-destructive">
          {profileResult.message}
        </p>
      </main>
    );
  }

  const { profile } = profileResult;
  /** A mesma régua do menu (F185): quem não tem "Minhas revisões" não recebe missão de parecer. */
  const canReview = holdsPermission(principal, PERMISSIONS.REVIEW_SUBMIT_OWN);
  const missions = orderLockedAfterOpen(
    (missionsResult.ok ? missionsResult.missions : []).filter((mission) =>
      isMissionForViewer({
        audience: missionAudience(mission.trigger),
        canReview,
        progress: mission.progress,
        status: mission.status,
      }),
    ),
  );
  const now = new Date();
  const timezone = missionsResult.ok ? missionsResult.timezone : 'UTC';
  const history = historyResult.ok ? historyResult.entries : [];
  const leaderboard = leaderboardResult.ok ? leaderboardResult.entries : [];
  const eventSelf =
    leaderboardResult.ok && 'self' in leaderboardResult && leaderboardResult.self
      ? (leaderboardResult.self as { position: number; xp: number })
      : { position: null, xp: 0 };
  /** Fora das 8 primeiras, a pessoa não se achava na lista (FASE 194). */
  const selfRow = rankingSelfRow({
    shownUserIds: leaderboard.map((entry) => entry.userId),
    userId,
    ...(rankingEventId ? eventSelf : { position: profileResult.profile.rank, xp: profileResult.profile.progress.totalXp }),
  });

  const claimable = missions.filter((mission) => mission.claimable).length;

  /**
   * Missões agrupadas por evento: com vários eventos, a lista única misturava a missão de
   * um congresso de 2025 com a de amanhã. Os eventos encerrados ficam recolhidos no fim.
   */
  const groups = groupMissionsByEvent(missions);
  const current = groups.filter((group) => !group.over);
  const past = groups.filter((group) => group.over);
  const toItem = (mission: (typeof missions)[number]): MissionItem => ({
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
    deadlineLabel: mission.expiresAt ? missionDeadlineLabel(mission.expiresAt, now, timezone) : null,
    progress: mission.progress,
    target: mission.target,
    ratio: mission.ratio,
    status: mission.status,
    claimable: mission.claimable,
    statusLabel: PROGRESS_STATUS_LABELS[mission.status] ?? mission.status,
    lockedLabel: mission.lockedBy ? missionLockedLabel(mission.lockedBy) : null,
  });
  const groupHeading = (group: (typeof groups)[number]) => (
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h3 className="text-sm font-semibold" data-testid={`mission-group-${group.event?.id ?? 'instituicao'}`}>
        {group.event?.title ?? 'Da instituição'}
      </h3>
      <span className="text-xs text-muted-foreground">
        {group.missions.filter((mission) => mission.status === 'COMPLETED' || mission.status === 'CLAIMED').length} de{' '}
        {group.missions.length} concluídas
      </span>
    </div>
  );
  /** Recompensa esperando num evento encerrado: a seção abre, senão o aviso do topo leva a nada. */
  const pastHasClaimable = past.some((group) => group.missions.some((mission) => mission.claimable));

  return (
    <main className="page-tabela space-y-8">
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
        cardsHref={tenantPath(tenantSlug, '/cartas')}
      />

      <section className="space-y-3" aria-labelledby="missoes">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="missoes" className="text-lg font-semibold tracking-tight">
            Missões
          </h2>
        </div>

        {groups.length <= 1 ? (
          // Com um grupo só, o título dele repetiria o da seção.
          <MissionList tenantSlug={tenantSlug} action={claimMissionAction} missions={missions.map(toItem)} />
        ) : (
          <>
            {current.map((group) => (
              <div key={group.event?.id ?? 'instituicao'} className="space-y-2">
                {groupHeading(group)}
                <MissionList
                  tenantSlug={tenantSlug}
                  action={claimMissionAction}
                  missions={group.missions.map(toItem)}
                />
              </div>
            ))}

            {past.length > 0 ? (
              <details
                open={pastHasClaimable}
                className="rounded-lg border border-border bg-card p-4"
                data-testid="missions-past"
              >
                <summary className="cursor-pointer text-sm font-medium">
                  Eventos encerrados ({past.length})
                </summary>
                <div className="mt-3 space-y-5">
                  {past.map((group) => (
                    <div key={group.event?.id} className="space-y-2">
                      {groupHeading(group)}
                      <MissionList
                        tenantSlug={tenantSlug}
                        action={claimMissionAction}
                        missions={group.missions.map(toItem)}
                      />
                    </div>
                  ))}
                </div>
              </details>
            ) : null}
          </>
        )}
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
                  <XpEntryText
                    label={XP_SOURCE_LABELS[entry.source] ?? entry.source}
                    detail={xpEntryDetail(entry.reason, XP_SOURCE_LABELS[entry.source] ?? entry.source)}
                    when={formatDateTimePtBr(entry.createdAt)}
                  />
                  <span
                    className={`shrink-0 text-sm font-medium tabular-nums ${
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

          {historyTotal > history.length ? (
            <Link
              href={tenantPath(tenantSlug, '/conquistas/extrato')}
              className="inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
              data-testid="xp-history-all"
            >
              Ver extrato completo ({historyTotal.toLocaleString('pt-BR')} lançamentos) →
            </Link>
          ) : null}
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
                  title={event.title}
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
                    <span className="w-6 shrink-0 text-center text-sm tabular-nums text-muted-foreground">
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
                  <span className="shrink-0 text-sm font-medium tabular-nums">
                    {entry.totalXp.toLocaleString('pt-BR')}
                  </span>
                </li>
              ))}
            </ol>
          )}

          {selfRow ? (
            <p
              className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-border bg-muted/40 p-3 text-sm"
              data-testid="leaderboard-self"
            >
              <span>
                <span className="font-medium">Você</span> está em{' '}
                <span className="font-semibold tabular-nums">{selfRow.position}º</span>
              </span>
              <span className="font-medium tabular-nums">{selfRow.xp.toLocaleString('pt-BR')} XP</span>
            </p>
          ) : null}

          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Sparkles className="size-3.5" aria-hidden />
            {rankingEvent
              ? 'O XP aqui é só o deste evento. O ranking mostra apenas nome, título e XP — nunca dados de contato.'
              : 'O ranking mostra apenas nome, título e XP — nunca dados de contato.'}
          </p>
        </section>
      </div>

    </main>
  );
}
