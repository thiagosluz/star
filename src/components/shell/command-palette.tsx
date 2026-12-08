'use client';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  SHELL — Command Palette Global (`Ctrl+K` / `Cmd+K`) (FASE 161 · ADR-567)
 *
 *  Abre sobre `<dialog>` nativo (`showModal()`) com busca sem acento, atalhos do
 *  evento ativo e navegação por teclado (`ArrowDown`/`ArrowUp`/`Enter`/`Esc`).
 *  Quando fechado retorna `null` — garantindo 0 px de impacto visual no shell.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { CornerDownLeft, Search, X } from 'lucide-react';

import {
  buildEventContextCommands,
  filterCommandPaletteItems,
  nextCommandIndex,
  type CommandPaletteItem,
} from '@/domain/shell/command-palette-rules';
import { startNavigationProgress } from '@/components/ui/navigation-progress-bar';
import { cn } from '@/lib/utils/cn';

const OPEN_PALETTE_EVENT = 'koveno:open-command-palette';

/** Permite que botões ou atalhos externos abram o Command Palette sob demanda. */
export function openCommandPalette(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(OPEN_PALETTE_EVENT));
}

/**
 * Botão visível que descobre e aciona a navegação rápida (`Ctrl+K`) para quem
 * não conhece o atalho de teclado — funciona tanto na barra lateral (expandida
 * ou recolhida) quanto no cabeçalho mobile.
 */
export function CommandPaletteTrigger({
  collapsed = false,
  compact = false,
}: {
  collapsed?: boolean;
  compact?: boolean;
}) {
  if (collapsed || compact) {
    return (
      <button
        type="button"
        onClick={openCommandPalette}
        title="Navegação rápida (Ctrl+K)"
        aria-label="Navegação rápida (Ctrl+K)"
        data-testid={compact ? 'command-palette-trigger-mobile' : 'command-palette-trigger'}
        className="inline-flex size-9 shrink-0 items-center justify-center rounded-md border border-border bg-surface-low text-muted-foreground transition-colors hover:bg-surface-high hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <Search className="size-4" aria-hidden />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={openCommandPalette}
      // O nome é o texto visível: um rótulo diferente quebra o comando de voz (WCAG 2.5.3).
      aria-keyshortcuts="Control+K Meta+K"
      data-testid="command-palette-trigger"
      className="flex w-full items-center justify-between gap-2 rounded-md border border-border bg-surface-low px-3 py-2 text-xs text-muted-foreground transition-colors hover:bg-surface-high hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <span className="inline-flex min-w-0 items-center gap-2 truncate">
        <Search className="size-3.5 shrink-0" aria-hidden />
        <span className="truncate">Busca rápida…</span>
      </span>
      <kbd className="shrink-0 rounded border border-border bg-card px-1.5 py-0.5 font-sans text-xs font-medium text-muted-foreground">
        Ctrl+K
      </kbd>
    </button>
  );
}

export function CommandPalette({
  items,
  helpItems = [],
}: {
  items: readonly CommandPaletteItem[];
  /**
   * Os guias da central (F189). Entram só quando há busca: a lista vazia continua sendo
   * "para onde ir", e os guias aparecem quando a pessoa pergunta "como faço".
   */
  helpItems?: readonly CommandPaletteItem[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const allItems = useMemo(() => {
    const eventItems = buildEventContextCommands(pathname);
    if (eventItems.length === 0) return [...items];
    const seen = new Set(eventItems.map((item) => item.href));
    return [...eventItems, ...items.filter((item) => !seen.has(item.href))];
  }, [items, pathname]);

  const filtered = useMemo(
    () => filterCommandPaletteItems(query.trim() ? [...allItems, ...helpItems] : allItems, query),
    [allItems, helpItems, query],
  );

  const safeActiveIndex = filtered.length > 0 ? Math.min(activeIndex, filtered.length - 1) : 0;

  const close = useCallback(() => {
    setOpen(false);
    setQuery('');
    setActiveIndex(0);
  }, []);

  const navigateTo = useCallback(
    (item: CommandPaletteItem) => {
      close();
      if (item.href === pathname) return;
      startNavigationProgress();
      router.push(item.href as never);
    },
    [close, pathname, router],
  );

  // Atalho global Ctrl+K / Cmd+K e evento imperativo
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen((prev) => {
          if (prev) {
            setQuery('');
            setActiveIndex(0);
            return false;
          }
          return true;
        });
      }
    };

    const onOpenEvent = () => setOpen(true);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener(OPEN_PALETTE_EVENT, onOpenEvent);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener(OPEN_PALETTE_EVENT, onOpenEvent);
    };
  }, []);

  // Sincroniza <dialog>.showModal() e foco no campo de busca
  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    if (!dialog) return;

    const opener = document.activeElement as HTMLElement | null;
    if (!dialog.open) dialog.showModal();
    inputRef.current?.focus();

    return () => {
      if (dialog.open) dialog.close();
      opener?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Navegação rápida"
      data-testid="command-palette-dialog"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) close();
      }}
      className="m-auto mt-[12vh] w-[calc(100%-2rem)] max-w-xl overflow-hidden rounded-xl border border-border bg-popover p-0 text-foreground shadow-card backdrop:bg-inverse-surface/50"
    >
      <div className="flex items-center gap-2.5 border-b border-border px-4 py-3">
        <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <input
          ref={inputRef}
          type="search"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              setActiveIndex((prev) => nextCommandIndex(prev, filtered.length, 1));
            } else if (event.key === 'ArrowUp') {
              event.preventDefault();
              setActiveIndex((prev) => nextCommandIndex(prev, filtered.length, -1));
            } else if (event.key === 'Enter') {
              const target = filtered[safeActiveIndex];
              if (target) {
                event.preventDefault();
                navigateTo(target);
              }
            }
          }}
          placeholder="Ir para tela ou módulo do evento… (ex.: programação, mídia kit, crachá)"
          aria-label="Buscar tela ou módulo"
          data-testid="command-palette-input"
          className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
        />
        <button
          type="button"
          onClick={close}
          aria-label="Fechar navegação rápida"
          data-testid="command-palette-close"
          className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-surface-high hover:text-foreground"
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>

      <div
        role="listbox"
        aria-label="Destinos disponíveis"
        data-testid="command-palette-list"
        className="max-h-80 overflow-y-auto p-2"
      >
        {filtered.length === 0 ? (
          <p className="px-3 py-8 text-center text-sm text-muted-foreground">
            Nenhum destino encontrado para &ldquo;{query}&rdquo;.
          </p>
        ) : (
          filtered.map((item, index) => {
            const isActive = index === safeActiveIndex;
            return (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={isActive}
                data-testid="command-palette-option"
                data-href={item.href}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => navigateTo(item)}
                className={cn(
                  'flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors',
                  isActive
                    ? 'bg-primary-soft text-brand'
                    : 'text-foreground hover:bg-surface-low',
                )}
              >
                <span className="min-w-0 truncate font-medium">{item.label}</span>
                <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                  <span className="rounded bg-surface-high px-1.5 py-0.5 text-xs font-medium">
                    {item.group}
                  </span>
                  {isActive ? <CornerDownLeft className="size-3.5 text-brand" aria-hidden /> : null}
                </span>
              </button>
            );
          })
        )}
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-border bg-surface-low/60 px-4 py-2 text-xs text-muted-foreground">
        <span>Use ↑ ↓ para navegar e Enter para abrir</span>
        <span>Esc para fechar · Ctrl+K</span>
      </div>
    </dialog>
  );
}
