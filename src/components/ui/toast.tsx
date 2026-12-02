'use client';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  UI — Notificações Toast globais acessíveis (FASE 160 · ADR-566)
 *
 *  Store leve de módulo (sem Context Provider no RootLayout, seguindo o mesmo
 *  padrão de `NavigationProgressBar` e `UnsavedChangesDialog`) + `<Toaster />`
 *  com `aria-live="polite"`, `role="status"` / `role="alert"` e auto-dismiss.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle, type LucideIcon } from 'lucide-react';

import {
  enqueueToast,
  removeToast,
  type ToastInput,
  type ToastItem,
  type ToastTone,
} from '@/domain/ui/toast-rules';
import { cn } from '@/lib/utils/cn';

const EMPTY_TOASTS: ToastItem[] = [];
let toastQueue: ToastItem[] = EMPTY_TOASTS;
let sequence = 0;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): ToastItem[] {
  return toastQueue;
}

function getServerSnapshot(): ToastItem[] {
  return EMPTY_TOASTS;
}

function nextToastId(): string {
  sequence += 1;
  return `toast-${Date.now()}-${sequence}`;
}

export function pushToast(input: ToastInput): string | null {
  const { queue, added } = enqueueToast(toastQueue, input, Date.now(), nextToastId);
  if (!added) return null;
  toastQueue = queue;
  notify();
  return added.id;
}

export function dismissToast(id: string): void {
  const next = removeToast(toastQueue, id);
  if (next.length === toastQueue.length) return;
  toastQueue = next;
  notify();
}

export function clearToasts(): void {
  if (toastQueue.length === 0) return;
  toastQueue = EMPTY_TOASTS;
  notify();
}

type ToastShortcutOptions = Omit<ToastInput, 'title' | 'tone'>;

export const toast = Object.assign(
  (input: ToastInput) => pushToast(input),
  {
    success: (title: string, options?: ToastShortcutOptions) =>
      pushToast({ ...options, title, tone: 'success' }),
    error: (title: string, options?: ToastShortcutOptions) =>
      pushToast({ ...options, title, tone: 'danger' }),
    warning: (title: string, options?: ToastShortcutOptions) =>
      pushToast({ ...options, title, tone: 'warning' }),
    info: (title: string, options?: ToastShortcutOptions) =>
      pushToast({ ...options, title, tone: 'info' }),
    dismiss: dismissToast,
    clear: clearToasts,
  },
);

const TOAST_STYLE: Record<ToastTone, { icon: LucideIcon; className: string; iconClass: string }> = {
  info: {
    icon: Info,
    className: 'border-secondary/60 bg-popover text-foreground',
    iconClass: 'text-secondary-strong',
  },
  success: {
    icon: CheckCircle2,
    className: 'border-success/50 bg-popover text-foreground',
    iconClass: 'text-success-strong',
  },
  warning: {
    icon: AlertTriangle,
    className: 'border-warning/50 bg-popover text-foreground',
    iconClass: 'text-warning-strong',
  },
  danger: {
    icon: XCircle,
    className: 'border-destructive/50 bg-popover text-foreground',
    iconClass: 'text-destructive',
  },
};

function ToastCard({ item }: { item: ToastItem }) {
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const timer = setTimeout(() => {
      dismissToast(item.id);
    }, item.durationMs);
    return () => clearTimeout(timer);
  }, [item.id, item.durationMs, paused]);

  const style = TOAST_STYLE[item.tone];
  const Icon = style.icon;

  return (
    <div
      role={item.tone === 'danger' ? 'alert' : 'status'}
      data-testid="koveno-toast"
      data-tone={item.tone}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className={cn(
        'pointer-events-auto flex w-full items-start gap-3 rounded-lg border p-3.5 text-sm shadow-card transition-all',
        style.className,
      )}
    >
      <Icon className={cn('mt-0.5 size-4 shrink-0', style.iconClass)} aria-hidden />
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="font-medium leading-snug text-foreground">{item.title}</p>
        {item.description ? (
          <p className="text-xs leading-relaxed text-muted-foreground">{item.description}</p>
        ) : null}
      </div>
      <button
        type="button"
        onClick={() => dismissToast(item.id)}
        aria-label="Fechar notificação"
        data-testid="koveno-toast-close"
        className="inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-surface-high hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <X className="size-3.5" aria-hidden />
      </button>
    </div>
  );
}

export function Toaster() {
  const items = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  return (
    <div
      aria-live="polite"
      aria-relevant="additions text"
      data-testid="koveno-toaster"
      className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex flex-col gap-2 sm:left-auto sm:right-4 sm:w-full sm:max-w-sm"
    >
      {items.map((item) => (
        <ToastCard key={item.id} item={item} />
      ))}
    </div>
  );
}
