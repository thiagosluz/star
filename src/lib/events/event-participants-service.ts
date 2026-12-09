/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  APLICAÇÃO — Gestão operacional de participantes de UM evento
 *
 *  Consolida inscritos no evento (`activityId: null`), inscrições em atividades
 *  da programação, presenças (portaria + atividades), crachás, certificados,
 *  respostas do formulário dinâmico e pendências de confirmação em lote único
 *  (zero N+1) sob `readTenant`.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { readTenant } from '@/lib/db/read-batch';
import { errorMessage } from '@/lib/db/prisma-errors';
import { logger } from '@/lib/observability/logger';
import { asRecordOrNull } from '@/domain/shared/json-record';
import { maskEmail } from '@/domain/participants/participant-rules';
import { readRegistrationForm } from '@/domain/events/registration-form-spec-rules';
import { readCertificatePolicy, policyPercent } from '@/domain/certificates/certificate-policy-rules';
import { aggregateAttendanceByActivity } from '@/domain/certificates/attendance-aggregate';
import { evaluateEligibility } from '@/domain/certificates/certificate-rules';
import { computeSpeakerWorkload } from '@/domain/speakers/speaker-rules';
import {
  EVENT_PARTICIPANTS_EXPORT_MAX_ROWS,
  EVENT_PARTICIPANTS_PAGE_SIZE,
  canAdminCancelEventRegistration,
  computeParticipantFrequency,
  detectPotentialDuplicates,
  extractFormFilterFacets,
  formatFormResponseValue,
  matchesFormFilters,
  resolveActivityOnlyParticipantStatus,
  type EventParticipantCertFilter,
  type EventParticipantEnrollmentScope,
  type EventParticipantSort,
  type EventParticipantStatusFilter,
  type FormFilterFacet,
  type FrequencyTone,
} from '@/domain/events/event-participants-rules';

export interface EventParticipantActivityItem {
  registrationId: string | null;
  activityId: string;
  title: string;
  type: string;
  requiresRegistration: boolean;
  registrationStatus: string | null;
  checkedIn: boolean;
  minutesAttended: number;
  workloadMinutes: number;
}

export interface EventParticipantFormAnswer {
  key: string;
  label: string;
  value: string;
}

export interface EventParticipantRow {
  registrationId: string;
  userId: string;
  enrollmentScope: EventParticipantEnrollmentScope;
  name: string;
  /** Mascarado para exibição em lista (LGPD). Endereço completo apenas na Ficha 360 / CSV. */
  emailMasked: string;
  status: string;
  registeredAt: Date;
  waitlistPosition: number | null;
  checkedInAt: Date | null;
  badgeCode: string | null;
  credentialId: string | null;
  credentialCategory: string | null;
  attendanceCount: number;
  attendedMinutes: number;
  expectedMinutes: number;
  frequencyPercent: number | null;
  frequencyTone: FrequencyTone;
  meetsCertMinimum: boolean;
  optionalActivitiesCount: number;
  pendingActivityRegistrationsCount: number;
  pendingActivityRegistrationIds: readonly string[];
  activities: readonly EventParticipantActivityItem[];
  certificateStatus: 'ISSUED' | 'ELIGIBLE' | 'NOT_ELIGIBLE';
  certificateId: string | null;
  certificateValidationCode: string | null;
  certificateFileStatus: string | null;
  certificateIneligibleReason: string | null;
  pendingConfirmationItemsCount: number;
  accessibilityNotes: string | null;
  dietaryNotes: string | null;
  formAnswers: readonly EventParticipantFormAnswer[];
  isPotentialDuplicate: boolean;
  duplicateReason: string | null;
  canCancel: boolean;
  cancelBlockReason: string | null;
}

export interface EventParticipantsStatusCounts {
  ALL: number;
  CONFIRMED: number;
  ATTENDED: number;
  PENDING: number;
  WAITLISTED: number;
  CANCELED: number;
}

