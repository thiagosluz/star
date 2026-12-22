'use client';

import { useOptimistic } from 'react';
import { CalendarClock, CheckCircle2, Loader2, MessageSquare, Users } from 'lucide-react';

import { moveDemandAction, moveDemandFormAction } from '@/app/actions/demand-actions';
import { DemandBoardDnd } from '@/components/admin/demand-board-dnd';
import { demandSituationTone } from '@/components/admin/demand-situation-tone';
import { AppLink } from '@/components/ui/app-link';
import { Badge } from '@/components/ui/badge';
import { applyOptimisticDemandMove, type OptimisticDemandMove } from '@/domain/events/demand-optimistic-rules';
import { demandCardFacts } from '@/domain/events/demand-screen-rules';
import { concordarPt } from '@/domain/shared/text-rules';
import { tenantPath } from '@/domain/tenancy/resolution';
import type { DemandCard, DemandColumnView } from '@/lib/events/demand-service';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  AS COLUNAS DO QUADRO, COM O MOVIMENTO OTIMISTA (FASE 177 · ADR-620)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 *  A FASE 38 desenhava os cartões no servidor e o arrastar só mandava o movimento:
 *  o cartão ficava parado no lugar antigo até a resposta voltar. Para ele mudar de
 *  lugar no instante do gesto, quem desenha as colunas precisa ser o cliente — é o
 *  único lado que conhece o estado otimista. Os DADOS continuam vindo do servidor,
 *  já lidos pela página; o cliente só os reordena enquanto a escrita está em voo.
 *
 *  O que não mudou: o formulário de cada cartão continua sendo o caminho sem
 *  JavaScript (E50), e o movimento só existe se a escrita condicional aceitar
 *  (ADR-203). Recusado, o `useOptimistic` descarta o rascunho ao fim da transição e a
 *  tela volta a ser a do servidor, com a mensagem dele.
 */
interface OptimisticBoard {
  columns: DemandColumnView[];
  movingId: string | null;
}

export function DemandKanbanColumns({
  tenantSlug,
  eventId,
  basePath,
  columns,
  moreCardsHrefByColumnId,
  canManage,
  keyboardHintId,
  showTeam = false,
}: {
  tenantSlug: string;
  eventId: string;
  basePath: string;
  columns: DemandColumnView[];
  moreCardsHrefByColumnId: Record<string, string>;
  canManage: boolean;
  keyboardHintId: string;
  /** Com uma equipe só, o nome dela em todo cartão não distingue nada. */
  showTeam?: boolean;
}) {
  const [board, moveOptimistically] = useOptimistic<OptimisticBoard, OptimisticDemandMove>(
    { columns, movingId: null },
    (current, move) => ({
      columns: applyOptimisticDemandMove(current.columns, move),
      movingId: move.demandId,
    }),
  );

  return (
    <DemandBoardDnd
      action={moveDemandAction}
      tenantSlug={tenantSlug}
      eventId={eventId}
      canMove={canManage}
      keyboardHintId={keyboardHintId}
      onOptimisticMove={moveOptimistically}
    >
      {board.columns.map((column) => {
        const moreHref = moreCardsHrefByColumnId[column.id];

        return (
          <section
            key={column.id}
            data-column-drop={column.id}
            data-testid={`demand-column-${column.id}`}
            className="flex flex-col gap-2 rounded-lg border border-border bg-card/60 p-2 lg:min-h-40"
          >
            <header className="flex items-center justify-between gap-2 px-1">
              <h2 className="flex items-center gap-1.5 text-sm font-medium">
                {column.name}
                {column.isDone ? (
                  <>
                    <CheckCircle2 className="size-3.5 text-muted-foreground" aria-hidden />
                    <span className="sr-only">(conclui a demanda)</span>
                  </>
                ) : null}
              </h2>
              <span className="text-xs text-muted-foreground" data-testid={`demand-column-count-${column.id}`}>
                {column.totalCards}
              </span>
            </header>

            {column.cards.length === 0 ? (
              <p className="hidden px-1 py-4 text-xs text-muted-foreground lg:block">Nenhuma demanda aqui.</p>
            ) : null}

            {column.totalCards > column.cards.length && moreHref ? (
              <p
                className="rounded-md border border-dashed border-border px-2 py-1.5 text-xs text-muted-foreground"
                data-testid={`demand-column-truncated-${column.id}`}
              >
                Mostrando {column.cards.length} de {column.totalCards} demandas.{' '}
                <AppLink
                  href={moreHref}
                  className="underline underline-offset-4"
                  data-testid={`demand-column-more-${column.id}`}
                >
                  Ver mais
                </AppLink>
              </p>
            ) : null}

            {column.cards.map((card, index) => (
              <DemandCardItem
                key={card.id}
                card={card}
                columnId={column.id}
                columnIsDone={column.isDone}
                showTeam={showTeam}
                index={index}
                columns={board.columns}
                tenantSlug={tenantSlug}
                eventId={eventId}
                basePath={basePath}
                canManage={canManage}
                keyboardHintId={keyboardHintId}
                moving={board.movingId === card.id}
              />
            ))}
          </section>
        );
      })}
    </DemandBoardDnd>
  );
}

