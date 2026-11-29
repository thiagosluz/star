/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  APLICAÇÃO — Consulta de inscritos e presenças por atividade (FASE 141)
 *
 *  Carrega, sob `withTenant`, todos os inscritos de uma atividade específica
 *  (ou os inscritos do evento quando a atividade é aberta), combinando:
 *    • Status da inscrição e classificação de confirmação (com dias restantes);
 *    • Presenças registradas especificamente nesta atividade (visitas e minutos);
 *    • E-mail mascarado na listagem (mesma política LGPD do diretório).
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { withTenant } from '@/lib/db/tenant-client';
import { maskEmail } from '@/domain/participants/participant-rules';
import {
  confirmationDeadlineLabel,
  parseConfirmationRequirements,
  type ConfirmationPolicy,
  type ConfirmationState,
} from '@/domain/events/confirmation-rules';
import {
  classifyRosterEntry,
  summarizeActivityRoster,
  type ActivityRosterSummary,
  type ConfirmationDaysRemaining,
  type RosterBadgeTone,
  type RosterFilterStatus,
} from '@/domain/events/activity-roster-rules';
import type { RegistrationStatus } from '@/domain/events/registration-rules';

export interface ActivityRosterEntry {
  readonly registrationId: string;
  readonly userId: string;
  readonly name: string;
  readonly emailMasked: string;
  readonly status: RegistrationStatus;
  readonly filterBucket: Exclude<RosterFilterStatus, 'ALL'>;
  readonly confirmationState: ConfirmationState;
  readonly statusLabel: string;
  readonly statusTone: RosterBadgeTone;
  readonly confirmationDueAt: Date | null;
  readonly deadlineLabel: string | null;
  readonly countdown: ConfirmationDaysRemaining;
  readonly canQuickConfirm: boolean;
  readonly waitlistPosition: number | null;
  readonly createdAt: Date;
  readonly confirmedAt: Date | null;
  readonly attendanceVisits: number;
  readonly attendanceMinutes: number;
  readonly hasAttendance: boolean;
}

export interface ActivityRosterView {
  readonly tenantName: string;
  readonly eventId: string;
  readonly eventSlug: string;
  readonly eventTitle: string;
  readonly eventTimezone: string;
  readonly activityId: string;
  readonly activitySlug: string;
  readonly activityTitle: string;
  readonly activityStatus: string;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly workloadMinutes: number;
  readonly roomName: string | null;
  readonly capacity: number | null;
  readonly requiresRegistration: boolean;
  readonly waitlistEnabled: boolean;
  readonly checkInEnabled: boolean;
  readonly confirmationPolicy: ConfirmationPolicy;
  readonly confirmationWindowDays: number | null;
  readonly confirmationRequirementsCount: number;
  readonly summary: ActivityRosterSummary;
  readonly entries: readonly ActivityRosterEntry[];
}

export type ActivityRosterResult =
  | { ok: true; roster: ActivityRosterView }
  | { ok: false; code: 'NOT_FOUND'; message: string };

const BUCKET_ORDER: Record<Exclude<RosterFilterStatus, 'ALL'>, number> = {
  PENDING: 0,
  CONFIRMED: 1,
  WAITLISTED: 2,
  CANCELED: 3,
};

