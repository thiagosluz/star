'use client';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  STORE DO SINO DE NOTIFICAÇÕES (FASE 190)
 *
 *  O `AppShell` monta dois `<NotificationBell />` ao mesmo tempo no DOM (`sidebar`
 *  e `mobile`, escondendo um via CSS). Antes, cada instância mantinha seu próprio
 *  `useState`/`useEffect` e chamava uma Server Action (`POST`) — dobrando leituras
 *  e colocando polling na fila sequencial de ações do Next.
 *
 *  Este store usa `useSyncExternalStore`, deduplica requisições em voo por
 *  `tenantSlug`, consulta `GET /api/t/[tenantSlug]/notificacoes` e mantém um único
 *  timer/listener de foco enquanto houver pelo menos uma instância montada.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { markNotificationsSeenAction } from '@/app/actions/notification-actions';
import type { NotificationFeedPayload } from '@/domain/communication/notification-bell-rules';

export const NOTIFICATION_POLL_MS = 60_000;

export interface NotificationBellSnapshot {
  feed: NotificationFeedPayload | null;
  failed: boolean;
  nowMs: number;
}

interface TenantBellEntry {
  snapshot: NotificationBellSnapshot;
  listeners: Set<() => void>;
  inFlight: Promise<void> | null;
  cleanup?: () => void;
}

const DEFAULT_SNAPSHOT: NotificationBellSnapshot = Object.freeze({
  feed: null,
  failed: false,
  nowMs: 0,
});

const stores = new Map<string, TenantBellEntry>();

function ensureEntry(tenantSlug: string): TenantBellEntry {
  let entry = stores.get(tenantSlug);
  if (!entry) {
    entry = {
      snapshot: { feed: null, failed: false, nowMs: Date.now() },
      listeners: new Set(),
      inFlight: null,
    };
    stores.set(tenantSlug, entry);
  }
  return entry;
}

function emit(entry: TenantBellEntry): void {
  for (const listener of entry.listeners) {
    listener();
  }
}

export function getNotificationBellSnapshot(tenantSlug: string): NotificationBellSnapshot {
  return stores.get(tenantSlug)?.snapshot ?? DEFAULT_SNAPSHOT;
}

export function getNotificationBellServerSnapshot(): NotificationBellSnapshot {
  return DEFAULT_SNAPSHOT;
}

export function loadNotificationFeed(tenantSlug: string): Promise<void> {
  const entry = ensureEntry(tenantSlug);
  if (entry.inFlight) return entry.inFlight;

  const task = (async () => {
    try {
      const response = await fetch(`/api/t/${encodeURIComponent(tenantSlug)}/notificacoes`, {
        method: 'GET',
        cache: 'no-store',
      });
      if (!response.ok) {
        await response.body?.cancel().catch(() => {});
        entry.snapshot = { ...entry.snapshot, failed: true, nowMs: Date.now() };
        emit(entry);
        return;
      }
      const data = (await response.json()) as {
        ok?: boolean;
        newCount?: number;
        items?: NotificationFeedPayload['items'];
      };
      if (!data.ok || typeof data.newCount !== 'number' || !Array.isArray(data.items)) {
        entry.snapshot = { ...entry.snapshot, failed: true, nowMs: Date.now() };
        emit(entry);
        return;
      }
      entry.snapshot = {
        feed: { newCount: data.newCount, items: data.items },
        failed: false,
        nowMs: Date.now(),
      };
      emit(entry);
    } catch {
      entry.snapshot = { ...entry.snapshot, failed: true, nowMs: Date.now() };
      emit(entry);
    } finally {
      entry.inFlight = null;
    }
  })();

  entry.inFlight = task;
  return task;
}

export function subscribeNotificationBell(tenantSlug: string, listener: () => void): () => void {
  const entry = ensureEntry(tenantSlug);
  entry.listeners.add(listener);

  if (entry.listeners.size === 1 && !entry.cleanup && typeof window !== 'undefined') {
    const first = window.setTimeout(() => void loadNotificationFeed(tenantSlug), 0);
    const onFocus = () => void loadNotificationFeed(tenantSlug);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void loadNotificationFeed(tenantSlug);
    }, NOTIFICATION_POLL_MS);
    window.addEventListener('focus', onFocus);

    entry.cleanup = () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }

  return () => {
    entry.listeners.delete(listener);
    if (entry.listeners.size === 0) {
      entry.cleanup?.();
      entry.cleanup = undefined;
    }
  };
}

export async function markTenantNotificationsSeen(tenantSlug: string): Promise<void> {
  const entry = ensureEntry(tenantSlug);
  const current = entry.snapshot.feed;
  if (!current || current.newCount === 0) return;

  const previousCount = current.newCount;
  entry.snapshot = {
    ...entry.snapshot,
    feed: { ...current, newCount: 0 },
  };
  emit(entry);

  const marked = await markNotificationsSeenAction(tenantSlug);
  if (!marked.ok) {
    const latest = entry.snapshot.feed;
    if (latest) {
      entry.snapshot = {
        ...entry.snapshot,
        feed: { ...latest, newCount: previousCount },
      };
      emit(entry);
    }
  }
}

export function resetNotificationBellStoreForTests(): void {
  for (const entry of stores.values()) {
    entry.cleanup?.();
  }
  stores.clear();
}
