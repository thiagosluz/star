'use client';

import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { Award, Bell, Gavel, Gift, Mail, MessagesSquare, Sparkles, Ticket, type LucideIcon } from 'lucide-react';

import { BrowserAlertPrompt } from '@/components/notifications/browser-alerts';
import { AppLink } from '@/components/ui/app-link';
import {
  NOTIFICATION_POLL_MS,
  getNotificationBellServerSnapshot,
  getNotificationBellSnapshot,
  markTenantNotificationsSeen,
  subscribeNotificationBell,
} from '@/components/shell/notification-bell-store';
import {
  NOTIFICATION_KIND_LABELS,
  notificationBadgeLabel,
  notificationBellLabel,
  relativeTimeLabel,
  type NotificationKind,
} from '@/domain/communication/notification-bell-rules';
import { tenantPath } from '@/domain/tenancy/resolution';
import { syncBrowserAlerts } from '@/components/notifications/browser-alerts-client';
import { cn } from '@/lib/utils/cn';

export { NOTIFICATION_POLL_MS };

const KIND_ICONS: Readonly<Record<NotificationKind, LucideIcon>> = {
  MESSAGE: Mail,
  REPLY: MessagesSquare,
  WAITLIST: Ticket,
  DECISION: Gavel,
  CARD: Sparkles,
  CERTIFICATE: Award,
  MISSION: Gift,
};

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  O SINO DE NOTIFICAÇÕES (FASE 176 · FASE 190)
 *
 *  Consome `notification-bell-store` via `useSyncExternalStore`: mesmo com duas
 *  instâncias montadas no `AppShell` (`sidebar` e `mobile`), existe no máximo UM
 *  `GET /api/t/<slug>/notificacoes` em voo, um timer de polling e um listener de
 *  foco. Abrir uma zera o selo nas duas sincronizadamente via Server Action.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export function NotificationBell({
  tenantSlug,
  placement,
}: {
  tenantSlug: string;
  /** Barra lateral (desktop) ou topo (mobile): ids distintos, porque os dois estão no DOM. */
  placement: 'sidebar' | 'mobile';
}) {
  const subscribe = useCallback(
    (onStoreChange: () => void) => subscribeNotificationBell(tenantSlug, onStoreChange),
    [tenantSlug],
  );
  const getSnapshot = useCallback(() => getNotificationBellSnapshot(tenantSlug), [tenantSlug]);

  const { feed, failed, nowMs } = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getNotificationBellServerSnapshot,
  );

  const [open, setOpen] = useState(false);
  const [pulse, setPulse] = useState(false);
  const lastCount = useRef(0);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const panelId = useId();

  useEffect(() => {
    const currentCount = feed?.newCount ?? 0;
    if (currentCount > lastCount.current) {
      const start = window.setTimeout(() => setPulse(true), 0);
      lastCount.current = currentCount;
      return () => window.clearTimeout(start);
    }
    lastCount.current = currentCount;
    return undefined;
  }, [feed?.newCount]);

  useEffect(() => {
    if (!pulse) return;
    const timer = window.setTimeout(() => setPulse(false), 4_000);
    return () => window.clearTimeout(timer);
  }, [pulse]);

  /** A sessão nova religa os avisos de quem já os tinha ligado neste navegador. */
  useEffect(() => syncBrowserAlerts(), []);

  /** Esc fecha e devolve o foco ao botão; clique fora fecha. */
  useEffect(() => {
    if (!open) return;

    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
      setOpen(false);
    };

    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  async function toggle() {
    const abrindo = !open;
    setOpen(abrindo);
    if (!abrindo || !feed || feed.newCount === 0) return;

    lastCount.current = 0;
    await markTenantNotificationsSeen(tenantSlug);
  }

  const count = feed?.newCount ?? 0;
  const badge = notificationBadgeLabel(count);
  const testId = `notification-bell-${placement}`;
  const now = new Date(nowMs || 0);

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => void toggle()}
        aria-label={notificationBellLabel(count)}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        title="Notificações"
        data-testid={testId}
        className="relative inline-flex size-9 shrink-0 items-center justify-center rounded-md border border-border bg-surface-low text-muted-foreground transition-colors hover:bg-surface-high hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <Bell className="size-4" aria-hidden />
        {badge ? (
          <span
            className="absolute -right-2 -top-2 inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1 py-0.5 text-xs font-semibold leading-none text-primary-foreground"
            data-testid={`${testId}-badge`}
            aria-hidden
          >
            {pulse ? (
              <span className="absolute inset-0 rounded-full bg-primary opacity-60 motion-safe:animate-ping" />
            ) : null}
            <span className="relative">{badge}</span>
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          ref={panelRef}
          id={panelId}
          role="region"
          aria-label="Notificações"
          data-testid={`${testId}-panel`}
          className={cn(
            'absolute z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-lg border border-border bg-popover shadow-lg',
            placement === 'sidebar' ? 'left-0' : 'right-0',
          )}
        >
          <div className="border-b border-border px-4 py-2.5">
            <p className="text-sm font-semibold text-foreground">Notificações</p>
          </div>

          {failed && !feed ? (
            <p className="px-4 py-6 text-sm text-muted-foreground" role="alert">
              Não foi possível carregar as notificações.
            </p>
          ) : !feed ? (
            <p className="px-4 py-6 text-sm text-muted-foreground">Carregando…</p>
          ) : feed.items.length === 0 ? (
            <p className="px-4 py-6 text-sm text-muted-foreground" data-testid={`${testId}-empty`}>
              Nada de novo por aqui. Cartas, certificados, decisões e recados aparecem neste sino.
            </p>
          ) : (
            <ul className="max-h-96 divide-y divide-border/60 overflow-y-auto" data-testid={`${testId}-list`}>
              {feed.items.map((item) => {
                const Icon = KIND_ICONS[item.kind];
                return (
                  <li key={item.id}>
                    <AppLink
                      href={item.href}
                      onClick={() => setOpen(false)}
                      className={cn(
                        'flex gap-3 px-4 py-3 text-left hover:bg-surface-high',
                        item.isNew && 'bg-primary-soft/30',
                      )}
                      data-testid={`notification-item-${item.kind.toLowerCase()}`}
                      data-new={item.isNew ? 'true' : undefined}
                    >
                      <Icon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                      <span className="min-w-0 flex-1 space-y-0.5">
                        {/**
                          * Os `{' '}` entre as partes são o nome acessível do link: sem eles, o
                          * leitor de tela ouve "Carta:Você ganhou…Pioneiraagora" — as linhas
                          * são blocos na tela, mas o nome é texto corrido (o teste prende).
                          */}
                        <span className="sr-only">{`${NOTIFICATION_KIND_LABELS[item.kind]}:`}</span>{' '}
                        <span className="block text-sm font-medium text-foreground">{item.title}</span>{' '}
                        {item.detail ? (
                          <>
                            <span className="block truncate text-xs text-muted-foreground">{item.detail}</span>{' '}
                          </>
                        ) : null}
                        <span className="block text-xs text-muted-foreground">
                          {relativeTimeLabel(new Date(item.at), now)}
                          {item.isNew ? (
                            <>
                              {' '}
                              <span className="font-medium text-primary">· nova</span>
                            </>
                          ) : null}
                        </span>
                      </span>
                    </AppLink>
                  </li>
                );
              })}
            </ul>
          )}

          <BrowserAlertPrompt />

          <div className="border-t border-border px-4 py-2.5">
            <AppLink
              href={tenantPath(tenantSlug, '/minhas-mensagens')}
              onClick={() => setOpen(false)}
              className="text-xs font-medium text-primary hover:underline"
            >
              Ver todas as mensagens
            </AppLink>
          </div>
        </div>
      ) : null}
    </div>
  );
}