export async function getActivityRoster(input: {
  tenantId: string;
  eventId: string;
  activityId: string;
  now?: Date;
}): Promise<ActivityRosterResult> {
  const now = input.now ?? new Date();

  const data = await withTenant(input.tenantId, async (tx) => {
    const activity = await tx.activity.findFirst({
      where: {
        id: input.activityId,
        eventId: input.eventId,
        tenantId: input.tenantId,
        deletedAt: null,
      },
      select: {
        id: true,
        slug: true,
        title: true,
        status: true,
        startsAt: true,
        endsAt: true,
        workloadMinutes: true,
        capacity: true,
        requiresRegistration: true,
        waitlistEnabled: true,
        checkInEnabled: true,
        confirmationPolicy: true,
        confirmationWindowDays: true,
        confirmationRequirements: true,
        room: { select: { name: true, capacity: true } },
        event: {
          select: {
            id: true,
            slug: true,
            title: true,
            timezone: true,
            tenant: { select: { name: true } },
          },
        },
      },
    });

    if (!activity) return null;

    const registrations = await tx.registration.findMany({
      where: activity.requiresRegistration
        ? {
            tenantId: input.tenantId,
            eventId: input.eventId,
            activityId: input.activityId,
            deletedAt: null,
          }
        : {
            tenantId: input.tenantId,
            eventId: input.eventId,
            activityId: null,
            deletedAt: null,
            status: { in: ['CONFIRMED', 'ATTENDED', 'PENDING'] },
          },
      select: {
        id: true,
        userId: true,
        status: true,
        waitlistPosition: true,
        confirmationDueAt: true,
        confirmedAt: true,
        cancelReason: true,
        createdAt: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
      orderBy: [{ createdAt: 'asc' }],
    });

    const attendances = await tx.attendance.findMany({
      where: {
        tenantId: input.tenantId,
        eventId: input.eventId,
        activityId: input.activityId,
      },
      select: {
        userId: true,
        minutesAttended: true,
      },
    });

    return { activity, registrations, attendances };
  });

  if (!data) {
    return { ok: false, code: 'NOT_FOUND', message: 'Atividade não encontrada neste evento.' };
  }

  const { activity, registrations, attendances } = data;

  const attendanceByUser = new Map<string, { visits: number; minutes: number }>();
  for (const att of attendances) {
    const current = attendanceByUser.get(att.userId) ?? { visits: 0, minutes: 0 };
    current.visits += 1;
    current.minutes += att.minutesAttended ?? 0;
    attendanceByUser.set(att.userId, current);
  }

  const policy: ConfirmationPolicy =
    activity.requiresRegistration && activity.confirmationPolicy === 'REQUIRED'
      ? 'REQUIRED'
      : 'AUTO';
  const requirements = parseConfirmationRequirements(activity.confirmationRequirements);
  const effectiveCapacity =
    activity.requiresRegistration
      ? activity.capacity ?? activity.room?.capacity ?? null
      : activity.room?.capacity ?? null;

  const entries: ActivityRosterEntry[] = registrations.map((reg) => {
    const status = reg.status as RegistrationStatus;
    const classified = classifyRosterEntry({
      policy,
      status,
      dueAt: reg.confirmationDueAt,
      cancelReason: reg.cancelReason,
      now,
      activityCanceled: activity.status === 'CANCELED',
    });

    const att = attendanceByUser.get(reg.userId);
    const visits = att?.visits ?? 0;
    const minutes = att?.minutes ?? 0;

    return {
      registrationId: reg.id,
      userId: reg.userId,
      name: reg.user.name,
      emailMasked: maskEmail(reg.user.email),
      status,
      filterBucket: classified.filterBucket,
      confirmationState: classified.confirmationState,
      statusLabel: classified.statusLabel,
      statusTone: classified.statusTone,
      confirmationDueAt: reg.confirmationDueAt,
      deadlineLabel: reg.confirmationDueAt
        ? confirmationDeadlineLabel(reg.confirmationDueAt, activity.event.timezone)
        : null,
      countdown: classified.countdown,
      canQuickConfirm: classified.canQuickConfirm,
      waitlistPosition: reg.waitlistPosition,
      createdAt: reg.createdAt,
      confirmedAt: reg.confirmedAt,
      attendanceVisits: visits,
      attendanceMinutes: minutes,
      hasAttendance: visits > 0 || status === 'ATTENDED',
    };
  });

  // Ordem operacional: pendentes (prazo mais próximo primeiro) -> confirmados (A-Z) -> espera -> cancelados
  entries.sort((a, b) => {
    const bucketDiff = BUCKET_ORDER[a.filterBucket] - BUCKET_ORDER[b.filterBucket];
    if (bucketDiff !== 0) return bucketDiff;

    if (a.filterBucket === 'PENDING' && b.filterBucket === 'PENDING') {
      const aDue = a.confirmationDueAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
      const bDue = b.confirmationDueAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
      if (aDue !== bDue) return aDue - bDue;
    }

    if (a.filterBucket === 'WAITLISTED' && b.filterBucket === 'WAITLISTED') {
      const aPos = a.waitlistPosition ?? Number.MAX_SAFE_INTEGER;
      const bPos = b.waitlistPosition ?? Number.MAX_SAFE_INTEGER;
      if (aPos !== bPos) return aPos - bPos;
    }

    return a.name.localeCompare(b.name, 'pt-BR');
  });

  const summary = summarizeActivityRoster(entries, effectiveCapacity);

  return {
    ok: true,
    roster: {
      tenantName: activity.event.tenant.name,
      eventId: activity.event.id,
      eventSlug: activity.event.slug,
      eventTitle: activity.event.title,
      eventTimezone: activity.event.timezone,
      activityId: activity.id,
      activitySlug: activity.slug,
      activityTitle: activity.title,
      activityStatus: activity.status,
      startsAt: activity.startsAt,
      endsAt: activity.endsAt,
      workloadMinutes: activity.workloadMinutes,
      roomName: activity.room?.name ?? null,
      capacity: effectiveCapacity,
      requiresRegistration: activity.requiresRegistration,
      waitlistEnabled: activity.waitlistEnabled,
      checkInEnabled: activity.checkInEnabled,
      confirmationPolicy: policy,
      confirmationWindowDays: activity.confirmationWindowDays,
      confirmationRequirementsCount: requirements.length,
      summary,
      entries,
    },
  };
}
