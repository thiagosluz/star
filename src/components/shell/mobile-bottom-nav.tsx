'use client';

import { usePathname } from 'next/navigation';
import {
  BadgeCheck,
  BookOpenCheck,
  CalendarCheck,
  CalendarCog,
  ClipboardCheck,
  Contact,
  Gauge,
  IdCard,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';

import { AppLink } from '@/components/ui/app-link';
import {
  isMobileBottomNavItemActive,
  type MobileBottomNavIconKey,
  type MobileBottomNavItem,
} from '@/domain/navigation/mobile-bottom-nav-rules';
import { resolveNavView, type NavViewSpec } from '@/domain/navigation/nav-view-rules';
import { cn } from '@/lib/utils/cn';

/**
 * Os mesmos ícones do menu e do cabeçalho (FASE 203). A lista de telas não é importada aqui
 * para não ir inteira ao navegador; o teste da F203 reprova se os dois se separarem.
 */
export const MOBILE_NAV_ICONS: Record<MobileBottomNavIconKey, LucideIcon> = {
  home: Gauge,
  calendar: CalendarCog,
  agenda: CalendarCheck,
  badge: IdCard,
  ticket: ClipboardCheck,
  scan: BadgeCheck,
  trophy: Sparkles,
  committee: BookOpenCheck,
  people: Contact,
};

/**
 * Barra inferior fixa exclusiva para mobile/tablet (`lg:hidden`) no shell da
 * instituição (FASE 146 · ADR-545).
 *
 * Sai da frente enquanto a pessoa edita (FASE 201 · ADR-725): a regra é CSS, em
 * `globals.css`, e vale para todo formulário sem que ele precise saber que a barra existe.
 *
 * Mantém alvos de toque confortáveis (56 px de altura) e respeita `safe-area-inset-bottom`.
 */
export function MobileBottomNav({
  items: participantItems,
  organizerItems = [],
  spec,
}: {
  items: readonly MobileBottomNavItem[];
  /** Os atalhos do modo organizador (F172); vazio para quem só participa. */
  organizerItems?: readonly MobileBottomNavItem[];
  spec?: NavViewSpec;
}) {
  const pathname = usePathname() ?? '';
  const items =
    spec?.switchable && organizerItems.length > 0 && resolveNavView(pathname, spec) === 'organizador'
      ? organizerItems
      : participantItems;

  if (items.length === 0) return null;

  return (
    <nav
      aria-label="Navegação rápida"
      data-testid="mobile-bottom-nav"
      data-mobile-bottom-nav
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <ul className="mx-auto grid max-w-lg auto-cols-fr grid-flow-col">
        {items.map((item) => {
          const Icon = MOBILE_NAV_ICONS[item.icon];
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
