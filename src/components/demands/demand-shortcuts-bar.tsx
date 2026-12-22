import Link from 'next/link';

import type { DemandShortcut } from '@/domain/events/demand-screen-rules';
import { demandViewQuery, type DemandView } from '@/components/admin/demand-view-switcher';
import { cn } from '@/lib/utils/cn';

/**
 * Os números do quadro, cada um levando às demandas que ele conta (FASE 197 · ADR-704).
 * São links: funcionam sem JavaScript, e clicar no que está ativo desfaz o filtro.
 */
export function DemandShortcutsBar({
  shortcuts,
  boardPath,
  view,
  period,
}: {
  shortcuts: readonly DemandShortcut[];
  boardPath: string;
  view: DemandView;
  period?: { key: 'de' | 'mes'; value: string };
}) {
  return (
    <nav aria-label="Atalhos do quadro" data-testid="demand-summary">
      <ul className="flex flex-wrap gap-2">
        {shortcuts.map((shortcut) => (
          <li key={shortcut.key}>
            <Link
              href={`${boardPath}?${demandViewQuery(view, shortcut.active ? {} : shortcut.filters, period)}`}
              aria-current={shortcut.active ? 'true' : undefined}
              data-testid={`demand-summary-${shortcut.key}`}
              className={cn(
                'inline-flex min-h-9 items-center gap-2 rounded-full border px-3 text-sm transition-colors',
                shortcut.active
                  ? 'border-primary bg-primary-soft font-medium text-brand'
                  : 'border-border bg-card hover:bg-surface-low',
              )}
            >
              {shortcut.label}
              <span
                className={cn(
                  'font-semibold tabular-nums',
                  shortcut.key === 'overdue' && shortcut.count > 0 && !shortcut.active
                    ? 'text-destructive'
                    : '',
                )}
              >
                {shortcut.count}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
