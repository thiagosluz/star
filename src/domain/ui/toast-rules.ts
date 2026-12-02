/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Regras puras da fila global de notificações Toast (FASE 160 · ADR-566)
 *
 *  Sem dependência de React ou DOM: governa deduplicação contra cliques repetidos,
 *  limite simultâneo de avisos na tela (FIFO) e duração padrão por severidade.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export type ToastTone = 'info' | 'success' | 'warning' | 'danger';

export interface ToastInput {
  id?: string;
  title: string;
  description?: string;
  tone?: ToastTone;
  durationMs?: number;
}

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  tone: ToastTone;
  durationMs: number;
  createdAt: number;
}

export const MAX_VISIBLE_TOASTS = 4;
export const TOAST_DEDUPE_WINDOW_MS = 1_500;
export const MIN_TOAST_DURATION_MS = 1_500;
export const MAX_TOAST_DURATION_MS = 15_000;

export function defaultToastDurationMs(tone: ToastTone): number {
  switch (tone) {
    case 'danger':
      return 6_500;
    case 'warning':
      return 5_500;
    case 'info':
    case 'success':
      return 4_000;
  }
}

export function normalizeToastDurationMs(durationMs: number | undefined, tone: ToastTone): number {
  if (typeof durationMs !== 'number' || !Number.isFinite(durationMs)) {
    return defaultToastDurationMs(tone);
  }
  return Math.min(MAX_TOAST_DURATION_MS, Math.max(MIN_TOAST_DURATION_MS, Math.round(durationMs)));
}

export function enqueueToast(
  queue: readonly ToastItem[],
  incoming: ToastInput,
  now: number,
  generateId: () => string,
): { queue: ToastItem[]; added: ToastItem | null } {
  const title = incoming.title.trim();
  if (!title) {
    return { queue: [...queue], added: null };
  }

  const description = incoming.description?.trim() || undefined;
  const tone: ToastTone = incoming.tone ?? 'info';

  const duplicate = queue.find(
    (item) =>
      item.tone === tone &&
      item.title === title &&
      item.description === description &&
      now - item.createdAt <= TOAST_DEDUPE_WINDOW_MS,
  );
  if (duplicate) {
    return { queue: [...queue], added: null };
  }

  const nextItem: ToastItem = {
    id: incoming.id?.trim() || generateId(),
    title,
    description,
    tone,
    durationMs: normalizeToastDurationMs(incoming.durationMs, tone),
    createdAt: now,
  };

  const nextQueue = [...queue, nextItem];
  if (nextQueue.length > MAX_VISIBLE_TOASTS) {
    return {
      queue: nextQueue.slice(nextQueue.length - MAX_VISIBLE_TOASTS),
      added: nextItem,
    };
  }

  return { queue: nextQueue, added: nextItem };
}

export function removeToast(queue: readonly ToastItem[], id: string): ToastItem[] {
  return queue.filter((item) => item.id !== id);
}
