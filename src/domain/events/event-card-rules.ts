/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — A capa do cartão de evento que não tem capa (FASE 185 · ADR-661)
 *
 *  O cartão sem imagem mostrava um retângulo com o rótulo da categoria — e, sem
 *  categoria, a palavra "Geral", que não diz nada e parecia filtro. O espaço da
 *  capa passa a carregar o fato que a pessoa usa para escolher: QUANDO. Dia e mês
 *  grandes, no fuso da plataforma (o mesmo da data escrita logo abaixo, F182).
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { dateTimeFormat } from '@/domain/shared/intl-format';

export interface EventCoverPlaceholder {
  /** "18" */
  readonly day: string;
  /** "dez." */
  readonly month: string;
  /** "18 de dezembro" — o que o leitor de tela lê, se a capa for anunciada. */
  readonly label: string;
}

export function eventCoverPlaceholder(startsAt: Date, timeZone?: string): EventCoverPlaceholder {
  const zone = timeZone ? { timeZone } : {};
  return {
    day: dateTimeFormat('pt-BR', { day: 'numeric', ...zone }).format(startsAt),
    month: dateTimeFormat('pt-BR', { month: 'short', ...zone }).format(startsAt),
    label: dateTimeFormat('pt-BR', { day: 'numeric', month: 'long', ...zone }).format(startsAt),
  };
}
