/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Inscritos e lista de presença por atividade (FASE 141 · ADR-539)
 *
 *  Regras puras (sem Prisma nem Next) para:
 *    • Traduzir status de inscrição + política de confirmação em rótulo e tom;
 *    • Calcular quantos dias/horas restam para cada participante confirmar a vaga;
 *    • Agrupar contadores operacionais (confirmados, pendentes, vencidos, espera,
 *      presenças e ocupação de vagas);
 *    • Gerar nome estável de arquivo para a folha de presença em PDF (A4).
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import {
  confirmationStateOf,
  type ConfirmationPolicy,
  type ConfirmationState,
} from '@/domain/events/confirmation-rules';
import type { RegistrationStatus } from '@/domain/events/registration-rules';

export type RosterFilterStatus = 'ALL' | 'CONFIRMED' | 'PENDING' | 'WAITLISTED' | 'CANCELED';

export type RosterBadgeTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export type ConfirmationUrgency = 'NONE' | 'OK' | 'SOON' | 'EXPIRED';

export interface ConfirmationDaysRemaining {
  readonly daysLeft: number | null;
  readonly urgency: ConfirmationUrgency;
  readonly label: string;
}

export function daysRemainingToConfirm(
  dueAt: Date | null,
  now: Date,
): ConfirmationDaysRemaining {
  if (!dueAt) {
    return { daysLeft: null, urgency: 'NONE', label: '—' };
  }

  const remainingMs = dueAt.getTime() - now.getTime();
  if (remainingMs <= 0) {
    return { daysLeft: 0, urgency: 'EXPIRED', label: 'Prazo vencido' };
  }

  const totalHours = Math.floor(remainingMs / 3_600_000);
  const fullDays = Math.floor(totalHours / 24);

  if (fullDays >= 2) {
    return { daysLeft: fullDays, urgency: 'OK', label: `Faltam ${fullDays} dias` };
  }
  if (fullDays === 1) {
    return { daysLeft: 1, urgency: 'SOON', label: 'Falta 1 dia' };
  }
  if (totalHours >= 1) {
    return {
      daysLeft: 0,
      urgency: 'SOON',
      label: totalHours === 1 ? 'Vence em 1 hora' : `Vence em ${totalHours} horas`,
    };
  }

  return { daysLeft: 0, urgency: 'SOON', label: 'Vence em menos de 1 hora' };
}

export interface RosterClassificationInput {
  policy: ConfirmationPolicy;
  status: RegistrationStatus;
  dueAt: Date | null;
  cancelReason?: string | null;
  now: Date;
  activityCanceled: boolean;
}

export interface RosterClassification {
  readonly confirmationState: ConfirmationState;
  readonly filterBucket: Exclude<RosterFilterStatus, 'ALL'>;
  readonly statusLabel: string;
  readonly statusTone: RosterBadgeTone;
  readonly countdown: ConfirmationDaysRemaining;
  readonly canQuickConfirm: boolean;
}

