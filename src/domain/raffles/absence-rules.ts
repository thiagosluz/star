/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  O SORTEADO NÃO ESTÁ NA SALA (FASE 196)
 *
 *  Check-in prova que a pessoa VEIO, não que ela continua ali quando o nome sai no
 *  telão. Estas regras dizem quem está com o prêmio depois das ausências — sem tocar no
 *  resultado apurado, que é assinado e público.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  QUEM ESTÁ COM O PRÊMIO É CALCULADO, NUNCA GRAVADO (ADR-700)
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O único fato gravado é a AUSÊNCIA da posição. Os prêmios da rodada são das N
 *  primeiras posições que não estão ausentes (N = titulares sorteados): marcar um
 *  ausente chama o próximo suplente, e desfazer devolve o prêmio — sem uma segunda
 *  coluna que pudesse discordar da primeira.
 * ═══════════════════════════════════════════════════════════════════════════════
 */

export interface PrizePosition {
  position: number;
  kind: 'WINNER' | 'ALTERNATE';
  absentAt: Date | null;
  deliveredAt: Date | null;
}

/**
 * - `WINNER`: titular, com o prêmio;
 * - `CALLED`: suplente que assumiu o prêmio de um ausente;
 * - `ABSENT`: sorteado que não estava presente;
 * - `RESERVE`: suplente que ainda não foi chamado.
 */
export type PrizeSituation = 'WINNER' | 'CALLED' | 'ABSENT' | 'RESERVE';

function inOrder<T extends PrizePosition>(positions: readonly T[]): T[] {
  return [...positions].sort((a, b) => a.position - b.position);
}

/** Quem está com os prêmios desta rodada, na ordem sorteada. */
export function prizeHolders<T extends PrizePosition>(roundPositions: readonly T[]): T[] {
  const prizes = roundPositions.filter((entry) => entry.kind === 'WINNER').length;

  return inOrder(roundPositions)
    .filter((entry) => entry.absentAt === null)
    .slice(0, prizes);
}

/** A situação de cada posição da rodada, por número de posição. */
export function prizeSituations(roundPositions: readonly PrizePosition[]): Map<number, PrizeSituation> {
  const holders = new Set(prizeHolders(roundPositions).map((entry) => entry.position));

  return new Map(
    roundPositions.map((entry) => [
      entry.position,
      entry.absentAt !== null
        ? 'ABSENT'
        : holders.has(entry.position)
          ? entry.kind === 'WINNER'
            ? 'WINNER'
            : 'CALLED'
          : 'RESERVE',
    ]),
  );
}

/** Uma rodada que sorteou outra pessoa para a vaga de um ausente. */
export interface ReplacementRound {
  /** Prêmios que a rodada promete — vale enquanto ela não foi apurada. */
  winnersCount: number;
  /** Titulares que ela de fato sorteou; `null` = ainda não apurada. */
  winnersDrawn: number | null;
}

/**
 * Quantos prêmios desta rodada estão sem ninguém para receber.
 *
 * Desconta as rodadas que já foram abertas para esta vaga: sem isso, a tela ofereceria
 * "sortear outra pessoa" para sempre, e o mesmo prêmio sairia duas vezes.
 */
export function openPrizes(
  roundPositions: readonly PrizePosition[],
  replacements: readonly ReplacementRound[],
): number {
  const prizes = roundPositions.filter((entry) => entry.kind === 'WINNER').length;
  const covered = replacements.reduce((sum, round) => sum + (round.winnersDrawn ?? round.winnersCount), 0);

  return Math.max(0, prizes - prizeHolders(roundPositions).length - covered);
}

export type AbsenceDecision =
  | { ok: true }
  | {
      ok: false;
      code: 'ALREADY_ABSENT' | 'ALREADY_DELIVERED' | 'NOT_CALLED' | 'NOT_ABSENT' | 'ALREADY_REPLACED';
      message: string;
    };

/** Só quem está COM o prêmio pode ser dado como ausente. */
export function canMarkAbsent(
  roundPositions: readonly PrizePosition[],
  position: number,
): AbsenceDecision {
  const target = roundPositions.find((entry) => entry.position === position);

  if (target?.absentAt) {
    return { ok: false, code: 'ALREADY_ABSENT', message: 'Esta pessoa já está marcada como ausente.' };
  }

  if (target?.deliveredAt) {
    return {
      ok: false,
      code: 'ALREADY_DELIVERED',
      message: 'O prêmio já foi entregue a esta pessoa. Desfaça a entrega antes de marcar a ausência.',
    };
  }

  if (!target || !prizeHolders(roundPositions).includes(target)) {
    return {
      ok: false,
      code: 'NOT_CALLED',
      message: 'Este suplente ainda não foi chamado: só quem está com o prêmio pode ser marcado como ausente.',
    };
  }

  return { ok: true };
}

/**
 * A pessoa apareceu: dá para devolver o prêmio a ela?
 *
 * Não dá quando o prêmio já seguiu adiante — entregue a quem assumiu, ou sorteado de
 * novo. Nos dois casos, devolver criaria dois donos para um prêmio.
 */
export function canUndoAbsence(
  roundPositions: readonly PrizePosition[],
  position: number,
  hasReplacementRound: boolean,
): AbsenceDecision {
  const target = roundPositions.find((entry) => entry.position === position);

  if (!target?.absentAt) {
    return { ok: false, code: 'NOT_ABSENT', message: 'Esta pessoa não está marcada como ausente.' };
  }

  if (hasReplacementRound) {
    return {
      ok: false,
      code: 'ALREADY_REPLACED',
      message: 'O prêmio já foi para um novo sorteio: a ausência não pode mais ser desfeita.',
    };
  }

  const after = prizeHolders(
    roundPositions.map((entry) => (entry.position === position ? { ...entry, absentAt: null } : entry)),
  ).map((entry) => entry.position);

  const displacedWithPrize = prizeHolders(roundPositions).some(
    (entry) => entry.deliveredAt !== null && !after.includes(entry.position),
  );

  if (displacedWithPrize) {
    return {
      ok: false,
      code: 'ALREADY_DELIVERED',
      message: 'O prêmio já foi entregue a quem assumiu. Desfaça a entrega antes de desfazer a ausência.',
    };
  }

  return { ok: true };
}

/**
 * Assinatura das ausências do sorteio: muda quando alguém é marcado ou volta. O telão a
 * compara para se redesenhar sem repetir a roleta.
 */
export function absenceKey(positions: readonly { position: number; absentAt: Date | null }[]): string {
  return positions
    .filter((entry) => entry.absentAt !== null)
    .map((entry) => entry.position)
    .sort((a, b) => a - b)
    .join(',');
}

/**
 * Quem aparece em destaque no resultado e quem fica na lista de suplentes.
 *
 * O suplente CHAMADO sobe para junto dos titulares. O ausente continua visível, marcado: o
 * público viu o nome sair, e sumir com ele pareceria troca de resultado.
 */
export function splitResult<T extends { situation: PrizeSituation }>(round: {
  winners: readonly T[];
  alternates: readonly T[];
}): { featured: T[]; reserves: T[] } {
  const called = (entry: T) => entry.situation === 'CALLED' || entry.situation === 'ABSENT';

  return {
    featured: [...round.winners, ...round.alternates.filter(called)],
    reserves: round.alternates.filter((entry) => !called(entry)),
  };
}

/** O que dizer ao lado do nome; `null` quando não há nada a explicar. */
export function situationLabel(situation: PrizeSituation): string | null {
  if (situation === 'ABSENT') return 'ausente';
  if (situation === 'CALLED') return 'assumiu o prêmio';
  return null;
}
