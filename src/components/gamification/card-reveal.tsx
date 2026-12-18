'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';

import type { CardPalette } from '@/domain/gamification/card-rules';
import type { CardAnimation } from '@/domain/gamification/card-rules';
import type { CardRarity } from '@/domain/gamification/types';
import {
  orderReveal,
  REVEAL_SUSPENSE_MS,
  revealBadge,
  revealCelebrates,
  revealHeadline,
} from '@/domain/gamification/card-reveal';
import { CardVisual } from '@/components/gamification/card-visual';
import { celebrate } from '@/components/gamification/celebration';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  REVELAÇÃO EM TELA CHEIA (Cartas · Fase 3)
 *
 *  As cartas chegam VIRADAS. O verso carrega na cor da raridade — mais tempo quanto
 *  mais rara — e então gira; as épicas para cima explodem em luz e confete. A mais
 *  rara vem por último (`orderReveal`).
 *
 *  Freios:
 *  1. `prefers-reduced-motion`: sem giro nem carga; a carta aparece já de frente.
 *     O confete já se recusa sozinho (`celebrate`).
 *  2. Teclado: Enter/Espaço avança, Esc fecha. O foco vai para o botão principal.
 *  3. Fechar a qualquer momento marca TODAS como vistas: pular é uma escolha, e a
 *     revelação não volta a cada visita ao álbum.
 * ═══════════════════════════════════════════════════════════════════════════════
 */

export interface RevealCard {
  templateId: string;
  name: string;
  rarity: CardRarity;
  palette: CardPalette;
  imageUrl: string | null;
  animation: CardAnimation;
  level: number;
  collectorNumber: number;
  collectionTotal: number;
  quantity: number;
  copies: number;
  isFoil: boolean;
  isNew: boolean;
}

type Phase = 'charging' | 'revealed';

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
}

export function CardReveal({
  cards,
  onDone,
}: {
  cards: readonly RevealCard[];
  /** Chamado uma vez, ao fechar, com todas as cartas desta revelação. */
  onDone: (templateIds: string[]) => void;
}) {
  const queue = useMemo(() => orderReveal(cards), [cards]);
  const [open, setOpen] = useState(queue.length > 0);
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>('charging');
  const primary = useRef<HTMLButtonElement>(null);
  const finished = useRef(false);

  const current = queue[index];
  const isLast = index === queue.length - 1;

  const close = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    setOpen(false);
    onDone(queue.map((card) => card.templateId));
  }, [onDone, queue]);

  const flip = useCallback(() => setPhase('revealed'), []);

  const next = useCallback(() => {
    if (phase === 'charging') return flip();
    if (isLast) return close();
    setIndex((value) => value + 1);
    setPhase('charging');
  }, [close, flip, isLast, phase]);

  /** O verso carrega e gira sozinho; com movimento reduzido, a frente vem direto. */
  useEffect(() => {
    if (!open || !current || phase !== 'charging') return;
    const wait = prefersReducedMotion() ? 0 : REVEAL_SUSPENSE_MS[current.rarity];
    const timer = window.setTimeout(flip, wait);
    return () => window.clearTimeout(timer);
  }, [current, flip, open, phase]);

  useEffect(() => {
    if (phase !== 'revealed' || !current) return;
    if (revealCelebrates(current.rarity)) {
      celebrate({ intensity: current.rarity === 'EPIC' ? 'medium' : 'high' });
    }
    primary.current?.focus();
  }, [current, phase]);

  useEffect(() => {
    if (!open) return;
    primary.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close, open]);

  if (!open || !current) return null;

  const revealed = phase === 'revealed';

  return (
    <div
      className="koveno-reveal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="koveno-reveal-title"
      data-testid="card-reveal"
      data-rarity={current.rarity}
      data-phase={phase}
    >
      <div className="koveno-reveal-backdrop" aria-hidden />

      <div className="relative flex w-full max-w-md flex-col items-center gap-6 px-6 text-center">
        <div className="space-y-1">
          <h2 id="koveno-reveal-title" className="koveno-reveal-title text-2xl font-bold tracking-tight">
            {revealHeadline(queue)}
          </h2>
          {queue.length > 1 ? (
            <p className="koveno-reveal-muted text-sm" data-testid="card-reveal-step">
              {index + 1} de {queue.length}
            </p>
          ) : null}
        </div>

        {/*
          Tocar na carta também vira (o atalho de quem está no celular); o botão
          "Virar carta" abaixo é o caminho do teclado e do leitor de tela.
        */}
        <div className="koveno-reveal-stage" onClick={revealed ? undefined : flip} data-testid="card-reveal-stage">
          <span className="koveno-reveal-rays" aria-hidden />
          <span className="koveno-reveal-burst" aria-hidden />
          <div className="koveno-reveal-flip" key={`${current.templateId}-${index}`}>
            <div className="koveno-reveal-face koveno-reveal-face-back" aria-hidden={revealed}>
              <div className="koveno-card koveno-reveal-back w-64 h-88" data-rarity={current.rarity}>
                <div className="koveno-card-inner koveno-reveal-back-inner">
                  <Sparkles className="size-10" aria-hidden />
                  <span className="text-xs font-semibold uppercase tracking-[0.3em]">Koveno</span>
                </div>
              </div>
            </div>
            <div className="koveno-reveal-face koveno-reveal-face-front" aria-hidden={!revealed}>
              <CardVisual
                name={current.name}
                rarity={current.rarity}
                palette={current.palette}
                imageUrl={current.imageUrl}
                isFoil={current.isFoil}
                quantity={current.quantity}
                level={current.level}
                collectorNumber={current.collectorNumber}
                collectionTotal={current.collectionTotal}
                animation={current.animation}
                size="lg"
              />
            </div>
          </div>
        </div>

        <p
          className="koveno-reveal-badge rounded-full px-3 py-1 text-sm font-semibold"
          data-visible={revealed ? 'true' : 'false'}
          aria-live="polite"
          data-testid="card-reveal-badge"
        >
          {revealed ? revealBadge(current) : ' '}
        </p>

        <div className="flex w-full flex-col gap-2 sm:flex-row sm:justify-center">
          <button
            ref={primary}
            type="button"
            onClick={next}
            className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground shadow-sm transition hover:bg-primary/90"
            data-testid="card-reveal-next"
          >
            {!revealed ? 'Virar carta' : isLast ? 'Ver no álbum' : 'Próxima carta'}
          </button>
          {!isLast ? (
            <button
              type="button"
              onClick={close}
              className="koveno-reveal-skip inline-flex min-h-11 items-center justify-center rounded-lg px-5 py-2 text-sm font-medium"
              data-testid="card-reveal-skip"
            >
              Pular
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

