'use client';

import { ArrowLeftRight } from 'lucide-react';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import { setNavViewAction } from '@/app/actions/nav-actions';
import { FormStatusButton } from '@/components/ui/form-status-button';
import { resolveNavView, type NavView, type NavViewSpec } from '@/domain/navigation/nav-view-rules';
import { cn } from '@/lib/utils/cn';

/**
 * Escolhe qual menu desenhar (FASE 172). É do cliente porque o layout não é refeito ao navegar, e
 * a tela aberta muda; `usePathname` também vale no servidor, então o HTML já sai certo.
 */
export function NavViewPick({
  spec,
  organizer,
  participant,
}: {
  spec: NavViewSpec;
  organizer: ReactNode;
  participant: ReactNode;
}) {
  const view = resolveNavView(usePathname() ?? '', spec);
  return view === 'organizador' ? organizer : participant;
}

const LABEL: Record<NavView, string> = { organizador: 'Organizador', participante: 'Participante' };

/** O alternador: um `<form>` por modo, para funcionar antes do JavaScript. */
export function NavViewSwitch({
  tenantSlug,
  spec,
  collapsed = false,
}: {
  tenantSlug: string;
  spec: NavViewSpec;
  collapsed?: boolean;
}) {
  const current = resolveNavView(usePathname() ?? '', spec);
  if (!spec.switchable) return null;

  const form = (view: NavView, className: string, children: ReactNode, title?: string) => (
    <form action={setNavViewAction} key={view} className={collapsed ? undefined : 'flex-1'}>
      <input type="hidden" name="tenantSlug" value={tenantSlug} />
      <input type="hidden" name="view" value={view} />
      <input type="hidden" name="target" value={spec.targets[view]} />
      <FormStatusButton
        title={title}
        aria-pressed={collapsed ? undefined : view === current}
        data-testid={`nav-view-${view}`}
        className={className}
      >
        {children}
      </FormStatusButton>
    </form>
  );

  if (collapsed) {
    const other: NavView = current === 'organizador' ? 'participante' : 'organizador';
    const label = `Mudar para o modo ${LABEL[other].toLowerCase()}`;
    return form(
      other,
      'mx-auto flex size-9 items-center justify-center rounded-sm border border-border text-muted-foreground hover:bg-surface-low hover:text-foreground',
      <>
        <ArrowLeftRight className="size-4" aria-hidden />
        <span className="sr-only">{label}</span>
      </>,
      label,
    );
  }

  return (
    <div
      role="group"
      aria-label="Modo do menu"
      data-testid="nav-view-switch"
      className="flex gap-1 rounded-md border border-border bg-surface-low p-1"
    >
      {(['organizador', 'participante'] as const).map((view) =>
        form(
          view,
          cn(
            'w-full rounded-sm px-2 py-1.5 text-xs font-medium transition-colors',
            view === current
              ? 'bg-primary-soft text-brand'
              : 'text-muted-foreground hover:text-foreground',
          ),
          LABEL[view],
        ),
      )}
    </div>
  );
}
