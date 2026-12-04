/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  O QUADRO ANTES DA RESPOSTA (FASE 177 · ADR-620)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 *  O cartão muda de lugar no instante do gesto; o servidor confirma depois. Esta
 *  função é a MESMA conta que o serviço faz ao gravar (`moveDemand`): o índice é o da
 *  coluna de destino JÁ SEM o cartão, e índice ausente ou além do fim manda para o fim.
 *  Se as duas contas divergissem, o cartão pularia duas vezes — para onde a tela
 *  supôs e, um instante depois, para onde o banco gravou.
 *
 *  Ela não decide nada: o movimento só existe de verdade se a escrita condicional do
 *  servidor aceitar (ADR-203). Recusado, o React descarta o estado otimista e a tela
 *  volta a ser a que o servidor desenhou.
 *
 *  Genérica no cartão para o domínio não conhecer o tipo da aplicação.
 */
export interface OptimisticDemandMove {
  demandId: string;
  toColumnId: string;
  /** Índice na coluna de destino, contado SEM o cartão. Ausente = fim da coluna. */
  toIndex?: number;
}

export interface OptimisticColumn<Card extends { id: string }> {
  id: string;
  cards: Card[];
  /** Quantos cartões a coluna tem ao todo (a janela pode mostrar menos). */
  totalCards: number;
}

export function applyOptimisticDemandMove<Card extends { id: string }, Column extends OptimisticColumn<Card>>(
  columns: readonly Column[],
  move: OptimisticDemandMove,
): Column[] {
  const from = columns.find((column) => column.cards.some((card) => card.id === move.demandId));
  const to = columns.find((column) => column.id === move.toColumnId);

  /**
   * Cartão fora da janela ou coluna que sumiu: a tela não tem como desenhar o
   * movimento, então não inventa — espera o servidor.
   */
  if (!from || !to) return [...columns];

  const card = from.cards.find((item) => item.id === move.demandId)!;
  const crossing = from.id !== to.id;

  return columns.map((column) => {
    if (column.id !== from.id && column.id !== to.id) return column;

    let cards = column.cards;

    if (column.id === from.id) cards = cards.filter((item) => item.id !== move.demandId);

    if (column.id === to.id) {
      const raw = move.toIndex ?? cards.length;
      const index = Number.isFinite(raw) ? Math.max(0, Math.min(Math.trunc(raw), cards.length)) : cards.length;
      cards = [...cards.slice(0, index), card, ...cards.slice(index)];
    }

    const totalCards = !crossing
      ? column.totalCards
      : column.id === from.id
        ? Math.max(0, column.totalCards - 1)
        : column.totalCards + 1;

    return { ...column, cards, totalCards };
  });
}
