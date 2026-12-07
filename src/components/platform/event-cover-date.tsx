import { eventCoverPlaceholder } from '@/domain/events/event-card-rules';

/**
 * A capa de quem não tem capa (F185 · ADR-661): o dia e o mês do evento, grandes.
 *
 * Decorativa para o leitor de tela (`aria-hidden`): a data completa já está escrita
 * no corpo do cartão, e anunciá-la duas vezes seria ruído.
 */
export function EventCoverDate({ startsAt, timeZone }: { startsAt: Date; timeZone?: string }) {
  const cover = eventCoverPlaceholder(startsAt, timeZone);

  return (
    <div
      aria-hidden
      data-testid="event-cover-date"
      className="flex size-full flex-col items-center justify-center bg-gradient-to-br from-primary/15 via-muted to-muted/80 p-6 text-center text-primary"
    >
      <span className="text-4xl font-bold leading-none tabular-nums">{cover.day}</span>
      <span className="mt-1 text-sm font-semibold uppercase tracking-wide">{cover.month}</span>
    </div>
  );
}