export function classifyRosterEntry(input: RosterClassificationInput): RosterClassification {
  const confirmationState = confirmationStateOf({
    policy: input.policy,
    status: input.status,
    dueAt: input.dueAt,
    now: input.now,
    cancelReason: input.cancelReason ?? null,
  });

  if (input.status === 'WAITLISTED') {
    return {
      confirmationState,
      filterBucket: 'WAITLISTED',
      statusLabel: 'Lista de espera',
      statusTone: 'info',
      countdown: { daysLeft: null, urgency: 'NONE', label: '—' },
      canQuickConfirm: false,
    };
  }

  if (input.status === 'CANCELED') {
    const released = confirmationState === 'RELEASED';
    return {
      confirmationState,
      filterBucket: 'CANCELED',
      statusLabel: released ? 'Vaga liberada (prazo vencido)' : 'Cancelada',
      statusTone: released ? 'danger' : 'neutral',
      countdown: { daysLeft: null, urgency: 'NONE', label: '—' },
      canQuickConfirm: false,
    };
  }

  if (input.status === 'ATTENDED') {
    return {
      confirmationState,
      filterBucket: 'CONFIRMED',
      statusLabel: 'Compareceu',
      statusTone: 'success',
      countdown: { daysLeft: null, urgency: 'NONE', label: 'Confirmada' },
      canQuickConfirm: false,
    };
  }

  if (input.status === 'NO_SHOW') {
    return {
      confirmationState,
      filterBucket: 'CONFIRMED',
      statusLabel: 'Ausente',
      statusTone: 'neutral',
      countdown: { daysLeft: null, urgency: 'NONE', label: 'Confirmada' },
      canQuickConfirm: false,
    };
  }

  if (input.status === 'CONFIRMED') {
    return {
      confirmationState,
      filterBucket: 'CONFIRMED',
      statusLabel: 'Confirmada',
      statusTone: 'success',
      countdown: {
        daysLeft: null,
        urgency: 'NONE',
        label: input.policy === 'REQUIRED' ? 'Confirmada' : '—',
      },
      canQuickConfirm: false,
    };
  }

  // PENDING
  const countdown = daysRemainingToConfirm(input.dueAt, input.now);
  const expired = confirmationState === 'EXPIRED';

  return {
    confirmationState,
    filterBucket: 'PENDING',
    statusLabel: expired ? 'Prazo vencido' : 'Aguardando confirmação',
    statusTone: expired ? 'danger' : 'warning',
    countdown,
    canQuickConfirm:
      input.policy === 'REQUIRED' && !expired && !input.activityCanceled,
  };
}

export interface ActivityRosterSummary {
  readonly total: number;
  readonly confirmed: number;
  readonly pending: number;
  readonly expired: number;
  readonly waitlisted: number;
  readonly canceled: number;
  readonly attended: number;
  readonly occupiedSeats: number;
  readonly remainingSeats: number | null;
  readonly occupancyPercent: number | null;
}

export function summarizeActivityRoster(
  entries: readonly {
    filterBucket: Exclude<RosterFilterStatus, 'ALL'>;
    confirmationState: ConfirmationState;
    hasAttendance: boolean;
  }[],
  capacity: number | null,
): ActivityRosterSummary {
  let confirmed = 0;
  let pending = 0;
  let expired = 0;
  let waitlisted = 0;
  let canceled = 0;
  let attended = 0;

  for (const entry of entries) {
    if (entry.hasAttendance) attended += 1;

    switch (entry.filterBucket) {
      case 'CONFIRMED':
        confirmed += 1;
        break;
      case 'PENDING':
        pending += 1;
        if (entry.confirmationState === 'EXPIRED') expired += 1;
        break;
      case 'WAITLISTED':
        waitlisted += 1;
        break;
      case 'CANCELED':
        canceled += 1;
        break;
    }
  }

  // Vaga retida = confirmadas + pendentes (ADR-171)
  const occupiedSeats = confirmed + pending;
  const remainingSeats =
    capacity !== null && capacity > 0 ? Math.max(0, capacity - occupiedSeats) : null;
  const occupancyPercent =
    capacity !== null && capacity > 0
      ? Math.min(100, Math.round((occupiedSeats / capacity) * 100))
      : null;

  return {
    total: entries.length,
    confirmed,
    pending,
    expired,
    waitlisted,
    canceled,
    attended,
    occupiedSeats,
    remainingSeats,
    occupancyPercent,
  };
}

export function parseRosterFilterStatus(value: string | undefined): RosterFilterStatus {
  if (
    value === 'CONFIRMED' ||
    value === 'PENDING' ||
    value === 'WAITLISTED' ||
    value === 'CANCELED'
  ) {
    return value;
  }
  return 'ALL';
}

export function attendanceSheetFileName(eventSlug: string, activitySlug: string): string {
  const clean = (raw: string) =>
    raw
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'item';

  return `lista-presenca-${clean(eventSlug)}-${clean(activitySlug)}.pdf`;
}
