import Link from 'next/link';
import { CalendarDays, MapPin, Radio } from 'lucide-react';

import { EventCoverDate } from '@/components/platform/event-cover-date';
import { MediaImage } from '@/components/ui/media-image';
import { getEventCategoryLabel, type EventCategoryKey } from '@/domain/events/event-category-rules';
import { eventModalityLabel, type EventModalityValue } from '@/domain/events/event-modality-rules';
import { coverObjectPosition } from '@/domain/media/cover-focus-rules';
import { dateTimeFormat } from '@/domain/shared/intl-format';

function formatEventDate(startsAt: Date, endsAt: Date): string {
  const dateFormatter = dateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const timeFormatter = dateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const sameDay =
    // Pelo texto, e não por `getDate()`: o servidor roda em UTC, e o dia é o da plataforma.
    dateFormatter.format(startsAt) === dateFormatter.format(endsAt);

  if (sameDay) {
    return `${dateFormatter.format(startsAt)} · ${timeFormatter.format(startsAt)} às ${timeFormatter.format(endsAt)}`;
  }

  return `${dateFormatter.format(startsAt)} até ${dateFormatter.format(endsAt)}`;
}

export interface PublicEventCardData {
  id: string;
  title: string;
  summary: string | null;
  coverImageUrl: string | null;
  /** Ausentes na resposta em cache anterior à FASE 201: valem o centro. */
  coverFocalX?: number;
  coverFocalY?: number;
  modality: EventModalityValue;
  category: EventCategoryKey | null;
  city: string | null;
  state: string | null;
  /** `string` quando a lista veio do cache. */
  startsAt: Date | string;
  endsAt: Date | string;
  tenantSlug: string;
  tenantName: string;
  tenantLogoUrl: string | null;
}

/**
 * O cartão de evento da plataforma — o MESMO na home e em `/eventos` (FASE 201 · ADR-726).
 *
 * Eram dois desenhos do mesmo dado: a home não mostrava a capa e a lista a cortava pelo
 * meio. O título é o link; a capa leva ao mesmo lugar e por isso sai da ordem do teclado.
 */
export function PublicEventCard({
  event,
  href,
  heading: Heading = 'h2',
}: {
  event: PublicEventCardData;
  href: string;
  /** `h3` quando a lista já tem um título próprio acima. */
  heading?: 'h2' | 'h3';
}) {
  return (
    <article
      className="group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-xs transition duration-200 hover:-translate-y-1 hover:border-primary/40 hover:shadow-md"
      data-testid={`event-card-${event.id}`}
    >
      <div className="relative aspect-video w-full overflow-hidden bg-muted">
        <Link href={href} tabIndex={-1} aria-hidden className="block size-full">
          {event.coverImageUrl ? (
            <MediaImage
              src={event.coverImageUrl}
              alt=""
              sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
              className="size-full object-cover transition duration-300 group-hover:scale-105"
              style={{ objectPosition: coverObjectPosition(event.coverFocalX, event.coverFocalY) }}
              data-testid="event-card-cover"
            />
          ) : (
            <EventCoverDate startsAt={new Date(event.startsAt)} />
          )}
        </Link>
      </div>

      <div className="flex flex-1 flex-col p-5">
        {/* Fora da capa: a etiqueta por cima cobria o canto da arte. */}
        <div className="flex flex-wrap gap-1.5 text-xs">
          <span className="rounded-md border border-border px-2 py-0.5 font-medium text-foreground">
            {eventModalityLabel(event.modality)}
          </span>
          {event.category ? (
            <span className="rounded-md border border-border bg-muted/60 px-2 py-0.5 font-medium text-foreground">
              {getEventCategoryLabel(event.category)}
            </span>
          ) : null}
        </div>

        <Heading className="mt-2 line-clamp-2 text-lg font-bold leading-snug tracking-tight text-foreground">
          <Link href={href} className="hover:underline">
            {event.title}
          </Link>
        </Heading>

        <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-primary">
          <CalendarDays className="size-3.5 shrink-0" aria-hidden />
          <time>{formatEventDate(new Date(event.startsAt), new Date(event.endsAt))}</time>
        </p>

        {event.summary ? (
          <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
            {event.summary}
          </p>
        ) : null}

        <div className="mt-auto pt-4">
          <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-3 text-xs text-muted-foreground">
            <Link
              href={`/t/${event.tenantSlug}`}
              className="flex min-h-6 min-w-0 items-center gap-2 hover:text-foreground"
            >
              {event.tenantLogoUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={event.tenantLogoUrl}
                  alt=""
                  className="size-5 shrink-0 rounded-full object-cover"
                />
              ) : (
                <span
                  aria-hidden
                  className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold"
                >
                  {event.tenantName.slice(0, 1).toUpperCase()}
                </span>
              )}
              <span className="truncate font-medium">{event.tenantName}</span>
            </Link>

            {event.modality === 'ONLINE' ? (
              <span className="inline-flex shrink-0 items-center gap-1 font-medium text-success-strong">
                <Radio className="size-3" aria-hidden />
                Online
              </span>
            ) : (
              <span className="inline-flex max-w-[45%] shrink-0 items-center gap-1">
                <MapPin className="size-3 shrink-0" aria-hidden />
                <span className="truncate">
                  {event.city ?? 'Local'}
                  {event.state ? `/${event.state}` : ''}
                </span>
              </span>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
