import type { CardPalette } from '@/domain/gamification/card-rules';
import { RARITY_LABELS } from '@/domain/gamification/card-rules';
import { cardGems, cardLevelPips, collectorNumberLabel } from '@/domain/gamification/card-anatomy';
import type { CardRarity } from '@/domain/gamification/types';
import { Lock, Sparkles } from 'lucide-react';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  Carta colecionável — renderização
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A ARTE É DADO, NUNCA CÓDIGO
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A paleta chega validada por allowlist (`resolvePalette`) e é aplicada como
 *  VARIÁVEIS CSS — nunca como string de estilo. Um valor malicioso não tem por
 *  onde escapar para o CSS: só existem quatro custom properties, e cada uma já
 *  passou por validação de formato.
 *
 *  A imagem é uma URL http(s) validada; quando ausente, a janela da arte é o
 *  gradiente da própria paleta. Assim uma carta sem arte ainda parece uma carta.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  ANATOMIA (Cartas · Fase 1)
 *  ─────────────────────────────────────────────────────────────────────────────
 *  moldura (material da raridade) › janela da arte (descoberta, sem véu de cor)
 *  › rodapé (nome, gemas, nível, número na coleção). O holográfico é uma camada
 *  sobre a arte; a moldura continua dizendo a raridade. Sobre a arte também vai o
 *  BRILHO da raridade (Fase 2), que segue a posição da luz do palco 3D. As classes `koveno-card-*`
 *  estão em `globals.css`, e o app desenha a mesma carta com as mesmas cores.
 * ═══════════════════════════════════════════════════════════════════════════════
 */

/**
 * Medidas da carta por tamanho.
 *
 * Exportadas desde a FASE 48 porque o VERSO precisa ter exatamente a mesma caixa
 * da frente: uma carta que muda de tamanho ao virar denuncia que as duas faces são
 * elementos diferentes, e é justamente isso que o efeito 3D não pode deixar ver.
 */
export const CARD_DIMENSIONS: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'w-32 h-44 text-xs',
  md: 'w-48 h-64 text-xs',
  lg: 'w-64 h-88 text-sm',
};

/** Animações que a instituição pode escolher (as keyframes estão em `globals.css`). */
const CARD_ANIMATIONS = new Set(['shimmer', 'float', 'pulse']);

export interface CardVisualProps {
  name: string;
  rarity: CardRarity;
  palette: CardPalette;
  imageUrl?: string | null;
  isFoil?: boolean;
  locked?: boolean;
  lockedReason?: string | null;
  quantity?: number;
  levelRequired?: number;
  /** Nível da carta (troca de repetidas). Ausente = não mostra os marcadores. */
  level?: number | null;
  /** Posição na coleção e total — viram `#005/008`. */
  collectorNumber?: number | null;
  collectionTotal?: number | null;
  size?: 'sm' | 'md' | 'lg';
  animation?: string;
  /** Silhueta para cartas ainda não obtidas: moldura à mostra, arte escondida. */
  silhouette?: boolean;
}

