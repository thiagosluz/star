'use client';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  UI — Verso Personalizado do Crachá Virtual (FASE 163 · ADR-573)
 *
 *  Renderizador único compartilhado entre o crachá do participante (`/meu-cracha`)
 *  e a prévia ao vivo do organizador (`/administracao/eventos/[id]/dados#cracha-verso`).
 *  Usa apenas tokens semânticos do design system + `<MediaImage />` e `<CopyButton />`.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { Info, RotateCcw, Sparkles, Wifi } from 'lucide-react';

import type { BadgeBackConfig } from '@/domain/events/badge-back-rules';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { CopyButton } from '@/components/ui/copy-button';
import { MediaImage } from '@/components/ui/media-image';
import { cn } from '@/lib/utils/cn';

export function BadgeBackFace({
  config,
  eventTitle,
  tenantName,
  categoryLabel,
  categoryTone,
  code,
  onFlipToFront,
  preview = false,
}: {
  config: BadgeBackConfig;
  eventTitle: string;
  tenantName: string;
  categoryLabel: string;
  categoryTone: BadgeTone;
  code: string;
  onFlipToFront?: () => void;
  preview?: boolean;
}) {
  const isCustomArt = config.style === 'CUSTOM_ART' && Boolean(config.backgroundImageUrl);
  const isMinimal = config.style === 'MINIMAL';
  const isDarkSurface = !isMinimal;

  return (
    <div
      data-testid={preview ? 'badge-back-preview' : 'own-badge-back'}
      data-style={config.style}
      data-foil={config.foilEffect ? 'true' : 'false'}
      className={cn(
        'relative flex h-full min-h-[420px] flex-col justify-between overflow-hidden rounded-xl border border-border p-5 text-left',
        isMinimal
          ? 'bg-card text-foreground'
          : 'bg-inverse-surface text-inverse-foreground',
      )}
    >
      {/* Fundo: arte personalizada (igual às cartas) ou gradiente do evento */}
      {isCustomArt ? (
        <>
          <MediaImage
            src={config.backgroundImageUrl}
            alt=""
            className="pointer-events-none absolute inset-0 size-full object-cover"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-inverse-surface/70"
          />
        </>
      ) : !isMinimal ? (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-gradient-to-br from-primary/90 via-inverse-surface to-inverse-surface opacity-95"
        />
      ) : null}

      {/* Acabamento foil opcional */}
      {config.foilEffect ? (
        <div
          aria-hidden
          className="badge-foil-sheen pointer-events-none absolute inset-0"
        />
      ) : null}

      {/* Topo do verso */}
      <div className="relative z-10 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge tone={categoryTone} withDot>
            {categoryLabel}
          </Badge>
          {config.foilEffect ? (
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium',
                isDarkSurface
                  ? 'bg-primary-foreground/15 text-primary-foreground'
                  : 'bg-primary-soft text-brand',
              )}
            >
              <Sparkles className="size-3" aria-hidden />
              Edição especial
            </span>
          ) : null}
        </div>

        <div className="space-y-1">
          <p
            className={cn(
              'text-xs font-medium uppercase tracking-wide',
              isDarkSurface ? 'text-primary-foreground/80' : 'text-muted-foreground',
            )}
          >
            {eventTitle}
          </p>
          {config.headline ? (
            <p className="font-display text-title leading-snug">{config.headline}</p>
          ) : (
            <p className="font-display text-title leading-snug">{tenantName}</p>
          )}
        </div>
      </div>

      {/* Miolo útil: Wi-Fi + informações rápidas */}
      <div className="relative z-10 my-4 space-y-3">
        {config.wifiNetwork ? (
          <div
            data-testid={preview ? 'badge-back-preview-wifi' : 'own-badge-back-wifi'}
            className={cn(
              'rounded-lg border p-3.5 text-xs',
              isDarkSurface
                ? 'border-primary-foreground/20 bg-inverse-surface/65 text-primary-foreground backdrop-blur-xs'
                : 'border-border bg-surface-low text-foreground',
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-wide">
                <Wifi className="size-3.5" aria-hidden />
                Wi-Fi do evento
              </span>
              {config.wifiPassword ? (
                <CopyButton
                  value={config.wifiPassword}
                  label="Copiar senha"
                  copiedLabel="Copiada"
                  toastMessage="Senha do Wi-Fi copiada."
                  variant="outline"
                  size="sm"
                  data-testid="own-badge-copy-wifi"
                />
              ) : null}
            </div>
            <p className="mt-2">
              Rede: <strong className="code-data">{config.wifiNetwork}</strong>
            </p>
            {config.wifiPassword ? (
              <p className="mt-0.5">
                Senha: <strong className="code-data">{config.wifiPassword}</strong>
              </p>
            ) : null}
          </div>
        ) : null}

        {config.infoNote ? (
          <div
            className={cn(
              'flex items-start gap-2 rounded-lg border p-3 text-xs leading-relaxed',
              isDarkSurface
                ? 'border-primary-foreground/20 bg-inverse-surface/55 text-primary-foreground/90'
                : 'border-border bg-surface-low text-muted-foreground',
            )}
          >
            <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <p className="whitespace-pre-line">{config.infoNote}</p>
          </div>
        ) : null}
      </div>

      {/* Rodapé: patrocinador + código + botão voltar ao QR */}
      <div className="relative z-10 space-y-3 border-t border-border/30 pt-3">
        {config.sponsorLabel || config.sponsorLogoUrl ? (
          <div className="flex items-center justify-between gap-3">
            {config.sponsorLabel ? (
              <span
                className={cn(
                  'text-xs font-medium',
                  isDarkSurface ? 'text-primary-foreground/85' : 'text-muted-foreground',
                )}
              >
                {config.sponsorLabel}
              </span>
            ) : null}
            {config.sponsorLogoUrl ? (
              <MediaImage
                src={config.sponsorLogoUrl}
                alt={config.sponsorLabel ?? 'Patrocinador'}
                width={96}
                height={32}
                className="h-8 w-auto max-w-[110px] rounded bg-card/90 object-contain px-2 py-1"
              />
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className={cn(
              'code-data text-xs',
              isDarkSurface ? 'text-primary-foreground/75' : 'text-muted-foreground',
            )}
          >
            {code} · {tenantName}
          </span>

          {onFlipToFront ? (
            <button
              type="button"
              onClick={onFlipToFront}
              data-testid="own-badge-flip-to-front"
              className={cn(
                'inline-flex min-h-9 items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition',
                isDarkSurface
                  ? 'border-primary-foreground/30 bg-inverse-surface/70 text-primary-foreground hover:bg-inverse-surface'
                  : 'border-border bg-background text-foreground hover:bg-muted',
              )}
            >
              <RotateCcw className="size-3.5" aria-hidden />
              Voltar para o QR
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
