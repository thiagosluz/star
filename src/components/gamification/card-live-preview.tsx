'use client';

import { useEffect, useRef, useState } from 'react';

import { DEFAULT_TILT, RARITY_LABELS, resolveArt, resolvePalette, type CardArt } from '@/domain/gamification/card-rules';
import { effectFieldsFromForm, glowFromForm } from '@/domain/gamification/card-effect';
import { cardBackContent, resolveCardStage } from '@/domain/gamification/card-presentation';
import { cardHowToEarn } from '@/domain/gamification/gamification-facts';
import { buildCardTriggerCondition, describeCardDistribution } from '@/domain/gamification/card-distribution-rules';
import { CARD_RARITIES, type CardRarity } from '@/domain/gamification/types';
import { HoloCard } from '@/components/gamification/holo-card';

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
  art: CardArt;
  description: string | null;
  lore: string | null;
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
  const read = (key: string) => text(key) || null;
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
      glow: glowFromForm(read) ?? undefined,
      text: text('paletteText') || undefined,
    },
    art: resolveArt({
      ...effectFieldsFromForm(read),
      tilt: Number(read('artTilt') ?? DEFAULT_TILT),
      imageUrl: read('artImageUrl'),
      backUrl: read('artBackUrl'),
    }),
    description: read('description'),
    lore: read('lore'),
    trigger: text('trigger') || fallback.trigger,
    condition: built.ok ? built.condition : fallback.condition,
    maxSupply: Number(text('maxSupply')) || 0,
  };
}

export function CardLivePreview({ initial }: { initial: CardPreviewValues }) {
  const anchor = useRef<HTMLDivElement>(null);
  const [values, setValues] = useState(initial);
  /** Só da prévia: como fica a cópia foil, que o sorteio decide. */
  const [foil, setFoil] = useState(false);

  useEffect(() => {
    const form = anchor.current?.closest('form');
    if (!form) return;
    const update = () => setValues(readForm(form, initial));
    form.addEventListener('input', update);
    form.addEventListener('change', update);
    // O `reset` avisa ANTES de limpar os campos; a leitura espera a limpeza.
    const afterReset = () => window.setTimeout(update, 0);
    form.addEventListener('reset', afterReset);
    return () => {
      form.removeEventListener('reset', afterReset);
      form.removeEventListener('input', update);
      form.removeEventListener('change', update);
    };
  }, [initial]);

  /** As mesmas validações do álbum: cor inválida volta à da raridade, URL fora de http(s) some. */
  const palette = resolvePalette(values.palette, values.rarity);
  const stage = resolveCardStage({ art: values.art, isFoil: foil, rarity: values.rarity });
  const back = cardBackContent({
    rarity: values.rarity,
    trigger: values.trigger,
    description: values.description,
    lore: values.lore,
    quantity: 1,
    isFoil: foil,
    level: 1,
    grantedAt: null,
    timezone: 'America/Sao_Paulo',
  });
  const rules = describeCardDistribution({ condition: values.condition, maxSupply: values.maxSupply });

  return (
    <div ref={anchor} className="space-y-3" data-testid="card-live-preview">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Prévia</p>
      <HoloCard
        variant="stage"
        name={values.name || 'Sua carta'}
        rarity={values.rarity}
        palette={palette}
        imageUrl={values.art.imageUrl}
        backArtUrl={values.art.backUrl}
        isFoil={foil}
        level={1}
        stage={stage}
        back={back}
      />
      <button
        type="button"
        onClick={() => setFoil((value) => !value)}
        aria-pressed={foil}
        className="rounded-full border border-border bg-card px-3 py-1 text-xs font-medium aria-pressed:border-primary aria-pressed:bg-muted"
        data-testid="card-preview-foil"
      >
        {foil ? 'Ver como comum' : 'Ver como foil'}
      </button>
      <dl aria-live="polite" className="space-y-1 text-xs">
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
