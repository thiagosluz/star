import Link from 'next/link';

import { DEMAND_COLUMN_PAGE_SIZE, loadDemandBoard } from '@/lib/events/demand-service';
import { demandShortcuts } from '@/domain/events/demand-screen-rules';
import { isDemandView, type DemandViewFilters } from '@/components/admin/demand-view-switcher';
import { calendarMonthKey, ganttAnchorKey, toTimelineDemands } from '@/lib/events/demand-timeline';
import { timelineWindow } from '@/domain/events/demand-timeline-rules';
import { tenantPath } from '@/domain/tenancy/resolution';
import { Alert } from '@/components/ui';
import { DemandFilters } from '@/components/demands/demand-filters';
import { DemandShortcutsBar } from '@/components/demands/demand-shortcuts-bar';
import { DemandsCreateDetails } from '@/components/demands/demands-create-details';
import { DemandsKanbanBoard } from '@/components/demands/demands-kanban-board';
import { DemandsSummarySection } from '@/components/demands/demands-summary-section';
import { DemandsTimelineViews } from '@/components/demands/demands-timeline-views';

/**
 * Id do aviso que ensina o atalho de teclado (dívida E51).
 *
 * Vive no servidor porque `DemandBoardDnd` (cliente) desenha o aviso e os cartões
 * apontam para ele via `aria-describedby`.
 */
const KEYBOARD_HINT_ID = 'demand-board-keyboard-hint';

export interface DemandBoardSectionProps {
  tenantSlug: string;
  tenantId: string;
  eventId: string;
  canManage: boolean;
  canConfigure: boolean;
  /** Quem está olhando: é dele o atalho "Minhas". */
  userId: string;
  /** Instante único: situação do cartão, Gantt e calendário contam o mesmo "agora". */
  now: Date;
  query: DemandViewFilters & { vista?: string; de?: string; mes?: string };
}

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  O QUADRO NÃO É TRANSMITIDO EM PARTES (FASE 177 · ADR-622)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 *  Medido com 200 demandas, a página esperava `loadDemandBoard` (47–100 ms) para sair,
 *  e um `<Suspense>` aqui baixava o primeiro byte de 116 para 49 ms. Foi desfeito: o
 *  Next manda o conteúdo transmitido num `<div hidden>` e quem o mostra é um script
 *  inline — SEM JavaScript, o quadro ficava escondido atrás do esqueleto, e esta tela
 *  promete funcionar sem ele (F38/F50, dívida E50; o E2E "SEM JavaScript" pegou).
 *
 *  A seção continua separada da página pelo outro motivo: o evento já foi conferido
 *  lá, então uma falha AQUI é do quadro, e vira aviso dentro dele em vez de derrubar o
 *  cabeçalho e a navegação.
 */
