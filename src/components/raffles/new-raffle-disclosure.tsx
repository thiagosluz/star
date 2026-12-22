'use client';

import { useState, type ReactNode } from 'react';
import { ChevronDown, Dices } from 'lucide-react';

/**
 * ─── ABERTO SÓ NA PRIMEIRA VEZ (FASE 195 · ADR-698) ──────────────────────────────────
 * No dia do evento, quem abre a tela quer o sorteio que já criou: o formulário vazio
 * ocupava o topo inteiro. Ele nasce aberto só quando ainda não há sorteio.
 *
 * O estado é LOCAL de propósito: depois de "Sortear agora" a página revalida, passa a
 * ter um sorteio, e um `open` vindo do servidor fecharia o formulário em cima do
 * resultado que a pessoa acabou de ver.
 */
export function NewRaffleDisclosure({
  defaultOpen,
  children,
}: {
  defaultOpen: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <details
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      className="group/novo rounded-xl border border-border bg-card"
      data-testid="raffle-new"
    >
      <summary
        className="flex cursor-pointer list-none items-center justify-between gap-3 p-5 [&::-webkit-details-marker]:hidden"
        data-testid="raffle-new-toggle"
      >
        <span className="space-y-0.5">
          <span className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <Dices className="size-5 text-primary" aria-hidden />
            Novo sorteio
          </span>
          <span className="block text-xs text-muted-foreground">
            Só concorre quem tem presença registrada no credenciamento.
          </span>
        </span>
        <ChevronDown className="size-4 shrink-0 transition group-open/novo:rotate-180" aria-hidden />
      </summary>
      <div className="px-5 pb-5">{children}</div>
    </details>
  );
}