function DemandCardItem({
  card,
  columnId,
  columnIsDone,
  showTeam,
  index,
  columns,
  tenantSlug,
  eventId,
  basePath,
  canManage,
  keyboardHintId,
  moving,
}: {
  card: DemandCard;
  columnId: string;
  columnIsDone: boolean;
  showTeam: boolean;
  index: number;
  columns: DemandColumnView[];
  tenantSlug: string;
  eventId: string;
  basePath: string;
  canManage: boolean;
  keyboardHintId: string;
  moving: boolean;
}) {
  const facts = demandCardFacts(card, columnIsDone);
  const hasFacts = facts.priority || facts.due || facts.situation || card.commentCount > 0 || moving;

  return (
    <article
      data-demand-id={card.id}
      data-demand-column={columnId}
      data-demand-index={index}
      data-demand-situation={card.situation}
      data-demand-title={card.title}
      data-pending={moving ? 'true' : undefined}
      aria-busy={moving || undefined}
      tabIndex={canManage ? 0 : undefined}
      aria-describedby={canManage ? keyboardHintId : undefined}
      draggable={canManage}
      data-testid={`demand-card-${card.id}`}
      className={`space-y-2 rounded-md border p-2 text-sm transition-opacity ${demandSituationTone(card.situation)} ${
        moving ? 'opacity-70' : ''
      }`}
    >
      <AppLink
        href={tenantPath(tenantSlug, `${basePath}/${card.id}`)}
        className="block font-medium underline-offset-2 hover:underline"
        data-testid={`demand-card-title-${card.id}`}
      >
        {card.title}
      </AppLink>

      {hasFacts ? (
        <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {facts.priority ? (
            <Badge tone={facts.priority.tone} size="sm" data-testid={`demand-card-priority-${card.id}`}>
              {facts.priority.label}
            </Badge>
          ) : null}
          {facts.due ? (
            <span
              className={`flex items-center gap-1 ${card.situation === 'OVERDUE' ? 'font-medium text-destructive' : ''}`}
              data-testid={`demand-card-due-${card.id}`}
            >
              <CalendarClock className="size-3" aria-hidden />
              {facts.due}
            </span>
          ) : null}
          {facts.situation ? (
            <span data-testid={`demand-card-situation-${card.id}`}>{facts.situation}</span>
          ) : null}
          {card.commentCount > 0 ? (
            <span className="flex items-center gap-1">
              <MessageSquare className="size-3" aria-hidden />
              <span aria-hidden>{card.commentCount}</span>
              <span className="sr-only">{concordarPt(`${card.commentCount} comentário(s)`)}</span>
            </span>
          ) : null}
          {moving ? (
            <span className="flex items-center gap-1" data-testid={`demand-card-saving-${card.id}`}>
              <Loader2 className="size-3 animate-spin" aria-hidden />
              salvando
            </span>
          ) : null}
        </p>
      ) : null}

      <p
        className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground"
        data-testid={`demand-card-people-${card.id}`}
      >
        <Users className="size-3" aria-hidden />
        {card.assignees.length > 0
          ? card.assignees.map((assignee) => assignee.name).join(', ')
          : 'Sem responsável'}
        {showTeam && card.teamName ? <span>· {card.teamName}</span> : null}
      </p>

      {/* Caminho nativo sem JavaScript; arrastar/teclado atua como atalho progressivo. */}
      {canManage && columns.length > 1 ? (
        <details data-testid={`demand-move-${card.id}`}>
          <summary className="cursor-pointer py-1 text-xs text-muted-foreground hover:text-foreground">
            Mover<span className="sr-only"> &quot;{card.title}&quot;</span>
          </summary>
          <form action={moveDemandFormAction} className="mt-1 flex items-center gap-1">
            <input type="hidden" name="tenantSlug" value={tenantSlug} />
            <input type="hidden" name="eventId" value={eventId} />
            <input type="hidden" name="demandId" value={card.id} />
            <input type="hidden" name="fromColumnId" value={columnId} />
            <select
              /** A chave pela coluna: o cartão que mudou de coluna remonta o seletor nela. */
              key={columnId}
              name="toColumnId"
              defaultValue={columnId}
              aria-label={`Mover "${card.title}" para`}
              className="min-w-0 flex-1 rounded-md border border-border bg-background px-1.5 py-1 text-xs"
              data-testid={`demand-move-select-${card.id}`}
            >
              {columns.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="rounded-md border border-border px-2 py-1 text-xs hover:bg-accent"
              data-testid={`demand-move-submit-${card.id}`}
            >
              Mover
            </button>
          </form>
        </details>
      ) : null}
    </article>
  );
}
