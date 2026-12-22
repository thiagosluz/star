'use client';

import { mediaKitPeriodIsStale } from '@/domain/sponsors/media-kit-rules';
import { Button } from '@/components/ui';

/** Avisa que a data escrita no kit não é mais a do evento, e oferece trocá-la (FASE 198). */
export function MediaKitPeriodNotice({
  written,
  current,
  onUseCurrent,
}: {
  written: string;
  current: string;
  onUseCurrent: (value: string) => void;
}) {
  if (!mediaKitPeriodIsStale(written, current)) return null;

  return (
    <div
      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning bg-warning-soft p-3 text-xs text-warning-strong"
      data-testid="mediakit-period-stale"
    >
      <span>
        O evento está marcado para <strong>{current}</strong>, diferente do que o kit mostra.
      </span>
      <Button
        type="button"
        variant="outline"
        size="sm"
        data-testid="mediakit-period-update"
        onClick={() => onUseCurrent(current)}
      >
        Usar a data do evento
      </Button>
    </div>
  );
}
