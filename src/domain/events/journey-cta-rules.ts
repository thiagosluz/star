/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Próximos passos e CTA consciente de inscrição (FASE 145 · ADR-544)
 *
 *  Regras puras (sem Prisma nem Next) que eliminam becos sem saída nos estados
 *  de sucesso e adaptam o CTA principal da página pública do evento quando o
 *  visitante logado já possui inscrição ativa.
 * ═══════════════════════════════════════════════════════════════════════════════
 */

export type ViewerEventRegistrationStatus = 'CONFIRMED' | 'PENDING' | 'WAITLISTED' | 'ATTENDED';

export interface EventHeroCta {
  kind: 'REGISTER' | 'REGISTERED' | 'CLOSED';
  badgeLabel: string | null;
  primaryLabel: string | null;
  primaryPath: string | null;
  secondaryLabel: string | null;
  secondaryPath: string | null;
}

/**
 * Decide o CTA principal do cabeçalho da página pública do evento.
 *
 * Quando o visitante já está inscrito (confirmado, presente, aguardando confirmação
 * ou na fila de espera), evita repetir "Inscrever-se no evento" e oferece diretamente
 * o próximo passo útil (crachá ou acompanhamento em Minhas inscrições).
 */
export function resolveEventHeroCta(input: {
  eventId: string;
  eventSlug: string;
  windowOpen: boolean;
  windowMessage: string;
  viewerStatus: ViewerEventRegistrationStatus | null;
}): EventHeroCta {
  if (input.viewerStatus === 'CONFIRMED' || input.viewerStatus === 'ATTENDED') {
    return {
      kind: 'REGISTERED',
      badgeLabel: input.viewerStatus === 'ATTENDED' ? 'Presença registrada' : 'Você já está inscrito',
      primaryLabel: 'Ver meu crachá',
      primaryPath: `/meu-cracha?evento=${input.eventId}`,
      secondaryLabel: 'Minhas inscrições',
      secondaryPath: '/minhas-inscricoes',
    };
  }

  if (input.viewerStatus === 'PENDING') {
    return {
      kind: 'REGISTERED',
      badgeLabel: 'Vaga reservada — falta confirmar',
      primaryLabel: 'Acompanhar confirmação',
      primaryPath: '/minhas-inscricoes',
      secondaryLabel: 'Minha agenda',
      secondaryPath: '/minha-agenda',
    };
  }

  if (input.viewerStatus === 'WAITLISTED') {
    return {
      kind: 'REGISTERED',
      badgeLabel: 'Você está na lista de espera',
      primaryLabel: 'Acompanhar fila',
      primaryPath: '/minhas-inscricoes',
      secondaryLabel: 'Minha agenda',
      secondaryPath: '/minha-agenda',
    };
  }

  if (input.windowOpen) {
    return {
      kind: 'REGISTER',
      badgeLabel: null,
      primaryLabel: 'Inscrever-se no evento',
      primaryPath: `/eventos/${input.eventSlug}/inscricao`,
      secondaryLabel: null,
      secondaryPath: null,
    };
  }

  return {
    kind: 'CLOSED',
    badgeLabel: input.windowMessage,
    primaryLabel: null,
    primaryPath: null,
    secondaryLabel: null,
    secondaryPath: null,
  };
}
