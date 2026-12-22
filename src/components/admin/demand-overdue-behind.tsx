import Link from 'next/link';

import { dayKeyLabel, type TimelineDemand } from '@/domain/events/demand-timeline-rules';
import { localDayKey } from '@/domain/events/demand-rules';
import { concordarPt } from '@/domain/shared/text-rules';

/** Quantas são nomeadas; o resto fica no atalho "Atrasadas", que mostra todas. */
const NAMED = 5;

/**
 * O que venceu antes do período à vista e continua aberto (FASE 197 · ADR-707). O Gantt e o
 * calendário abrem no presente; sem isto, a demanda mais atrasada seria a mais escondida.
 */
export function DemandOverdueBehind({
  demands,
  demandsPath,
  timeZone,
  testId,
}: {
  demands: readonly TimelineDemand[];
  demandsPath: string;
  timeZone: string;
  testId: string;
}) {
  if (demands.length === 0) return null;

  return (
    <div className="space-y-1 rounded-md border border-destructive/40 p-3 text-sm" data-testid={testId}>
      <p className="font-medium">
        {concordarPt(`${demands.length} atrasada(s) de antes deste período`)}
      </p>
      <ul className="space-y-1">
        {demands.slice(0, NAMED).map((demand) => (
          <li key={demand.id}>
            <Link href={`${demandsPath}/${demand.id}`} className="underline underline-offset-4">
              {demand.title}
            </Link>{' '}
            <span className="text-xs text-muted-foreground">
              venceu em {dayKeyLabel(localDayKey(demand.dueAt!, timeZone))}
            </span>
          </li>
        ))}
      </ul>
      {demands.length > NAMED ? (
        <p className="text-xs text-muted-foreground">
          E mais {demands.length - NAMED}: o atalho &quot;Atrasadas&quot; mostra todas.
        </p>
      ) : null}
    </div>
  );
}
