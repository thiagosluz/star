'use client';

import { useCallback } from 'react';

import { revealCardsAction } from '@/app/actions/gamification-actions';
import { CardReveal, type RevealCard } from '@/components/gamification/card-reveal';

/** O álbum abre com a revelação e, ao fechar, registra no servidor que a pessoa viu. */
export function AlbumCardReveal({ tenantSlug, cards }: { tenantSlug: string; cards: readonly RevealCard[] }) {
  const onDone = useCallback(
    (templateIds: string[]) => {
      void revealCardsAction({ tenantSlug, templateIds });
    },
    [tenantSlug],
  );
  return <CardReveal cards={cards} onDone={onDone} />;
}
