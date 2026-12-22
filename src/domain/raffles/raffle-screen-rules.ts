/**
 * Regras de APRESENTAÇÃO da tela de sorteios do organizador (FASE 195).
 *
 * Nada aqui decide quem ganha — isso é `raffle-rules`/`draw-selection`. Aqui fica o que a
 * tela diz antes de um ato que não tem volta, e o que ela mostra ou esconde, para ser
 * provado sem navegador.
 */

import { concordarPt } from '@/domain/shared/text-rules';

/** Como o resultado vai ser anunciado: escolhido ANTES do botão, para haver um só. */
export type RaffleAnnounceMode = 'STAGE' | 'NOW';

/**
 * ─── O PADRÃO É O TELÃO ─────────────────────────────────────────────────────────────
 * "Criar para o palco" não apura nada: é o caminho que ainda deixa voltar atrás. Começar
 * em "Aqui, agora" faria o clique distraído no botão principal ser o definitivo.
 */
export const DEFAULT_ANNOUNCE_MODE: RaffleAnnounceMode = 'STAGE';

/**
 * Dois suplentes por padrão (FASE 196): é o que resolve "o sorteado não está na sala" com
 * um clique, sem uma segunda apuração. Com zero, a primeira ausência já parava o palco.
 */
export const DEFAULT_ALTERNATES = 2;

function toCount(raw: string | number): number {
  const value = typeof raw === 'number' ? raw : Number.parseInt(raw, 10);
  return Number.isFinite(value) && value > 0 ? Math.trunc(value) : 0;
}

/**
 * O que a confirmação diz antes de apurar. Repete o número de vencedores e suplentes que
 * a pessoa digitou e lembra que não há segunda tentativa — é a última leitura antes do
 * hash ser gravado.
 */
export function drawConfirmationText(input: {
  winners: string | number;
  alternates: string | number;
  eligible: number | null;
  prizeTitle?: string | null;
}): string {
  const winners = Math.max(1, toCount(input.winners));
  const alternates = toCount(input.alternates);

  const who = concordarPt(
    `${winners} vencedor(es)${alternates > 0 ? ` e ${alternates} suplente(s)` : ''}`,
  );
  const among =
    input.eligible === null ? 'entre os elegíveis' : concordarPt(`entre ${input.eligible} elegível(is)`);
  const prize = input.prizeTitle?.trim() ? ` · ${input.prizeTitle.trim()}` : '';

  return `Sortear ${who} ${among}${prize}. O resultado é definitivo e não pode ser refeito.`;
}

/**
 * O que a tela diz depois de apurar. Falta de SUPLENTE não é falta de vencedor: com dois
 * suplentes de padrão (FASE 196), "faltaram 2 para o pedido" assustaria quem acabou de
 * entregar todos os prêmios. O aviso fica para quando algum prêmio não saiu.
 */
export function drawResultText(input: {
  winners: number;
  alternates: number;
  eligible: number;
  /** Quantos prêmios a apuração tinha para dar. */
  prizes: number;
}): string {
  const missing = Math.max(0, input.prizes - input.winners);

  return concordarPt(
    `${input.winners} vencedor(es)${input.alternates > 0 ? ` e ${input.alternates} suplente(s)` : ''} entre ${input.eligible} elegível(is)${
      missing > 0 ? `; ${missing} prêmio(s) sem ninguém para sortear` : ''
    }.`,
  );
}

/**
 * Faltam elegíveis para o que foi pedido? A contagem ao vivo avisa ANTES do clique — a
 * apuração com menos gente do que vagas é válida, mas não é o que o organizador espera.
 * `null` quando não há o que avisar (ou quando a contagem ainda não chegou).
 */
export function eligibilityShortfall(input: {
  eligible: number | null;
  winners: string | number;
  alternates: string | number;
}): string | null {
  if (input.eligible === null) return null;

  const winners = Math.max(1, toCount(input.winners));
  const wanted = winners + toCount(input.alternates);
  if (input.eligible >= wanted) return null;

  if (input.eligible === 0) return 'Ninguém concorre com estas regras agora.';

  /** Os prêmios saem; só a reserva fica menor. Não é o mesmo aviso (FASE 196). */
  if (input.eligible >= winners) {
    const reserves = input.eligible - winners;

    return concordarPt(
      reserves === 0
        ? `Há ${input.eligible} elegível(is): os prêmios saem, mas sem suplente para chamar.`
        : `Há ${input.eligible} elegível(is): os prêmios saem, com ${reserves} suplente(s) na reserva.`,
    );
  }

  return concordarPt(
    `Há ${input.eligible} elegível(is) e o sorteio pede ${wanted}: nem todas as vagas serão preenchidas.`,
  );
}

/**
 * O filtro do histórico só aparece quando há o que filtrar: com um sorteio só, ele é
 * ruído (e no celular empurra o resultado para baixo). Filtro ativo ou página além da
 * primeira continuam mostrando — senão a pessoa perderia o caminho de volta.
 */
export function showHistoryFilter(input: { total: number; filterActive: boolean; page: number }): boolean {
  return input.filterActive || input.page > 1 || input.total > 1;
}

/**
 * Os telões que o histórico NÃO mostra agora (filtrados ou em outra página). O link que
 * vai ser projetado não pode sumir porque a pessoa filtrou por "apurado" — eles ganham
 * uma lista própria, compacta, acima do histórico.
 */
export function stageLinksOutsideHistory<T extends { raffleId: string }>(
  stageLinks: readonly T[],
  visibleRaffleIds: readonly string[],
): T[] {
  const visible = new Set(visibleRaffleIds);
  return stageLinks.filter((link) => !visible.has(link.raffleId));
}

/**
 * O formulário de novo sorteio nasce aberto só quando não há sorteio nenhum: no dia do
 * evento, quem abre a tela quer o sorteio que já criou, não um formulário vazio.
 */
export function newRaffleFormStartsOpen(input: { totalRaffles: number; filterActive: boolean }): boolean {
  return input.totalRaffles === 0 && !input.filterActive;
}

/** A frase curta do estado do telão, para o topo do cartão. */
export function bigscreenStateLabel(visible: boolean): string {
  return visible ? 'Telão no ar' : 'Telão desligado';
}
