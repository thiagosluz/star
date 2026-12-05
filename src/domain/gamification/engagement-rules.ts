/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Funil de engajamento da gamificação (FASE 179 · ADR-631)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 *  O cockpit de missões mostrava "N conclusões · M resgates" contando LINHAS de
 *  progresso: a missão diária concluída por 3 pessoas em 4 dias aparecia como "12
 *  conclusões". O organizador não conseguia responder "quantas PESSOAS chegaram
 *  até o fim?". O funil conta pessoas, em três degraus — começou, concluiu,
 *  resgatou — e diz onde a jornada trava.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  `null` NÃO É ZERO (a régua da FASE 54)
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Taxa sem denominador é `null` e a tela mostra "—". "0% concluíram" numa missão
 *  que ninguém começou acusa a meta de um defeito que ninguém testou.
 */
import { pluralPt } from '@/domain/shared/text-rules';

export interface MissionFunnelCounts {
  /** Pessoas com algum progresso (qualquer janela). */
  started: number;
  /** Pessoas que concluíram ao menos uma vez (concluída ou resgatada). */
  completed: number;
  /** Pessoas que resgataram ao menos uma vez. */
  claimed: number;
}

export interface MissionFunnelRates {
  /** concluíram ÷ começaram — `null` sem ninguém que começou. */
  completionRate: number | null;
  /** resgataram ÷ concluíram — `null` sem ninguém que concluiu. */
  claimRate: number | null;
}

export function funnelRates(counts: MissionFunnelCounts): MissionFunnelRates {
  return {
    completionRate: counts.started > 0 ? counts.completed / counts.started : null,
    claimRate: counts.completed > 0 ? counts.claimed / counts.completed : null,
  };
}

/** "67%" ou "—". Arredondado para inteiro: a amostra de um evento não sustenta décimos. */
export function formatRate(rate: number | null): string {
  if (rate === null || !Number.isFinite(rate)) return '—';
  return `${Math.round(rate * 100)}%`;
}

/**
 * Amostra mínima para o diagnóstico. Com 2 pessoas, "metade não concluiu" é uma
 * pessoa — o aviso viraria ruído e ensinaria a ignorá-lo.
 */
export const FUNNEL_MIN_SAMPLE = 5;

export type FunnelBottleneck = 'COMPLETION' | 'CLAIM';

/**
 * Onde a jornada trava, com a ação que resolve. A ordem importa: se poucos
 * concluem, o resgate baixo é consequência — o primeiro degrau é o que se ajusta.
 */
export function funnelBottleneck(
  counts: MissionFunnelCounts,
  options: { autoClaim: boolean },
): { kind: FunnelBottleneck; message: string } | null {
  const rates = funnelRates(counts);

  if (counts.started >= FUNNEL_MIN_SAMPLE && rates.completionRate !== null && rates.completionRate < 0.2) {
    return {
      kind: 'COMPLETION',
      message: 'Poucos concluem o que começaram: a meta pode estar alta para a duração do evento.',
    };
  }

  /** Com resgate automático, "concluiu e não resgatou" é falha de entrega, não de percepção. */
  if (
    !options.autoClaim &&
    counts.completed >= FUNNEL_MIN_SAMPLE &&
    rates.claimRate !== null &&
    rates.claimRate < 0.5
  ) {
    return {
      kind: 'CLAIM',
      message: 'Muitos concluem e não resgatam: a recompensa não está sendo vista. Considere o resgate automático.',
    };
  }

  return null;
}

/** Falta exatamente um passo, na janela corrente, numa missão ainda aberta. */
export function isOneActionAway(row: { status: string; progress: number; target: number }): boolean {
  return row.status === 'IN_PROGRESS' && row.target > 1 && row.target - row.progress === 1;
}

/** "3 pessoas a uma ação de concluir" — `null` sem ninguém. */
export function oneActionAwayLabel(count: number): string | null {
  if (count <= 0) return null;
  return `${pluralPt(count, 'pessoa', 'pessoas')} a uma ação de concluir`;
}

// ───────────────────────────────────────────────────────────────────────────────
//  Cartas mais e menos obtidas
// ───────────────────────────────────────────────────────────────────────────────
export interface CardOwnership {
  id: string;
  name: string;
  owners: number;
}

/**
 * As mais obtidas (com dono) e as menos obtidas, SEM repetir carta nas duas listas —
 * com 4 cartas e limite 5, a mesma carta seria "a mais" e "a menos" ao mesmo tempo.
 * A lista das menos começa pelas que ninguém tem: é a pergunta que o organizador
 * faz ("tem carta que ninguém consegue?"). Empate desempata pelo nome, para a
 * ordem não mudar entre recarregamentos.
 */
export function rankCardOwnership(
  cards: readonly CardOwnership[],
  limit = 5,
): { most: CardOwnership[]; least: CardOwnership[] } {
  const byName = (a: CardOwnership, b: CardOwnership) => a.name.localeCompare(b.name, 'pt-BR');
  const most = cards
    .filter((card) => card.owners > 0)
    .slice().sort((a, b) => b.owners - a.owners || byName(a, b))
    .slice(0, limit);
  const taken = new Set(most.map((card) => card.id));
  const least = cards
    .filter((card) => !taken.has(card.id))
    .slice().sort((a, b) => a.owners - b.owners || byName(a, b))
    .slice(0, limit);
  return { most, least };
}