export function CardVisual({
  name,
  rarity,
  palette,
  imageUrl,
  isFoil = false,
  locked = false,
  lockedReason = null,
  quantity = 0,
  levelRequired = 1,
  level = null,
  collectorNumber = null,
  collectionTotal = null,
  size = 'md',
  animation = 'none',
  silhouette = false,
}: CardVisualProps) {
  const dimensions = CARD_DIMENSIONS[size];
  const pips = level ? cardLevelPips(level) : null;
  const number = collectorNumberLabel(collectorNumber, collectionTotal);

  const frameStyle = {
    '--card-primary': palette.primary,
    '--card-secondary': palette.secondary,
    '--card-glow': palette.glow,
    '--card-text': palette.text,
    boxShadow: silhouette ? undefined : '0 14px 32px -14px var(--card-glow)',
  } as React.CSSProperties;

  const artStyle = imageUrl ? ({ backgroundImage: `url(${imageUrl})` } as React.CSSProperties) : undefined;

  return (
    <figure
      className={`koveno-card group ${dimensions} shrink-0 ${silhouette ? 'koveno-card-silhouette' : ''}`}
      style={frameStyle}
      data-testid={`card-${name}`}
      data-rarity={rarity}
      data-level={pips ? String(pips.filled) : undefined}
      data-animation={!silhouette && CARD_ANIMATIONS.has(animation) ? animation : undefined}
      aria-label={`${name} — ${RARITY_LABELS[rarity]}${isFoil ? ' (foil)' : ''}${silhouette ? ' — ainda não conquistada' : ''}`}
    >
      <div className="koveno-card-inner">
        <div className="koveno-card-art">
          <span aria-hidden className="koveno-card-art-image" style={artStyle} />
          {silhouette ? null : <span aria-hidden className="koveno-card-shine" data-testid="card-shine-layer" />}
          {isFoil && !silhouette ? <span aria-hidden className="koveno-card-foil" data-testid="card-foil-layer" /> : null}

          <header className="relative flex items-start justify-between gap-2 p-2">
            <span className="rounded-full bg-black/55 px-2 py-0.5 text-xs font-semibold uppercase tracking-wide">
              <span className="koveno-card-gems">{RARITY_LABELS[rarity]}</span>
            </span>
            {isFoil && !silhouette ? (
              <span
                className="inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-xs font-semibold uppercase"
                title="Variante holográfica"
              >
                <Sparkles className="size-3" aria-hidden />
                Foil
              </span>
            ) : null}
            {silhouette ? <Lock className="size-4 shrink-0 opacity-80" aria-hidden /> : null}
          </header>
        </div>

        <div className="space-y-1 px-2 pb-2 pt-1.5">
          <h3 className="line-clamp-2 text-balance text-sm font-semibold leading-tight">{name}</h3>

          <div className="flex flex-wrap items-center justify-between gap-x-2 text-xs">
            <span className="koveno-card-gems" aria-label={`Raridade ${RARITY_LABELS[rarity]}`} data-testid="card-gems">
              {cardGems(rarity)}
            </span>
            {number ? (
              <span className="tabular-nums tracking-tight opacity-75" data-testid="card-number">
                {number}
              </span>
            ) : null}
          </div>

          {pips || quantity > 1 || locked ? (
            <div className="flex items-center justify-between gap-2 text-xs opacity-90">
              {pips ? (
                <span
                  className="inline-flex items-center gap-0.5"
                  role="img"
                  aria-label={`Nível ${pips.filled} de ${pips.total}`}
                  data-testid="card-level"
                >
                  {Array.from({ length: pips.total }, (_, index) => (
                    <span key={index} className="koveno-card-pip" data-on={index < pips.filled ? 'true' : 'false'} />
                  ))}
                </span>
              ) : (
                <span />
              )}

              {locked ? (
                <span className="inline-flex items-center gap-1" title={lockedReason ?? undefined}>
                  <Lock className="size-3" aria-hidden />
                  Nível {levelRequired}
                </span>
              ) : null}

              {quantity > 1 ? <span title="Cópias no álbum">×{quantity}</span> : null}
            </div>
          ) : null}
        </div>
      </div>

      {locked && lockedReason ? (
        <figcaption className="absolute inset-x-0 bottom-0 rounded-b-xl bg-black/70 p-2 text-xs leading-tight">
          {lockedReason}
        </figcaption>
      ) : null}
    </figure>
  );
}

/**
 * Carta ainda não conquistada, sem a arte (página de uma carta que a pessoa não
 * tem): a moldura da raridade à mostra, o miolo escuro. Comunica o que vale.
 */
export function EmptyCardSlot({
  rarity,
  name = 'Carta a descobrir',
  palette,
  size = 'sm',
}: {
  rarity: CardRarity;
  name?: string;
  palette?: CardPalette;
  size?: 'sm' | 'md' | 'lg';
}) {
  return (
    <div data-testid="empty-card-slot">
      <CardVisual
        name={name}
        rarity={rarity}
        palette={palette ?? { primary: 'transparent', secondary: 'transparent', glow: 'transparent', text: 'inherit' }}
        size={size}
        silhouette
      />
    </div>
  );
}
