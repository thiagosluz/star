import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import { Badge, Card } from '@/components/ui';
import { OpenRegistrationButton } from '@/components/admin/open-registration-button';
import {
  EVENT_LAUNCH_NOTE,
  EVENT_LAUNCH_STATE_LABEL,
  EVENT_LAUNCH_TITLE,
  type EventLaunchPath,
  type EventLaunchStepId,
} from '@/domain/events/event-launch-path';
import { cn } from '@/lib/utils/cn';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  O GUIA DE PARTIDA — "Coloque seu evento no ar em 4 passos" (F77 → F176)
 *
 *  Componente de SERVIDOR: a lista são links e a barra é HTML puro, então o guia
 *  funciona sem JavaScript. O único pedaço cliente é o botão do último passo.
 *
 *  A barra é ACIONÁVEL de dois jeitos: cada passo leva à tela que o resolve, e o
 *  próximo passo por dar ganha destaque e um "Continuar" — a pessoa não precisa
 *  ler os quatro para saber qual é o seu. O último passo vira botão quando os três
 *  anteriores estão dados (o servidor decide; a action confere de novo).
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export function EventLaunchGuide({
  path,
  hrefs,
  quickOpen,
}: {
  path: EventLaunchPath;
  /** O destino de cada passo (o cartão da área); `null` não vira link. */
  hrefs: Readonly<Record<EventLaunchStepId, string | null>>;
  /** Mostrar o botão "Abrir inscrições agora" — com o evento a abrir. */
  quickOpen: { tenantSlug: string; eventId: string } | null;
}) {
  return (
    <Card elevated={false} className="space-y-3 px-4 py-3" data-testid="event-launch-path">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="text-sm font-medium text-foreground">{EVENT_LAUNCH_TITLE}</h3>
        <p className="text-xs text-muted-foreground" data-testid="event-launch-path-summary">
          {path.summary}
        </p>
      </div>

      {/**
        * A barra é `role="progressbar"` com o valor por extenso: o leitor de tela
        * ouve "2 de 4 passos", não "50 por cento" — é o que a frase ao lado diz.
        */}
      <div
        role="progressbar"
        aria-label="Passos de partida"
        aria-valuemin={0}
        aria-valuemax={path.total}
        aria-valuenow={path.completed}
        aria-valuetext={`${path.completed} de ${path.total} passos`}
        className="h-2 overflow-hidden rounded-full bg-surface-high"
        data-testid="event-launch-path-progress"
      >
        <div
          className="h-full rounded-full bg-primary motion-safe:transition-[width] motion-safe:duration-500"
          style={{ width: `${path.percent}%` }}
        />
      </div>

      <p className="text-xs text-muted-foreground">{EVENT_LAUNCH_NOTE}</p>

      <ol className="divide-y divide-border/60">
        {path.steps.map((step, indice) => {
          const href = hrefs[step.id];
          const proximo = path.next?.id === step.id;

          const conteudo = (
            <>
              <span className="font-medium text-foreground">
                {indice + 1}. {step.label}
              </span>
              <span className="text-xs text-muted-foreground">{step.hint}</span>
              <span className="ml-auto inline-flex items-center gap-2">
                {proximo ? (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-primary">
                    Continuar <ArrowRight className="size-3.5" aria-hidden />
                  </span>
                ) : null}
                <Badge tone={step.state === 'DONE' ? 'success' : 'neutral'} size="sm" withDot>
                  {EVENT_LAUNCH_STATE_LABEL[step.state]}
                </Badge>
              </span>
            </>
          );

          const classeLinha = cn(
            'flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md px-1 py-1.5 text-sm',
            proximo && 'bg-primary-soft/40 ring-1 ring-primary/30',
          );

          return (
            <li key={step.id} data-next={proximo ? 'true' : undefined}>
              {href ? (
                <Link
                  href={href}
                  className={cn(classeLinha, 'hover:bg-surface-high')}
                  data-testid={`event-launch-path-step-${step.id}`}
                  aria-current={proximo ? 'step' : undefined}
                >
                  {conteudo}
                </Link>
              ) : (
                /** Sem destino não se inventa link: melhor linha sem alvo que href morto. */
                <span className={classeLinha}>{conteudo}</span>
              )}
            </li>
          );
        })}
      </ol>

      {quickOpen ? (
        <div className="border-t border-border/60 pt-3" data-testid="event-launch-quick-open">
          <p className="mb-2 text-xs text-muted-foreground">
            Prazo, programação e página estão feitos. Falta abrir as inscrições — o evento passa a
            aparecer para o público.
          </p>
          <OpenRegistrationButton tenantSlug={quickOpen.tenantSlug} eventId={quickOpen.eventId} />
        </div>
      ) : null}
    </Card>
  );
}
