'use client';

import { usePathname } from 'next/navigation';
import { CalendarDays, Home, IdCard, ScanLine, Ticket, Trophy } from 'lucide-react';

import { AppLink } from '@/components/ui/app-link';
import {
  isMobileBottomNavItemActive,
  type MobileBottomNavIconKey,
  type MobileBottomNavItem,
} from '@/domain/navigation/mobile-bottom-nav-rules';
import { cn } from '@/lib/utils/cn';

const ICONS: Record<MobileBottomNavIconKey, typeof Home> = {
  home: Home,
  calendar: CalendarDays,
  badge: IdCard,
  ticket: Ticket,
  scan: ScanLine,
  trophy: Trophy,
};

/**
 * Barra inferior fixa exclusiva para mobile/tablet (`lg:hidden`) no shell da
 * instituição (FASE 146 · ADR-545).
 *
 * Mantém alvos de toque confortáveis (56 px de altura) e respeita `safe-area-inset-bottom`.
 */
export function MobileBottomNav({ items }: { items: readonly MobileBottomNavItem[] }) {
  const pathname = usePathname() ?? '';

  if (items.length === 0) return null;

  return (
    <nav
      aria-label="Navegação rápida"
      data-testid="mobile-bottom-nav"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {items.map((item) => {
          const Icon = ICONS[item.icon];
          const active = isMobileBottomNavItemActive(pathname, item);

          return (
            <li key={item.key}>
              <AppLink
                href={item.href}
                aria-current={active ? 'page' : undefined}
                data-testid={`mobile-nav-${item.key}`}
                className={cn(
                  'relative flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-xs font-medium transition-colors',
                  active
                    ? 'text-primary'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <span className="relative">
                  <Icon className="size-5 shrink-0" aria-hidden />
                  {item.badge ? (
                    <span
                      data-testid={`mobile-nav-badge-${item.key}`}
                      className="absolute -right-2.5 -top-1.5 inline-flex min-w-4 items-center justify-center rounded-full bg-warning-soft px-1 text-xs font-semibold leading-none text-warning-strong ring-1 ring-card"
                    >
                      {item.badge}
                    </span>
                  ) : null}
                </span>
                <span className="max-w-full truncate">{item.label}</span>
              </AppLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
