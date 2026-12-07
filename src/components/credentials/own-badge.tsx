'use client';

import { useActionState, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { Loader2, Printer, RotateCw, TriangleAlert } from 'lucide-react';

import { Badge, type BadgeTone } from '@/components/ui/badge';
import { pluralPt } from '@/domain/shared/text-rules';
import {
  DEFAULT_BADGE_BACK_CONFIG,
  type BadgeBackConfig,
} from '@/domain/events/badge-back-rules';
import type { CredentialActionState } from '@/app/actions/credential-actions';
import { BadgeBackFace } from './badge-back-face';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  O CRACHÁ NA TELA DO PARTICIPANTE (FASE 31 · IDENTIDADE NA FASE 51 · E42)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O QR É DESENHADO AQUI, NO NAVEGADOR, A PARTIR DO CÓDIGO
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O servidor manda o CÓDIGO; o desenho é do cliente. Duas razões:
 *
 *    1. imprimir/tirar print da tela é o uso real, e o QR em `<canvas>` sai nítido em
 *       qualquer zoom — imagem rasterizada ficaria borrada no celular;
 *    2. o mesmo componente serve para a folha impressa (servidor) e para a tela, sem
 *       duas implementações de QR Code.
 *
 *  `qrcode` já é dependência do projeto (certificado e folha de crachás).
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A IDENTIDADE VISUAL É A MESMA DO PAPEL (FASE 51 · E42)
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O crachá da tela usa a cor do TEMA DO EVENTO (o componente recebe o tom pronto
 *  do servidor, porque a página JÁ tem o dado) e a faixa da CATEGORIA — a mesma
 *  régua do domínio que o PDF, as etiquetas e o ZPL usam. Se a tela mostrasse a
 *  cor de marca da plataforma, a pessoa veria um crachá diferente do que a
 *  organização imprimiu para ela.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
function GenerateButton() {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      data-testid="own-badge-generate"
      className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-60 sm:w-auto"
    >
      {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
      {pending ? 'Gerando…' : 'Gerar meu crachá'}
    </button>
  );
}

export function OwnBadge({
  tenantSlug,
  eventId,
  eventTitle,
  tenantName,
  startsAtLabel,
  code,
  qrSvg,
  state,
  registered,
  activities,
  attendedActivities,
  minutesAttended,
  categoryLabel,
  categoryTone,
  eventTone,
  badgeBack = DEFAULT_BADGE_BACK_CONFIG,
  generateAction,
}: {
  tenantSlug: string;
  eventId: string;
  eventTitle: string;
  /** A INSTITUIÇÃO dona do crachá (E42) — o papel já a imprime; a tela também. */
  tenantName: string;
  eventSlug: string;
  startsAtLabel: string;
  code: string;
  /** SVG do QR Code, gerado no SERVIDOR a partir do código do crachá. */
  qrSvg: string;
  state: 'ACTIVE' | 'REVOKED';
  registered: boolean;
  activities: readonly string[];
  attendedActivities: number;
  minutesAttended: number;
  /** Rótulo da categoria, já em português, vindo do catálogo do domínio. */
  categoryLabel: string;
  /** Tom do primitivo `Badge` da categoria (E42) — o componente não escolhe cor. */
  categoryTone: BadgeTone;
  /** Tom da cor do EVENTO, ou `null` quando o evento não escolheu tema (E42). */
  eventTone: BadgeTone | null;
  /** Verso personalizável do crachá virtual (FASE 163 · ADR-572). */
  badgeBack?: BadgeBackConfig;
  generateAction: (prev: CredentialActionState | null, formData: FormData) => Promise<CredentialActionState>;
}) {
  const [state_, formAction] = useActionState<CredentialActionState | null, FormData>(generateAction, null);
  const [flipped, setFlipped] = useState(false);
  const hasFlipBack = badgeBack.enabled;

  const frontFace = (
    <div className="flex h-full flex-col justify-between overflow-hidden rounded-xl border border-border bg-card p-0 text-center">
      <div>
        <div
          aria-hidden
          data-testid="own-badge-event-bar"
          className={`h-2 w-full ${eventTone === 'event' ? 'bg-theme-primary' : 'bg-primary'}`}
        />

        <div className="space-y-3 p-5">
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Badge tone={categoryTone} withDot data-testid="own-badge-category">
              {categoryLabel}
            </Badge>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">{eventTitle}</p>
          </div>

          <div
            className="mx-auto w-fit max-w-full relative overflow-x-auto rounded-lg bg-white p-3"
            data-testid="own-badge-qr"
            dangerouslySetInnerHTML={{ __html: qrSvg }}
          />

          <p className="code-data text-lg font-semibold" data-testid="own-badge-code">
            {code}
          </p>

          <p className="text-xs text-muted-foreground">
            {state === 'ACTIVE'
              ? 'Crachá válido — mostre esta tela no balcão.'
              : 'Este crachá foi revogado: fale com a organização.'}
          </p>

          <p className="text-xs text-muted-foreground">{startsAtLabel}</p>
          <p className="text-xs text-muted-foreground" data-testid="own-badge-tenant">
            {tenantName}
          </p>
        </div>
      </div>

      {hasFlipBack ? (
        <div className="border-t border-border/60 bg-surface-low/60 px-5 py-3">
          <button
            type="button"
            onClick={() => setFlipped(true)}
            data-testid="own-badge-flip-to-back"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3.5 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted"
          >
            <RotateCw className="size-3.5 text-primary" aria-hidden />
            Ver verso do crachá
          </button>
        </div>
      ) : null}
    </div>
  );

  return (
    <section className="space-y-4" data-testid="own-badge" data-credential-state={state}>
      {hasFlipBack ? (
        <div className="badge-flip-scene">
          <div
            className="badge-flip-card"
            data-flipped={flipped ? 'true' : 'false'}
            data-testid="own-badge-flip-card"
          >
            <div className="badge-flip-face badge-flip-front" aria-hidden={flipped}>
              {frontFace}
            </div>
            <div className="badge-flip-face badge-flip-back" aria-hidden={!flipped}>
              <BadgeBackFace
                config={badgeBack}
                eventTitle={eventTitle}
                tenantName={tenantName}
                categoryLabel={categoryLabel}
                categoryTone={categoryTone}
                code={code}
                onFlipToFront={() => setFlipped(false)}
              />
            </div>
          </div>
        </div>
      ) : (
        frontFace
      )}

      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        <div className="rounded-lg border border-border bg-surface-low p-3">
          <dt className="text-xs text-muted-foreground">Inscrições neste evento</dt>
          <dd className="font-medium">{activities.length > 0 ? activities.join(' · ') : '—'}</dd>
        </div>
        <div className="rounded-lg border border-border bg-surface-low p-3">
          <dt className="text-xs text-muted-foreground">Presença registrada</dt>
          <dd className="font-medium">
            {pluralPt(attendedActivities, 'atividade', 'atividades')} · {minutesAttended} min
          </dd>
        </div>
      </dl>

      {!registered ? (
        <p className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning-soft p-3 text-xs text-warning-strong">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          Você ainda não tem inscrição confirmada neste evento. O crachá existe, mas o balcão pode
          precisar conferir a sua inscrição na organização.
        </p>
      ) : null}

      <form action={formAction} className="flex flex-wrap items-center gap-3">
        <input type="hidden" name="tenantSlug" value={tenantSlug} />
        <input type="hidden" name="eventId" value={eventId} />
        <GenerateButton />
        <span className="text-xs text-muted-foreground">
          O código é sempre o mesmo — gerar de novo não invalida o que você já mostrou.
        </span>
      </form>

      {state_ ? (
        <p
          role={state_.ok ? 'status' : 'alert'}
          className={`text-xs ${state_.ok ? 'text-success-strong' : 'text-destructive'}`}
        >
          {state_.message}
        </p>
      ) : null}

      {/**
       * O botão é sempre renderizado (e não atrás de um `typeof window`): o componente
       * também é renderizado no servidor, e condicionar o HTML ao ambiente produziria
       * divergência de hidratação.
       */}
      <button
        type="button"
        onClick={() => window.print()}
        data-testid="own-badge-print"
        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md border border-border bg-card px-4 py-2 text-sm font-medium transition hover:bg-muted sm:w-auto"
      >
        <Printer className="size-4" aria-hidden />
        Imprimir esta tela
      </button>
    </section>
  );
}