export async function DemandBoardSection({
  tenantSlug,
  tenantId,
  eventId,
  canManage,
  canConfigure,
  userId,
  now,
  query,
}: DemandBoardSectionProps) {
  const { responsavel, equipe, situacao, busca, cartoes, vista, de, mes } = query;

  const requestedCards = Number.parseInt(cartoes ?? '', 10);
  const cardsPerColumn = Math.min(
    Math.max(Number.isFinite(requestedCards) ? requestedCards : DEMAND_COLUMN_PAGE_SIZE, 1),
    500,
  );

  const result = await loadDemandBoard({
    tenantId,
    eventId,
    cardsPerColumn,
    now,
    filters: {
      assigneeId: responsavel ?? null,
      teamId: equipe ?? null,
      situation: situacao ?? null,
      search: busca ?? null,
    },
  });

  if (!result.ok) {
    return (
      <Alert tone="danger" data-testid="demand-board-error">
        {result.message}
      </Alert>
    );
  }

  const { board } = result;
  const basePath = `/administracao/eventos/${eventId}/demandas`;
  const boardPath = tenantPath(tenantSlug, basePath);
  const view = isDemandView(vista) ? vista : 'kanban';
  const timeline = view === 'kanban' ? [] : toTimelineDemands(board.columns, now, board.timeZone);

  const ganttWindow =
    view === 'gantt'
      ? timelineWindow({
          anchorKey: ganttAnchorKey({
            requested: de ?? null,
            demands: timeline,
            timeZone: board.timeZone,
            now,
          }),
        })
      : null;

  const calendarKey =
    view === 'calendario'
      ? calendarMonthKey({
          requested: mes ?? null,
          timeZone: board.timeZone,
          now,
        })
      : null;

  /** O período que a pessoa ESCOLHEU: filtrar ou limpar não a tira dele. */
  const period =
    view === 'gantt' && ganttWindow && de
      ? ({ key: 'de', value: ganttWindow.fromKey } as const)
      : view === 'calendario' && calendarKey && mes
        ? ({ key: 'mes', value: calendarKey } as const)
        : undefined;

  const filters: DemandViewFilters = {
    responsavel,
    equipe,
    situacao,
    busca,
    cartoes,
  };
  const truncated = board.columns.some((column) => column.totalCards > column.cards.length);

  const moreCardsQuery = (totalInColumn: number): string => {
    const next = new URLSearchParams();

    if (responsavel) next.set('responsavel', responsavel);
    if (equipe) next.set('equipe', equipe);
    if (situacao) next.set('situacao', situacao);
    if (busca) next.set('busca', busca);

    next.set(
      'cartoes',
      String(Math.min(500, Math.max(totalInColumn, cardsPerColumn + DEMAND_COLUMN_PAGE_SIZE))),
    );

    if (view === 'gantt' && ganttWindow) {
      next.set('vista', 'gantt');
      next.set('de', ganttWindow.fromKey);
    }

    if (view === 'calendario' && calendarKey) {
      next.set('vista', 'calendario');
      next.set('mes', calendarKey);
    }

    return next.toString();
  };

  const moreCardsHrefByColumnId = Object.fromEntries(
    board.columns
      .filter((column) => column.totalCards > column.cards.length)
      .map((column) => [column.id, `${basePath}?${moreCardsQuery(column.totalCards)}`]),
  );
  const timelineMoreCardsHref = `${boardPath}?${moreCardsQuery(cardsPerColumn + DEMAND_COLUMN_PAGE_SIZE)}`;

  return (
    <>
      <DemandShortcutsBar
        shortcuts={demandShortcuts({
          summary: board.summary,
          userId: board.people.some((person) => person.id === userId) ? userId : null,
          filters,
        })}
        boardPath={boardPath}
        view={view}
        period={period}
      />

      <div className="flex flex-wrap items-start gap-2">
        {canManage ? (
          <DemandsCreateDetails
            tenantSlug={tenantSlug}
            eventId={eventId}
            columns={board.columns}
            teams={board.teams}
            people={board.people}
          />
        ) : null}

        <div className="min-w-0 flex-1 basis-72">
          <DemandFilters
            boardPath={boardPath}
            view={view}
            period={period}
            filters={{ responsavel, equipe, situacao, busca }}
            people={board.people}
            teams={board.teams}
            shown={board.columns.reduce((sum, column) => sum + column.totalCards, 0)}
            total={board.summary.total}
          />
        </div>
      </div>

      {view === 'kanban' ? (
        <DemandsKanbanBoard
          tenantSlug={tenantSlug}
          eventId={eventId}
          basePath={basePath}
          columns={board.columns}
          showTeam={board.teams.length > 1}
          moreCardsHrefByColumnId={moreCardsHrefByColumnId}
          canManage={canManage}
          keyboardHintId={KEYBOARD_HINT_ID}
        />
      ) : (
        <DemandsTimelineViews
          view={view}
          tenantSlug={tenantSlug}
          eventId={eventId}
          demands={timeline}
          timeZone={board.timeZone}
          now={now}
          filters={filters}
          truncated={truncated}
          cardsPerColumn={cardsPerColumn}
          moreCardsHref={timelineMoreCardsHref}
          ganttWindow={ganttWindow}
          calendarKey={calendarKey}
        />
      )}

      {board.columns.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Este quadro ainda não tem colunas.{' '}
          {canConfigure ? (
            <Link href={`${boardPath}/colunas`} className="underline underline-offset-4">
              Criar a primeira
            </Link>
          ) : null}
        </p>
      ) : null}

      <DemandsSummarySection summary={board.summary} teams={board.teams} />
    </>
  );
}
