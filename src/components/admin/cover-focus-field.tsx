'use client';

import { useState } from 'react';

import type { LandingActionState } from '@/app/actions/landing-actions';
import { AdminForm } from '@/components/admin/admin-form';
import { coverObjectPosition, focusFromPoint } from '@/domain/media/cover-focus-rules';

/**
 * Onde está o que não pode ser cortado na capa (FASE 201 · ADR-726).
 *
 * Clicar na imagem é o caminho rápido; as duas réguas são os controles de verdade: valem
 * pelo teclado, pelo leitor de tela e sem JavaScript. As amostras usam a MESMA conta da
 * página pública, então o que se vê aqui é o corte que sai lá.
 */
export function CoverFocusField({
  tenantSlug,
  eventId,
  coverUrl,
  initialX,
  initialY,
  action,
}: {
  tenantSlug: string;
  eventId: string;
  coverUrl: string;
  initialX: number;
  initialY: number;
  action: (prev: LandingActionState | null, formData: FormData) => Promise<LandingActionState>;
}) {
  const [focus, setFocus] = useState({ x: initialX, y: initialY });
  const [touched, setTouched] = useState(false);
  const objectPosition = coverObjectPosition(focus.x, focus.y);

  function change(next: { x: number; y: number }) {
    setFocus(next);
    setTouched(true);
  }

  return (
    <section className="space-y-3 rounded-lg border border-border bg-surface-low/40 p-4" data-testid="cover-focus">
      <div>
        <h3 className="text-sm font-medium">Ponto de foco da capa</h3>
        <p className="text-xs text-muted-foreground">
          Clique na parte da imagem que não pode ser cortada. Os cartões e o topo da página
          ajustam o corte em volta dela.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          onClick={(event) =>
            change(
              focusFromPoint(
                { x: event.clientX, y: event.clientY },
                event.currentTarget.getBoundingClientRect(),
              ),
            )
          }
          className="relative block w-full cursor-crosshair self-start overflow-hidden rounded-md border border-border"
          data-testid="cover-focus-picker"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={coverUrl} alt="" className="block h-auto w-full" />
          <span
            className="pointer-events-none absolute size-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-primary/60 shadow-md ring-1 ring-foreground"
            style={{ left: `${focus.x}%`, top: `${focus.y}%` }}
            data-testid="cover-focus-marker"
          />
        </button>

        <div className="space-y-1.5">
          <p className="text-xs font-medium">Como fica no cartão</p>
          <div className="aspect-video overflow-hidden rounded-md border border-border">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={coverUrl}
              alt=""
              className="size-full object-cover"
              style={{ objectPosition }}
              data-testid="cover-focus-preview"
            />
          </div>
        </div>
      </div>

      <AdminForm
        action={action}
        submitLabel="Salvar ponto de foco"
        submitVariant={touched ? 'primary' : 'outline'}
        testId="save-cover-focus"
        resetOnSuccess={false}
        compact
      >
        <input type="hidden" name="tenantSlug" value={tenantSlug} />
        <input type="hidden" name="eventId" value={eventId} />
        <div className="grid gap-3 sm:grid-cols-2">
          {(
            [
              ['focalX', 'Da esquerda para a direita', 'x'],
              ['focalY', 'De cima para baixo', 'y'],
            ] as const
          ).map(([name, label, axis]) => (
            <label key={name} className="space-y-1 text-xs">
              <span className="flex justify-between gap-2">
                {label}
                <span className="tabular-nums text-muted-foreground">{focus[axis]}%</span>
              </span>
              <input
                type="range"
                name={name}
                min={0}
                max={100}
                value={focus[axis]}
                onChange={(event) => change({ ...focus, [axis]: Number(event.target.value) })}
                className="h-6 w-full accent-primary"
                data-testid={`cover-focus-${axis}`}
              />
            </label>
          ))}
        </div>
      </AdminForm>
    </section>
  );
}
