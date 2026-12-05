'use client';

import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import { Repeat } from 'lucide-react';

import type { GamificationActionState } from '@/app/actions/gamification-actions';
import {
  CARD_MAX_LEVEL,
  CARD_TRADE_COST,
  canTradeDuplicates,
  cardLevelLabel,
  duplicatesMissingLabel,
  tradableDuplicates,
  tradesAvailable,
} from '@/domain/gamification/card-trade-rules';
import { pluralPt } from '@/domain/shared/text-rules';

function TradeButtons({ xp }: { xp: number }) {
  const { pending } = useFormStatus();
  const base =
    'inline-flex min-h-10 items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition disabled:opacity-60';
  return (
    <div className="flex flex-wrap gap-2">
      <button
        type="submit"
        name="mode"
        value="XP"
        disabled={pending}
        data-testid="trade-for-xp"
        className={`${base} bg-primary text-primary-foreground shadow-sm hover:bg-primary/90`}
      >
        Trocar por {xp} XP
      </button>
      <button
        type="submit"
        name="mode"
        value="FOIL"
        disabled={pending}
        data-testid="trade-for-foil"
        className={`${base} border border-border bg-background text-foreground hover:bg-muted`}
      >
        Trocar pela holográfica
      </button>
    </div>
  );
}

/**
 * A troca de repetidas na página da carta (FASE 180 · ADR-635). Um formulário só, com
 * os dois prêmios como botões de envio (`name="mode"`): funciona sem JavaScript, e o
 * servidor decide — o `UPDATE` condicional é quem confere as cópias, não esta tela.
 */
export function CardTradeSection({
  tenantSlug,
  cardSlug,
  userCardId,
  plainQuantity,
  level,
  xp,
  action,
}: {
  tenantSlug: string;
  cardSlug: string;
  userCardId: string;
  plainQuantity: number;
  level: number;
  xp: number;
  action: (prev: GamificationActionState | null, formData: FormData) => Promise<GamificationActionState>;
}) {
  const [state, formAction] = useActionState<GamificationActionState | null, FormData>(action, null);
  const duplicates = tradableDuplicates(plainQuantity);
  const trades = tradesAvailable(plainQuantity);

  return (
    <section className="space-y-3 rounded-xl border border-border bg-card p-5" data-testid="card-trade">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <Repeat className="size-4" aria-hidden />
          Repetidas
        </h2>
        <span
          className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold text-brand"
          data-testid="card-level"
        >
          {cardLevelLabel(level)}
        </span>
      </div>
      <p className="text-sm text-muted-foreground" data-testid="card-duplicates">
        {duplicates === 0
          ? 'Nenhuma cópia repetida.'
          : `${pluralPt(duplicates, 'cópia repetida', 'cópias repetidas')}.`}{' '}
        Troque {CARD_TRADE_COST} por XP ou pela versão holográfica; cada troca sobe o nível da carta
        {level >= CARD_MAX_LEVEL ? ', que já está no máximo' : ` (até ${CARD_MAX_LEVEL})`}. A primeira cópia nunca
        entra na troca.
      </p>

      {canTradeDuplicates(plainQuantity) ? (
        <form action={formAction} className="space-y-2">
          <input type="hidden" name="tenantSlug" value={tenantSlug} />
          <input type="hidden" name="userCardId" value={userCardId} />
          <input type="hidden" name="cardSlug" value={cardSlug} />
          <TradeButtons xp={xp} />
          {trades > 1 ? (
            <p className="text-xs text-muted-foreground">Dá para trocar {pluralPt(trades, 'vez', 'vezes')}.</p>
          ) : null}
        </form>
      ) : (
        <p className="text-sm font-medium" data-testid="trade-missing">
          {duplicatesMissingLabel(plainQuantity)}
        </p>
      )}

      {state ? (
        <p
          role={state.ok ? 'status' : 'alert'}
          className={state.ok ? 'text-sm text-success-strong' : 'text-sm text-destructive'}
          data-testid="trade-feedback"
        >
          {state.message}
        </p>
      ) : null}
    </section>
  );
}