export interface EventParticipantsActivityOption {
  id: string;
  title: string;
  type: string;
  requiresRegistration: boolean;
  confirmedCount: number;
  capacity: number | null;
}

export interface EventParticipantsDataset {
  tenantName: string;
  eventId: string;
  eventSlug: string;
  eventTitle: string;
  eventStartsAt: Date;
  eventEndsAt: Date;
  eventTimezone: string;
  minAttendancePercent: number;
  totalCount: number;
  activeCount: number;
  filteredCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  duplicateCount: number;
  statusCounts: EventParticipantsStatusCounts;
  activities: readonly EventParticipantsActivityOption[];
  formFilterFacets: readonly FormFilterFacet[];
  rows: readonly EventParticipantRow[];
}

export type ListEventParticipantsOutcome =
  | { ok: true; data: EventParticipantsDataset }
  | { ok: false; code: 'NOT_FOUND' | 'INTERNAL'; message: string };

export interface ListEventParticipantsInput {
  tenantId: string;
  eventId: string;
  query?: string;
  status?: EventParticipantStatusFilter;
  activityId?: string;
  certificate?: EventParticipantCertFilter;
  onlyDuplicates?: boolean;
  onlyNeedsAttention?: boolean;
  onlyWithoutCredential?: boolean;
  formFilters?: Readonly<Record<string, string>>;
  sort?: EventParticipantSort;
  page?: number;
  pageSize?: number;
  unpaginated?: boolean;
}

