import type { DemandSummary } from '@/domain/events/demand-rules';
import type { DemandTeamView } from '@/lib/events/demand-service';
import { concordarPt } from '@/domain/shared/text-rules';

/**
 * Como cada equipe está. Com uma equipe só, a linha repetiria os atalhos do topo; por isso
 * só aparece quando há o que comparar (FASE 197).
 */
export function DemandsSummarySection({
  summary,
  teams,
}: {
  summary: DemandSummary;
  teams: readonly DemandTeamView[];
}) {
  if (summary.byTeam.length < 2) return null;

  return (
    <details className="rounded-lg border border-border bg-card p-4" data-testid="demand-summary-teams">
      <summary className="cursor-pointer text-sm font-medium">Como as equipes estão</summary>
      <ul className="mt-3 divide-y divide-border">
        {summary.byTeam.map((row) => {
          const team = teams.find((candidate) => candidate.id === row.teamId);

          return (
            <li
              key={row.teamId ?? 'sem-equipe'}
              className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 text-sm"
            >
              <span>
                <span className="font-medium">{team?.name ?? 'Sem equipe'}</span>
                {team?.leadName ? (
                  <span className="text-xs text-muted-foreground"> · líder: {team.leadName}</span>
                ) : null}
              </span>
              <span className="text-xs text-muted-foreground">
                {concordarPt(`${row.open} em aberto · ${row.overdue} atrasada(s) · ${row.done} concluída(s)`)}
              </span>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
