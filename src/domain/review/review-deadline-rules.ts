/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Quanto falta para o parecer (FASE 185 · ADR-663)
 *
 *  A fila do revisor mostrava a data ("Prazo: 18/12/26") e só gritava quando o
 *  prazo já tinha passado. Quem abre a fila quer saber o que fazer PRIMEIRO, e
 *  "18/12" obriga a fazer a conta de cabeça. Aqui a conta é feita uma vez, por DIA
 *  no fuso do evento — o mesmo relógio que o comitê usa para marcar o prazo —, e
 *  não por horas: "faltam 0 dias" às 23h é a frase que ninguém entende.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { localDayKey } from '@/domain/events/demand-rules';
import { dateTimeFormat } from '@/domain/shared/intl-format';

export type ReviewDueTone = 'overdue' | 'today' | 'soon' | 'later' | 'none';

export interface ReviewDueSummary {
  readonly tone: ReviewDueTone;
  /** "vence hoje", "faltam 3 dias", "atrasado há 2 dias" — ou null sem prazo. */
  readonly countdown: string | null;
  /** "18/12/2026" no fuso do evento — ou null sem prazo. */
  readonly dateLabel: string | null;
}

/** Até quantos dias o prazo ainda é "perto" (o tom de aviso). */
export const REVIEW_DUE_SOON_DAYS = 3;

function dayDistance(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00.000Z`) - Date.parse(`${from}T00:00:00.000Z`)) / 86_400_000);
}

/**
 * O resumo do prazo de UM parecer.
 *
 * Parecer já enviado não tem prazo a cumprir: devolve `none` — o "atrasado" que
 * ficasse na linha de um parecer entregue seria uma cobrança sem dívida.
 */
export function reviewDueSummary(input: {
  readonly dueAt: Date | null;
  readonly hasReview: boolean;
  readonly now: Date;
  readonly timeZone: string;
}): ReviewDueSummary {
  if (!input.dueAt) return { tone: 'none', countdown: null, dateLabel: null };

  const dateLabel = dateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: input.timeZone }).format(
    input.dueAt,
  );
  if (input.hasReview) return { tone: 'none', countdown: null, dateLabel };

  const days = dayDistance(localDayKey(input.now, input.timeZone), localDayKey(input.dueAt, input.timeZone));

  if (days < 0) {
    const late = -days;
    return { tone: 'overdue', countdown: late === 1 ? 'atrasado há 1 dia' : `atrasado há ${late} dias`, dateLabel };
  }
  if (days === 0) return { tone: 'today', countdown: 'vence hoje', dateLabel };
  if (days === 1) return { tone: 'soon', countdown: 'vence amanhã', dateLabel };

  return {
    tone: days <= REVIEW_DUE_SOON_DAYS ? 'soon' : 'later',
    countdown: `faltam ${days} dias`,
    dateLabel,
  };
}
