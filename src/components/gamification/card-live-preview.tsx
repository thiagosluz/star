'use client';

import { useEffect, useRef, useState } from 'react';

import { RARITY_LABELS, resolveArt, resolvePalette } from '@/domain/gamification/card-rules';
import { cardHowToEarn } from '@/domain/gamification/gamification-facts';
import { buildCardTriggerCondition, describeCardDistribution } from '@/domain/gamification/card-distribution-rules';
import { CARD_RARITIES, type CardRarity } from '@/domain/gamification/types';
import { CardVisual } from '@/components/gamification/card-visual';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  PRÉVIA DA CARTA ENQUANTO SE EDITA (FASE 178 · ADR-628)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 *  O organizador escolhia cores em hexadecimal e uma URL de imagem sem ver o
 *  resultado: só depois de salvar, abrindo o álbum de alguém que tivesse a carta.
 *
 *  A prévia usa o MESMO `CardVisual` do álbum e a MESMA frase "como ganhar" que o
 *  lugar vazio do álbum mostra — é o que a pessoa vai ver, não uma imitação. Ela lê
 *  o formulário em que está (eventos `input`/`change` do `<form>`), sem estado
 *  próprio por campo: o formulário continua sendo a fonte, e sem JavaScript a prévia
 *  fica com o que estava salvo.
 */
export interface CardPreviewValues {
  name: string;
  rarity: CardRarity;
  palette: { primary?: string; secondary?: string; glow?: string; text?: string };
  imageUrl: string | null;
  trigger: string;
  condition: unknown;
  maxSupply: number;
}

function readForm(form: HTMLFormElement, fallback: CardPreviewValues): CardPreviewValues {
  const data = new FormData(form);
  const text = (key: string) => {
    const value = data.get(key);
    return typeof value === 'string' ? value.trim() : '';
  };
  const rarity = (CARD_RARITIES as readonly string[]).includes(text('rarity'))
    ? (text('rarity') as CardRarity)
    : fallback.rarity;
  const built = buildCardTriggerCondition({
    trigger: text('trigger'),
    threshold: text('conditionThreshold') || null,
    streak: text('conditionStreak') || null,
    level: text('conditionLevel') || null,
    chance: text('dropChance') || null,
    distribution: text('distribution') || null,
    perUserMax: text('perUserMax') || null,
  });

  return {
    name: text('name') || fallback.name,
    rarity,
    palette: {
      primary: text('palettePrimary') || undefined,
      secondary: text('paletteSecondary') || undefined,
      glow: text('paletteGlow') || undefined,
      text: text('paletteText') || undefined,
    },
    imageUrl: text('artImageUrl') || null,
    trigger: text('trigger') || fallback.trigger,
    condition: built.ok ? built.condition : fallback.condition,
    maxSupply: Number(text('maxSupply')) || 0,
  };
}

export function CardLivePreview({ initial }: { initial: CardPreviewValues }) {
  const anchor = useRef<HTMLDivElement>(null);
  const [values, setValues] = useState(initial);

  useEffect(() => {
    const form = anchor.current?.closest('form');
    if (!form) return;
    const update = () => setValues(readForm(form, initial));
    form.addEventListener('input', update);
    form.addEventListener('change', update);
    return () => {
      form.removeEventListener('input', update);
      form.removeEventListener('change', update);
    };
  }, [initial]);

  /** As mesmas validações do álbum: cor inválida volta à da raridade, URL fora de http(s) some. */
  const palette = resolvePalette(values.palette, values.rarity);
  const imageUrl = resolveArt({ imageUrl: values.imageUrl }).imageUrl;
  const rules = describeCardDistribution({ condition: values.condition, maxSupply: values.maxSupply });

  return (
    <div ref={anchor} className="space-y-3" data-testid="card-live-preview" aria-live="polite">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Prévia no álbum</p>
      <CardVisual name={values.name || 'Sua carta'} rarity={values.rarity} palette={palette} imageUrl={imageUrl} />
      <dl className="space-y-1 text-xs">
        <div>
          <dt className="inline font-medium text-foreground">Raridade: </dt>
          <dd className="inline text-muted-foreground" data-testid="card-preview-rarity">
            {RARITY_LABELS[values.rarity]}
          </dd>
        </div>
        <div>
          <dt className="inline font-medium text-foreground">Para quem ainda não tem: </dt>
          <dd className="inline text-muted-foreground" data-testid="card-preview-how-to">
            {cardHowToEarn({ trigger: values.trigger, condition: values.condition })}
          </dd>
        </div>
        {rules ? (
          <div>
            <dt className="inline font-medium text-foreground">Regra: </dt>
            <dd className="inline text-muted-foreground" data-testid="card-preview-rules">
              {rules}
            </dd>
          </div>
        ) : null}
      </dl>
    </div>
  );
}
