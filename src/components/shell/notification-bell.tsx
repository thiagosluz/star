'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Award, Bell, Gavel, Gift, Mail, MessagesSquare, Sparkles, Ticket, type LucideIcon } from 'lucide-react';

import { loadNotificationFeedAction, markNotificationsSeenAction } from '@/app/actions/notification-actions';
import { AppLink } from '@/components/ui/app-link';
import {
  NOTIFICATION_KIND_LABELS,
  notificationBadgeLabel,
  notificationBellLabel,
  relativeTimeLabel,
  type NotificationFeedPayload,
  type NotificationKind,
} from '@/domain/communication/notification-bell-rules';
import { tenantPath } from '@/domain/tenancy/resolution';
import { cn } from '@/lib/utils/cn';

/** De quanto em quanto tempo o sino confere se há novidade (com a aba visível). */
export const NOTIFICATION_POLL_MS = 60_000;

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
 *  O SINO DE NOTIFICAÇÕES (FASE 176)
 *
 *  Lê os fatos pela action (posse da sessão) ao montar, quando a janela volta ao
 *  foco e a cada minuto com a aba visível — sem custo no layout, que continua sem
 *  consulta nova por navegação. Quando a contagem SOBE, o selo pulsa por alguns
 *  segundos (só com movimento permitido): é o "pulso" que diz que algo chegou
 *  enquanto a pessoa estava na tela.
 *
 *  Abrir o painel zera o selo NA HORA e avisa o servidor; se o servidor recusar, o
 *  selo volta ao número que tinha. Os itens novos continuam destacados enquanto o
 *  painel estiver aberto: zerar o selo não apaga o que a pessoa veio ver.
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
  const [feed, setFeed] = useState<NotificationFeedPayload | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [pulse, setPulse] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const lastCount = useRef(0);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const panelId = useId();

  const load = useCallback(async () => {
    const result = await loadNotificationFeedAction(tenantSlug);
    setNow(new Date());

    if (!result.ok) {
      setFailed(true);
      return;
    }

    setFailed(false);
    if (result.newCount > lastCount.current) setPulse(true);
    lastCount.current = result.newCount;
    setFeed({ newCount: result.newCount, items: result.items });
  }, [tenantSlug]);

  useEffect(() => {
    /**
     * A primeira leitura sai num `setTimeout(0)`: o efeito só AGENDA, e a pintura
     * da casca não espera a action. É a mesma via do intervalo, não um caminho a mais.
     */
    const first = window.setTimeout(() => void load(), 0);

    const onFocus = () => void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, NOTIFICATION_POLL_MS);

    window.addEventListener('focus', onFocus);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [load]);

  useEffect(() => {
    if (!pulse) return;
    const timer = window.setTimeout(() => setPulse(false), 4_000);
    return () => window.clearTimeout(timer);
  }, [pulse]);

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

    const anterior = feed.newCount;
    setFeed({ ...feed, newCount: 0 });
    lastCount.current = 0;

    const marked = await markNotificationsSeenAction(tenantSlug);
    if (!marked.ok) {
      lastCount.current = anterior;
      setFeed((current) => (current ? { ...current, newCount: anterior } : current));
    }
  }

  const count = feed?.newCount ?? 0;
  const badge = notificationBadgeLabel(count);
  const testId = `notification-bell-${placement}`;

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
