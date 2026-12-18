import { ImageResponse } from 'next/og';

import type { CardPalette } from '@/domain/gamification/card-rules';
import { RARITY_LABELS } from '@/domain/gamification/card-rules';
import { RARITY_GEMS, cardLevelPips } from '@/domain/gamification/card-anatomy';
import {
  CARD_IMAGE_GEMS,
  CARD_IMAGE_INK,
  CARD_IMAGE_INNER,
  CARD_IMAGE_SPECTRUM,
  cardImageFrame,
} from '@/domain/gamification/card-image-colors';
import type { CardRarity } from '@/domain/gamification/types';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  A CARTA COMO IMAGEM — story 9:16 e prévia do link (Cartas · Fase 4)
 *
 *  A mesma anatomia da carta na tela (docs/cartas-anatomia.md): moldura no material
 *  da raridade, miolo escuro, arte descoberta, gemas e nível no rodapé. O brilho
 *  holográfico vira um QUADRO CONGELADO: o reflexo da luz e, na foil, a faixa
 *  arco-íris — o que a pessoa vê ao inclinar a carta, parado num instante.
 *
 *  Regras do satori (o desenhista do `next/og`): toda `<div>` com mais de um filho
 *  precisa de `display: flex`; sem `conic-gradient`; transparência em `rgba(…)`
 *  (a sintaxe `rgb(r g b / a)` é ignorada em degradês); e glifo que a fonte
 *  embutida não tem vira quadrado vazio — por isso as gemas são losangos
 *  DESENHADOS, não ◆.
 * ═══════════════════════════════════════════════════════════════════════════════
 */

export interface CardImageData {
  cardName: string;
  rarity: CardRarity;
  palette: CardPalette;
  isFoil: boolean;
  level: number;
  /** Arte como data URI segura (`resolveSafeCardOgImage`), ou nula. */
  artDataUri: string | null;
}

function Diamond({ size, color }: { size: number; color: string }) {
  return (
    <div
      style={{
        width: size,
        height: size,
        transform: 'rotate(45deg)',
        borderRadius: size * 0.18,
        background: color,
      }}
    />
  );
}

function Gems({ rarity, size }: { rarity: CardRarity; size: number }) {
  return (
    <div style={{ display: 'flex', gap: size * 0.55 }}>
      {Array.from({ length: RARITY_GEMS[rarity] }, (_, index) => (
        <Diamond key={index} size={size} color={CARD_IMAGE_GEMS[rarity]} />
      ))}
    </div>
  );
}

function LevelPips({ level, rarity, size }: { level: number; rarity: CardRarity; size: number }) {
  const pips = cardLevelPips(level);
  return (
    <div style={{ display: 'flex', gap: size * 0.6 }}>
      {Array.from({ length: pips.total }, (_, index) => (
        <div
          key={index}
          style={{
            width: size,
            height: size,
            borderRadius: size,
            background: index < pips.filled ? CARD_IMAGE_GEMS[rarity] : 'rgba(255, 255, 255, 0.22)',
          }}
        />
      ))}
    </div>
  );
}

/**
 * Sem arte enviada, a janela leva o EMBLEMA: anéis concêntricos e o losango na cor
 * da gema, sobre a paleta da carta — a mesma assinatura da prévia antiga do link.
 */
function Emblem({ rarity, unit }: { rarity: CardRarity; unit: number }) {
  const gem = CARD_IMAGE_GEMS[rarity];
  return (
    <div
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Rings gem={gem} unit={unit} ring={3} />
    </div>
  );
}

/** Anéis concêntricos ANINHADOS: o satori centraliza filho em fluxo, não absoluto. */
function Rings({ gem, unit, ring }: { gem: string; unit: number; ring: number }) {
  if (ring < 0) return <Diamond size={46 * unit} color={gem} />;
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: (100 + ring * 34) * unit,
        height: (130 + ring * 34) * unit,
        borderRadius: '50%',
        border: `${Math.max(1, 1.4 * unit)}px solid ${gem}${['66', '55', '44', '33'][ring]}`,
      }}
    >
      <Rings gem={gem} unit={unit} ring={ring - 1} />
    </div>
  );
}