export async function listEventParticipants(
  input: ListEventParticipantsInput,
): Promise<ListEventParticipantsOutcome> {
  try {
    return await readTenant(input.tenantId, async (tx) => {
      const event = await tx.event.findFirst({
        where: { id: input.eventId, tenantId: input.tenantId, deletedAt: null },
        select: {
          id: true,
          slug: true,
          title: true,
          startsAt: true,
          endsAt: true,
          timezone: true,
          settings: true,
          tenant: { select: { name: true } },
        },
      });

      if (!event) {
        return { ok: false as const, code: 'NOT_FOUND' as const, message: 'Evento não encontrado.' };
      }

      const [
        activities,
        eventRegistrations,
        activityRegistrations,
        attendances,
        credentials,
        certificates,
        speakerLinks,
        reviews,
        acceptedSubmissions,
      ] = await Promise.all([
        tx.activity.findMany({
          where: { tenantId: input.tenantId, eventId: event.id, deletedAt: null },
          orderBy: { startsAt: 'asc' },
          select: {
            id: true,
            title: true,
            type: true,
            status: true,
            startsAt: true,
            endsAt: true,
            workloadMinutes: true,
            capacity: true,
            confirmedCount: true,
            requiresRegistration: true,
          },
        }),
        tx.registration.findMany({
          where: { tenantId: input.tenantId, eventId: event.id, activityId: null, deletedAt: null },
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            userId: true,
            status: true,
            waitlistPosition: true,
            checkedInAt: true,
            createdAt: true,
            accessibilityNotes: true,
            dietaryNotes: true,
            formResponses: true,
            user: { select: { id: true, name: true, email: true } },
            confirmationItems: {
              where: { status: 'PENDING' },
              select: { id: true },
            },
          },
        }),
        tx.registration.findMany({
          where: {
            tenantId: input.tenantId,
            eventId: event.id,
            activityId: { not: null },
            deletedAt: null,
          },
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            userId: true,
            activityId: true,
            status: true,
            waitlistPosition: true,
            checkedInAt: true,
            createdAt: true,
            accessibilityNotes: true,
            dietaryNotes: true,
            formResponses: true,
            user: { select: { id: true, name: true, email: true } },
            confirmationItems: {
              where: { status: 'PENDING' },
              select: { id: true },
            },
          },
        }),
        tx.attendance.findMany({
          where: { tenantId: input.tenantId, eventId: event.id },
          select: {
            userId: true,
            activityId: true,
            minutesAttended: true,
            checkedOutAt: true,
            activity: {
              select: {
                title: true,
                type: true,
                workloadMinutes: true,
                startsAt: true,
                endsAt: true,
              },
            },
          },
        }),
        tx.eventCredential.findMany({
          where: { tenantId: input.tenantId, eventId: event.id, status: 'ACTIVE' },
          select: { id: true, userId: true, code: true, category: true },
        }),
        tx.certificate.findMany({
          where: {
            tenantId: input.tenantId,
            eventId: event.id,
            revokedAt: null,
            activityId: null,
            kind: { in: ['PARTICIPATION', 'ATTENDANCE'] },
          },
          orderBy: { issuedAt: 'desc' },
          select: {
            id: true,
            userId: true,
            kind: true,
            status: true,
            validationCode: true,
          },
        }),
        tx.activitySpeaker.findMany({
          where: { tenantId: input.tenantId, activity: { eventId: event.id } },
          select: {
            userId: true,
            activityId: true,
            workloadMinutes: true,
            activity: {
              select: { title: true, workloadMinutes: true, status: true, startsAt: true, endsAt: true },
            },
          },
        }),
        tx.review.groupBy({
          by: ['reviewerId'],
          where: {
            tenantId: input.tenantId,
            submittedAt: { not: null },
            submission: { eventId: event.id },
          },
          _count: { _all: true },
        }),
        tx.submissionAuthor.findMany({
          where: {
            tenantId: input.tenantId,
            submission: { eventId: event.id, status: 'ACCEPTED', deletedAt: null },
          },
          select: { userId: true, submissionId: true },
        }),
      ]);

      const now = new Date();
      const { policy } = readCertificatePolicy(event.settings);
      const minAttendancePercent = policyPercent(policy.minRatio);
      const formSpec = readRegistrationForm(event.settings);
      const formFieldMap = new Map(formSpec.fields.map((f) => [f.key, f]));

      const activityById = new Map(activities.map((a) => [a.id, a]));
      const activeEventActivities = activities.filter((a) => a.status !== 'CANCELED' && a.status !== 'DRAFT');
      const totalEventWorkloadMinutes = activeEventActivities.reduce(
        (sum, a) => sum + Math.max(0, a.workloadMinutes),
        0,
      );
      const openActivitiesWorkloadMinutes = activeEventActivities
        .filter((a) => !a.requiresRegistration)
        .reduce((sum, a) => sum + Math.max(0, a.workloadMinutes), 0);
      const miniCourseCount = activities.filter((a) => a.type === 'MINI_COURSE').length;
      const eventFinished = event.endsAt.getTime() <= now.getTime();

      const activeActivityRegsByUser = new Map<string, typeof activityRegistrations>();
      const allActivityRegsByUser = new Map<string, typeof activityRegistrations>();
      for (const reg of activityRegistrations) {
        const allList = allActivityRegsByUser.get(reg.userId) ?? [];
        allList.push(reg);
        allActivityRegsByUser.set(reg.userId, allList);

        if (reg.status !== 'CANCELED') {
          const activeList = activeActivityRegsByUser.get(reg.userId) ?? [];
          activeList.push(reg);
          activeActivityRegsByUser.set(reg.userId, activeList);
        }
      }

      const rawAttByUser = new Map<string, typeof attendances>();
      const rawVisitsCountByUser = new Map<string, number>();
      const rawMinutesByUserActivity = new Map<string, number>();
      const attendedActivityIdsByUser = new Map<string, Set<string>>();

      for (const att of attendances) {
        const userList = rawAttByUser.get(att.userId) ?? [];
        userList.push(att);
        rawAttByUser.set(att.userId, userList);
        rawVisitsCountByUser.set(att.userId, (rawVisitsCountByUser.get(att.userId) ?? 0) + 1);

        if (att.activityId) {
          const set = attendedActivityIdsByUser.get(att.userId) ?? new Set<string>();
          set.add(att.activityId);
          attendedActivityIdsByUser.set(att.userId, set);

          const key = `${att.userId}\u0000${att.activityId}`;
          const prev = rawMinutesByUserActivity.get(key) ?? 0;
          rawMinutesByUserActivity.set(key, prev + Math.max(0, att.minutesAttended ?? 0));
        }
      }

      const aggregatedAll = aggregateAttendanceByActivity(attendances, {
        requireCheckOut: policy.requireCheckOut,
      });
      const aggregatedByUser = new Map<string, typeof aggregatedAll>();
      for (const record of aggregatedAll) {
        const list = aggregatedByUser.get(record.userId) ?? [];
        list.push(record);
        aggregatedByUser.set(record.userId, list);
      }

      const credentialByUser = new Map(credentials.map((c) => [c.userId, c]));
      const certByUser = new Map<string, (typeof certificates)[number]>();
      for (const cert of certificates) {
        // Prefere PARTICIPATION se houver os dois, senão mantém o mais recente.
        const current = certByUser.get(cert.userId);
        if (!current || (cert.kind === 'PARTICIPATION' && current.kind !== 'PARTICIPATION')) {
          certByUser.set(cert.userId, cert);
        }
      }

      const speakerByUser = new Map<string, typeof speakerLinks>();
      for (const link of speakerLinks) {
        if (!link.userId) continue;
        const list = speakerByUser.get(link.userId) ?? [];
        list.push(link);
        speakerByUser.set(link.userId, list);
      }
      const reviewsCountByUser = new Map(reviews.map((r) => [r.reviewerId, r._count._all]));
      const acceptedSubSetByUser = new Map<string, Set<string>>();
      for (const sa of acceptedSubmissions) {
        if (!sa.userId) continue;
        const set = acceptedSubSetByUser.get(sa.userId) ?? new Set<string>();
        set.add(sa.submissionId);
        acceptedSubSetByUser.set(sa.userId, set);
      }

      const eventUserIds = new Set(eventRegistrations.map((reg) => reg.userId));
      type BaseParticipantEntry = (typeof eventRegistrations)[number] & {
        enrollmentScope: EventParticipantEnrollmentScope;
      };

      const baseParticipants: BaseParticipantEntry[] = eventRegistrations.map((reg) => ({
        ...reg,
        enrollmentScope: 'EVENT' as const,
      }));

      for (const [userId, userAllRegs] of allActivityRegsByUser) {
        if (eventUserIds.has(userId)) continue;
        const effectiveStatus = resolveActivityOnlyParticipantStatus(
          userAllRegs.map((item) => item.status),
        );
        const rep =
          userAllRegs.find((item) => item.status === effectiveStatus) ?? userAllRegs[0];
        if (!rep) continue;

        let earliestCreatedAt = rep.createdAt;
        let firstCheckedInAt = rep.checkedInAt;
        let firstAccessNotes = rep.accessibilityNotes;
        let firstDietaryNotes = rep.dietaryNotes;
        let mergedFormResponses = rep.formResponses;

        for (const item of userAllRegs) {
          if (item.createdAt < earliestCreatedAt) earliestCreatedAt = item.createdAt;
          if (!firstCheckedInAt && item.checkedInAt) firstCheckedInAt = item.checkedInAt;
          if (!firstAccessNotes && item.accessibilityNotes) firstAccessNotes = item.accessibilityNotes;
          if (!firstDietaryNotes && item.dietaryNotes) firstDietaryNotes = item.dietaryNotes;
          if (!mergedFormResponses && item.formResponses) mergedFormResponses = item.formResponses;
        }

        baseParticipants.push({
          id: rep.id,
          userId,
          status: effectiveStatus as (typeof eventRegistrations)[number]['status'],
          waitlistPosition: rep.waitlistPosition,
          checkedInAt: firstCheckedInAt,
          createdAt: earliestCreatedAt,
          accessibilityNotes: firstAccessNotes,
          dietaryNotes: firstDietaryNotes,
          formResponses: mergedFormResponses,
          user: rep.user,
          confirmationItems: [],
          enrollmentScope: 'ACTIVITY_ONLY',
        });
      }

      const duplicateInputs = baseParticipants.map((reg) => ({
        userId: reg.userId,
        name: reg.user.name,
        status: reg.status,
        formResponses: asRecordOrNull(reg.formResponses),
      }));
      const duplicates = detectPotentialDuplicates(duplicateInputs);
      const formFilterFacets = extractFormFilterFacets(
        formSpec.fields,
        baseParticipants
          .map((reg) => asRecordOrNull(reg.formResponses))
          .filter((r): r is Record<string, unknown> => r !== null),
      );

      const statusCounts: EventParticipantsStatusCounts = {
        ALL: baseParticipants.length,
        CONFIRMED: 0,
        ATTENDED: 0,
        PENDING: 0,
        WAITLISTED: 0,
        CANCELED: 0,
      };

      interface EnrichedInternal {
        row: EventParticipantRow;
        rawEmailLower: string;
        formResponsesObj: Record<string, unknown>;
        isPresent: boolean;
        hasPending: boolean;
        hasWaitlist: boolean;
      }

      const enriched: EnrichedInternal[] = baseParticipants.map((reg) => {
        const userActivityRegs = activeActivityRegsByUser.get(reg.userId) ?? [];
        const regsForItems =
          reg.enrollmentScope === 'ACTIVITY_ONLY' && reg.status === 'CANCELED'
            ? (allActivityRegsByUser.get(reg.userId) ?? [])
            : userActivityRegs;
        const userAttendances = rawAttByUser.get(reg.userId) ?? [];
        const attendanceCount = rawVisitsCountByUser.get(reg.userId) ?? 0;
        const userAgg = aggregatedByUser.get(reg.userId) ?? [];
        const cred = credentialByUser.get(reg.userId) ?? null;
        const existingCert = certByUser.get(reg.userId) ?? null;
        const formResponsesObj = asRecordOrNull(reg.formResponses) ?? {};

        const attendedMinutes = userAttendances.reduce(
          (sum, att) => sum + Math.max(0, att.minutesAttended ?? 0),
          0,
        );

        let enrolledWorkloadMinutes = 0;
        const pendingActivityRegistrationIds: string[] = [];
        let activityPendingItemsCount = 0;
        let hasPendingActivity = false;
        let hasWaitlistActivity = false;

        const seenActivityIds = new Set<string>();
        const activityItems: EventParticipantActivityItem[] = [];

        for (const aReg of regsForItems) {
          if (!aReg.activityId) continue;
          const act = activityById.get(aReg.activityId);
          if (!act) continue;
          seenActivityIds.add(act.id);

          if (aReg.status !== 'CANCELED') {
            if (aReg.status === 'PENDING') {
              hasPendingActivity = true;
              pendingActivityRegistrationIds.push(aReg.id);
            }
            if (aReg.status === 'WAITLISTED') {
              hasWaitlistActivity = true;
            }
            activityPendingItemsCount += aReg.confirmationItems.length;

            if (act.requiresRegistration && aReg.status !== 'WAITLISTED') {
              enrolledWorkloadMinutes += Math.max(0, act.workloadMinutes);
            }
          }

          const mins = rawMinutesByUserActivity.get(`${reg.userId}\u0000${act.id}`) ?? 0;
          const checkedIn =
            Boolean(aReg.checkedInAt) ||
            (attendedActivityIdsByUser.get(reg.userId)?.has(act.id) ?? false);

          activityItems.push({
            registrationId: aReg.id,
            activityId: act.id,
            title: act.title,
            type: act.type,
            requiresRegistration: act.requiresRegistration,
            registrationStatus: aReg.status,
            checkedIn,
            minutesAttended: mins,
            workloadMinutes: act.workloadMinutes,
          });
        }

        // Atividades com presença registrada mesmo sem inscrição prévia (ex.: abertas ao evento).
        for (const actId of attendedActivityIdsByUser.get(reg.userId) ?? []) {
          if (seenActivityIds.has(actId)) continue;
          const act = activityById.get(actId);
          if (!act) continue;
          seenActivityIds.add(act.id);
          const mins = rawMinutesByUserActivity.get(`${reg.userId}\u0000${act.id}`) ?? 0;
          activityItems.push({
            registrationId: null,
            activityId: act.id,
            title: act.title,
            type: act.type,
            requiresRegistration: act.requiresRegistration,
            registrationStatus: null,
            checkedIn: true,
            minutesAttended: mins,
            workloadMinutes: act.workloadMinutes,
          });
        }

        const expectedMinutes =
          openActivitiesWorkloadMinutes + enrolledWorkloadMinutes > 0
            ? openActivitiesWorkloadMinutes + enrolledWorkloadMinutes
            : totalEventWorkloadMinutes;

        const freq = computeParticipantFrequency({
          attendedMinutes,
          expectedMinutes,
          minAttendancePercent,
        });

        const userSpeakers = speakerByUser.get(reg.userId) ?? [];
        const speakerWorkloadComputed =
          userSpeakers.length > 0
            ? computeSpeakerWorkload(
                userSpeakers.map((link) => ({
                  activityId: link.activityId,
                  activityTitle: link.activity?.title ?? 'Atividade',
                  activityStatus: link.activity?.status ?? 'DRAFT',
                  startsAt: link.activity?.startsAt ?? now,
                  endsAt: link.activity?.endsAt ?? now,
                  activityWorkloadMinutes: link.activity?.workloadMinutes ?? 0,
                  declaredWorkloadMinutes: link.workloadMinutes ?? null,
                })),
                now,
              )
            : null;

        const eventCheckedIn =
          Boolean(reg.checkedInAt) ||
          reg.status === 'ATTENDED' ||
          userAttendances.some((att) => att.activityId === null);

        const eligibility = evaluateEligibility(
          {
            kind: 'PARTICIPATION',
            attendances: userAgg,
            eventCheckedIn,
            eventRegistered:
              reg.enrollmentScope === 'EVENT' &&
              (reg.status === 'CONFIRMED' || reg.status === 'ATTENDED'),
            miniCourseCount,
            isSpeaker: userSpeakers.length > 0,
            speakerWorkload: speakerWorkloadComputed
              ? {
                  totalMinutes: speakerWorkloadComputed.totalMinutes,
                  countedActivities: speakerWorkloadComputed.countedActivities,
                  declaredMinutes: speakerWorkloadComputed.entries.reduce(
                    (s, e) => s + e.minutes,
                    0,
                  ),
                  entries: speakerWorkloadComputed.entries.map((entry) => ({
                    activityId: entry.activityId,
                    title: entry.activityTitle,
                    type: null,
                    minutesAttended: entry.minutes,
                    workloadMinutes: entry.minutes,
                    countedMinutes: entry.minutes,
                    counted: entry.counted,
                    reason: entry.reason,
                  })),
                }
              : null,
            completedReviews: reviewsCountByUser.get(reg.userId) ?? 0,
            acceptedSubmissions: acceptedSubSetByUser.get(reg.userId)?.size ?? 0,
            eventFinished,
          },
          policy,
        );

        const certificateStatus: EventParticipantRow['certificateStatus'] = existingCert
          ? 'ISSUED'
          : eligibility.eligible
            ? 'ELIGIBLE'
            : 'NOT_ELIGIBLE';

        const cancelGuard = canAdminCancelEventRegistration({
          status: reg.status,
          attendanceCount,
        });

        const formAnswers: EventParticipantFormAnswer[] = [];
        const answeredKeys = new Set<string>();
        for (const field of formSpec.fields) {
          const val = formatFormResponseValue(formResponsesObj[field.key]);
          if (val !== null) {
            answeredKeys.add(field.key);
            formAnswers.push({ key: field.key, label: field.label, value: val });
          }
        }
        for (const [key, rawVal] of Object.entries(formResponsesObj)) {
          if (answeredKeys.has(key) || formFieldMap.has(key)) continue;
          const val = formatFormResponseValue(rawVal);
          if (val !== null) {
            formAnswers.push({ key, label: key, value: val });
          }
        }

        const isPresent =
          reg.status !== 'CANCELED' &&
          (reg.status === 'ATTENDED' || attendanceCount > 0 || Boolean(reg.checkedInAt));
        const hasPending = reg.status === 'PENDING' || hasPendingActivity;
        const hasWaitlist = reg.status === 'WAITLISTED' || hasWaitlistActivity;

        if (reg.status === 'CONFIRMED' || reg.status === 'ATTENDED') statusCounts.CONFIRMED += 1;
        if (isPresent) statusCounts.ATTENDED += 1;
        if (hasPending) statusCounts.PENDING += 1;
        if (hasWaitlist) statusCounts.WAITLISTED += 1;
        if (reg.status === 'CANCELED') statusCounts.CANCELED += 1;

        const row: EventParticipantRow = {
          registrationId: reg.id,
          userId: reg.userId,
          enrollmentScope: reg.enrollmentScope,
          name: reg.user.name,
          emailMasked: maskEmail(reg.user.email),
          status: reg.status,
          registeredAt: reg.createdAt,
          waitlistPosition: reg.waitlistPosition,
          checkedInAt: reg.checkedInAt,
          badgeCode: cred?.code ?? null,
          credentialId: cred?.id ?? null,
          credentialCategory: cred?.category ?? null,
          attendanceCount,
          attendedMinutes,
          expectedMinutes,
          frequencyPercent: freq.percent,
          frequencyTone: freq.tone,
          meetsCertMinimum: freq.meetsMinimum,
          optionalActivitiesCount: activityItems.filter((a) => a.requiresRegistration).length,
          pendingActivityRegistrationsCount: pendingActivityRegistrationIds.length,
          pendingActivityRegistrationIds,
          activities: activityItems,
          certificateStatus,
          certificateId: existingCert?.id ?? null,
          certificateValidationCode: existingCert?.validationCode ?? null,
          certificateFileStatus: existingCert?.status ?? null,
          certificateIneligibleReason: eligibility.eligible ? null : eligibility.reason,
          pendingConfirmationItemsCount: reg.confirmationItems.length + activityPendingItemsCount,
          accessibilityNotes: reg.accessibilityNotes ?? null,
          dietaryNotes: reg.dietaryNotes ?? null,
          formAnswers,
          isPotentialDuplicate: duplicates.duplicateUserIds.has(reg.userId),
          duplicateReason: duplicates.reasonsByUserId.get(reg.userId) ?? null,
          canCancel: cancelGuard.allowed,
          cancelBlockReason: cancelGuard.reason,
        };

        return {
          row,
          rawEmailLower: reg.user.email.toLowerCase(),
          formResponsesObj,
          isPresent,
          hasPending,
          hasWaitlist,
        };
      });

      const queryLower = (input.query ?? '').trim().toLowerCase();
      const statusFilter = input.status ?? 'ALL';
      const certFilter = input.certificate ?? 'ALL';
      const activityFilterId = input.activityId && activityById.has(input.activityId) ? input.activityId : undefined;
      const activeFormFilters = input.formFilters ?? {};

      const filtered = enriched
        .filter((item) => {
          const { row } = item;

          if (queryLower.length > 0) {
            const matchName = row.name.toLowerCase().includes(queryLower);
            const matchEmail = item.rawEmailLower.includes(queryLower);
            const matchBadge = (row.badgeCode ?? '').toLowerCase().includes(queryLower);
            if (!matchName && !matchEmail && !matchBadge) return false;
          }

          if (statusFilter === 'CONFIRMED' && row.status !== 'CONFIRMED' && row.status !== 'ATTENDED') {
            return false;
          }
          if (statusFilter === 'ATTENDED' && !item.isPresent) return false;
          if (statusFilter === 'PENDING' && !item.hasPending) return false;
          if (statusFilter === 'WAITLISTED' && !item.hasWaitlist) return false;
          if (statusFilter === 'CANCELED' && row.status !== 'CANCELED') return false;

          if (activityFilterId) {
            const matchesActivity = row.activities.some((a) => a.activityId === activityFilterId);
            if (!matchesActivity) return false;
          }

          if (certFilter !== 'ALL' && row.certificateStatus !== certFilter) {
            return false;
          }

          if (input.onlyDuplicates && !row.isPotentialDuplicate) {
            return false;
          }

          if (input.onlyNeedsAttention) {
            const needsAttention =
              row.pendingConfirmationItemsCount > 0 ||
              row.pendingActivityRegistrationsCount > 0 ||
              Boolean(row.accessibilityNotes) ||
              Boolean(row.dietaryNotes);
            if (!needsAttention) return false;
          }

          if (input.onlyWithoutCredential && row.badgeCode !== null) {
            return false;
          }

          if (!matchesFormFilters(item.formResponsesObj, activeFormFilters)) {
            return false;
          }

          return true;
        })
        .map((item) => item.row);

      const sort = input.sort ?? 'NAME_ASC';
      filtered.sort((a, b) => {
        switch (sort) {
          case 'NAME_DESC':
            return b.name.localeCompare(a.name, 'pt-BR');
          case 'REGISTERED_DESC':
            return b.registeredAt.getTime() - a.registeredAt.getTime();
          case 'REGISTERED_ASC':
            return a.registeredAt.getTime() - b.registeredAt.getTime();
          case 'FREQ_DESC':
            return (b.frequencyPercent ?? -1) - (a.frequencyPercent ?? -1) || a.name.localeCompare(b.name, 'pt-BR');
          case 'FREQ_ASC':
            return (a.frequencyPercent ?? 101) - (b.frequencyPercent ?? 101) || a.name.localeCompare(b.name, 'pt-BR');
          case 'NAME_ASC':
          default:
            return a.name.localeCompare(b.name, 'pt-BR');
        }
      });

      const filteredCount = filtered.length;
      const pageSize = input.unpaginated
        ? EVENT_PARTICIPANTS_EXPORT_MAX_ROWS
        : Math.max(1, input.pageSize ?? EVENT_PARTICIPANTS_PAGE_SIZE);
      const totalPages = Math.max(1, Math.ceil(filteredCount / pageSize));
      const page = input.unpaginated ? 1 : Math.min(totalPages, Math.max(1, input.page ?? 1));
      const slice = input.unpaginated
        ? filtered.slice(0, EVENT_PARTICIPANTS_EXPORT_MAX_ROWS)
        : filtered.slice((page - 1) * pageSize, page * pageSize);

      const activeCount = enriched.length - statusCounts.CANCELED;

      return {
        ok: true as const,
        data: {
          tenantName: event.tenant.name,
          eventId: event.id,
          eventSlug: event.slug,
          eventTitle: event.title,
          eventStartsAt: event.startsAt,
          eventEndsAt: event.endsAt,
          eventTimezone: event.timezone,
          minAttendancePercent,
          totalCount: enriched.length,
          activeCount,
          filteredCount,
          page,
          pageSize,
          totalPages,
          duplicateCount: duplicates.duplicateCount,
          statusCounts,
          activities: activities.map((a) => ({
            id: a.id,
            title: a.title,
            type: a.type,
            requiresRegistration: a.requiresRegistration,
            confirmedCount: a.confirmedCount,
            capacity: a.capacity,
          })),
          formFilterFacets,
          rows: slice,
        },
      };
    });
  } catch (error) {
    logger.error(`[event-participants] falha ao listar participantes: ${errorMessage(error)}`);
    return {
      ok: false as const,
      code: 'INTERNAL' as const,
      message: 'Não foi possível carregar os participantes deste evento.',
    };
  }
}
