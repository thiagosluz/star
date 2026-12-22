import type { DemandColumnView } from '@/lib/events/demand-service';
import { DemandKanbanColumns } from '@/components/demands/demand-kanban-columns';

interface DemandsKanbanBoardProps {
  tenantSlug: string;
  eventId: string;
  basePath: string;
  columns: DemandColumnView[];
  moreCardsHrefByColumnId: Record<string, string>;
  canManage: boolean;
  keyboardHintId: string;
  showTeam: boolean;
}

/**
 * O quadro em colunas. Os dados são lidos pela página, no servidor; quem desenha as
 * colunas é o cliente, para o cartão mudar de lugar no instante do gesto (ADR-620).
 */
export function DemandsKanbanBoard(props: DemandsKanbanBoardProps) {
  return (
    <div data-testid="demand-board-kanban">
      <DemandKanbanColumns {...props} />
    </div>
  );
}