/** A carta desenhada, com largura `width` e proporção 3:4. */
export function CardImageFigure({ card, width }: { card: CardImageData; width: number }) {
  const height = Math.round((width * 4) / 3);
  const unit = width / 256;
  const gem = CARD_IMAGE_GEMS[card.rarity];
  const pips = cardLevelPips(card.level);
  const chip = {
    display: 'flex',
    padding: `${2 * unit}px ${8 * unit}px`,
    borderRadius: 999,
    background: 'rgba(0, 0, 0, 0.55)',
    fontSize: 11 * unit,
    fontWeight: 700,
    letterSpacing: 0.6 * unit,
    textTransform: 'uppercase',
  } as const;

  return (
    <div
      style={{
        display: 'flex',
        width,
        height,
        padding: Math.round(5 * unit),
        borderRadius: 14 * unit,
        background: cardImageFrame(card.rarity),
        boxShadow: `0 ${30 * unit}px ${70 * unit}px -${16 * unit}px ${gem}`,
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          width: '100%',
          height: '100%',
          borderRadius: 10 * unit,
          background: CARD_IMAGE_INNER,
          color: CARD_IMAGE_INK,
          overflow: 'hidden',
          border: pips.filled >= 3 ? `${Math.max(1, unit)}px solid ${gem}` : 'none',
        }}
      >
        {/* ── A arte, descoberta, com o brilho congelado por cima ──────────── */}
        <div
          style={{
            position: 'relative',
            display: 'flex',
            flex: 1,
            margin: `${4 * unit}px ${4 * unit}px 0`,
            borderRadius: 7 * unit,
            overflow: 'hidden',
            background: `linear-gradient(160deg, ${card.palette.secondary}, ${card.palette.primary})`,
          }}
        >
          {card.artDataUri ? (
            // eslint-disable-next-line @next/next/no-img-element -- data URI gerada internamente (satori)
            <img
              src={card.artDataUri}
              alt=""
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                height: '100%',
                objectFit: 'cover',
              }}
            />
          ) : (
            <Emblem rarity={card.rarity} unit={unit} />
          )}
          {card.isFoil ? (
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                height: '100%',
                display: 'flex',
                opacity: 0.4,
                background: `linear-gradient(115deg, rgba(0, 0, 0, 0) 15%, ${CARD_IMAGE_SPECTRUM.join(', ')}, rgba(0, 0, 0, 0) 85%)`,
              }}
            />
          ) : null}
          {/* O reflexo: uma faixa de luz na diagonal, como a carta inclinada. */}
          <div
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              height: '100%',
              display: 'flex',
              background:
                'linear-gradient(125deg, rgba(255, 255, 255, 0) 22%, rgba(255, 255, 255, 0.34) 36%, rgba(255, 255, 255, 0) 50%)',
            }}
          />
          <div style={{ position: 'absolute', top: 8 * unit, left: 8 * unit, display: 'flex', gap: 6 * unit }}>
            <div style={{ ...chip, color: gem }}>{RARITY_LABELS[card.rarity]}</div>
            {card.isFoil ? <div style={chip}>Foil</div> : null}
          </div>
        </div>

        {/* ── O rodapé: nome, gemas e nível ───────────────────────────────── */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 6 * unit,
            padding: `${7 * unit}px ${9 * unit}px ${9 * unit}px`,
          }}
        >
          <div style={{ display: 'flex', fontSize: 15 * unit, fontWeight: 700, lineHeight: 1.15 }}>
            {card.cardName.length > 34 ? `${card.cardName.slice(0, 33)}…` : card.cardName}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <Gems rarity={card.rarity} size={7 * unit} />
            <LevelPips level={card.level} rarity={card.rarity} size={5 * unit} />
          </div>
        </div>
      </div>
    </div>
  );
}

export const STORY_IMAGE_SIZE = { width: 1080, height: 1920 } as const;

/**
 * O story 9:16: a carta grande sobre o escuro, na luz da gema; quem conquistou, o
 * evento, e a assinatura do Koveno. Cada compartilhamento é um convite.
 */
export function renderCardStoryImage(input: {
  card: CardImageData;
  displayName: string;
  tenantName: string;
  eventTitle: string | null;
}): ImageResponse {
  const { card } = input;
  const gem = CARD_IMAGE_GEMS[card.rarity];
  const chip = {
    display: 'flex',
    padding: '12px 26px',
    borderRadius: 999,
    border: `2px solid ${gem}`,
    fontSize: 30,
  } as const;

  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '120px 80px 110px',
        background: `radial-gradient(circle at 50% 46%, ${gem}55, ${CARD_IMAGE_INNER} 58%)`,
        color: CARD_IMAGE_INK,
        fontFamily: 'sans-serif',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
        <div style={{ display: 'flex', fontSize: 30, letterSpacing: 6, textTransform: 'uppercase', opacity: 0.75 }}>
          {input.tenantName}
        </div>
        {input.eventTitle ? (
          <div style={{ display: 'flex', fontSize: 40, fontWeight: 700, textAlign: 'center', maxWidth: 900 }}>
            {input.eventTitle.length > 60 ? `${input.eventTitle.slice(0, 59)}…` : input.eventTitle}
          </div>
        ) : null}
      </div>

      <CardImageFigure card={card} width={680} />

      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 26 }}>
        <div style={{ display: 'flex', gap: 14, fontSize: 40 }}>
          <span style={{ opacity: 0.8 }}>Conquistada por</span>
          <span style={{ fontWeight: 700 }}>{input.displayName}</span>
        </div>
        <div style={{ display: 'flex', gap: 16 }}>
          <div style={{ ...chip, color: gem }}>{RARITY_LABELS[card.rarity]}</div>
          {card.isFoil ? <div style={chip}>Holográfica</div> : null}
          {card.level > 1 ? <div style={chip}>{`Nível ${card.level}`}</div> : null}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 30, fontSize: 30, opacity: 0.85 }}>
          <Diamond size={18} color={CARD_IMAGE_INK} />
          <span style={{ fontWeight: 700, letterSpacing: 4 }}>KOVENO</span>
        </div>
      </div>
    </div>,
    {
      ...STORY_IMAGE_SIZE,
      headers: {
        'Cache-Control': 'public, max-age=300, stale-while-revalidate=3600',
        'Content-Disposition': 'inline; filename="carta-koveno.png"',
      },
    },
  );
}
