'use client';

import { RefreshCw, ScanLine, Wifi, WifiOff } from 'lucide-react';
import { concordarPt } from '@/domain/shared/text-rules';

/** Cabeçalho de status online/offline e sincronização da fila IndexedDB do monitor. */
export function MonitorOfflineBanner({
  isOnline,
  isSyncing,
  pendingCount,
  failedCount = 0,
  lastSyncResult,
  onSyncQueue,
  onRetryFailed,
}: {
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  failedCount?: number;
  lastSyncResult: string | null;
  onSyncQueue: () => void;
  onRetryFailed?: () => void;
}) {
  return (
    <header className="space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
          <ScanLine className="size-5 text-primary" aria-hidden />
          Modo monitor
        </h2>

        <div className="flex items-center gap-2">
          <span
            data-testid="monitor-connection-status"
            data-online={isOnline ? 'true' : 'false'}
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium border ${
              !isOnline
                ? 'border-destructive/40 bg-destructive-soft text-destructive'
                : isSyncing
                  ? 'border-warning/40 bg-warning-soft text-warning-strong'
                  : 'border-success/40 bg-success-soft text-success-strong'
            }`}
          >
            {!isOnline ? <WifiOff className="size-3.5 shrink-0" aria-hidden /> : <Wifi className="size-3.5 shrink-0" aria-hidden />}
            {!isOnline ? 'Offline' : isSyncing ? 'Sincronizando' : 'Online'}
          </span>

          {pendingCount > 0 ? (
            <span
              data-testid="monitor-pending-count"
              className="rounded-full bg-warning/20 px-2 py-0.5 text-xs font-semibold text-warning-strong"
            >
              {concordarPt(`${pendingCount} pendente(s)`)}
            </span>
          ) : null}

          {failedCount > 0 ? (
            <span
              data-testid="monitor-failed-count"
              className="rounded-full bg-destructive/15 px-2 py-0.5 text-xs font-semibold text-destructive"
            >
              {concordarPt(`${failedCount} falha(s)`)}
            </span>
          ) : null}

          {pendingCount > 0 && isOnline ? (
            <button
              type="button"
              onClick={onSyncQueue}
              disabled={isSyncing}
              data-testid="sync-offline-queue"
              className="inline-flex items-center gap-1 rounded border border-border bg-background px-2 py-1 text-xs font-medium hover:bg-muted disabled:opacity-60"
            >
              <RefreshCw className={`size-3 ${isSyncing ? 'animate-spin' : ''}`} aria-hidden />
              Sincronizar
            </button>
          ) : null}

          {failedCount > 0 && onRetryFailed ? (
            <button
              type="button"
              onClick={onRetryFailed}
              disabled={isSyncing}
              data-testid="retry-failed-queue"
              className="inline-flex items-center gap-1 rounded border border-destructive/40 bg-background px-2 py-1 text-xs font-medium text-destructive hover:bg-destructive/10 disabled:opacity-60"
            >
              <RefreshCw className={`size-3 ${isSyncing ? 'animate-spin' : ''}`} aria-hidden />
              Reenviar falhas
            </button>
          ) : null}
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        Escolha onde a leitura vale e o sentido da portaria. O balcão continua funcionando com a internet
        instável: as leituras ficam guardadas no aparelho e são enviadas quando a conexão volta.
      </p>
      {lastSyncResult ? <p className="text-xs text-muted-foreground italic">{lastSyncResult}</p> : null}
    </header>
  );
}
