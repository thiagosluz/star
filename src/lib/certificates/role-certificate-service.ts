/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  APLICAÇÃO — Emissão em Lote para Equipe e Papéis Acadêmicos sem Check-in
 *  (FASE 150 · ADR-549)
 *
 *  Consulta os 4 grupos de papéis de um evento numa única transação `withTenant`:
 *    • `ORGANIZER` — membros de equipes ativas (`event_team_members`) ∪ papéis
 *                    operacionais no escopo `EVENT` (`ORGANIZER`, `STAFF`,
 *                    `CHAIR`, `FINANCE`);
 *    • `SPEAKER`   — palestrantes vinculados às atividades do evento (`userId != null`);
 *    • `REVIEWER`  — revisores com ao menos 1 parecer submetido no evento;
 *    • `AUTHOR`    — autores/coautores com ao menos 1 trabalho aceito no evento.
 *
 *  A emissão delega cada documento para `issueCertificate(..., roleWorkloadOverride)`
 *  para reutilizar 100% do pipeline canônico (snapshot, HMAC-SHA256, modelo
 *  visual, fila BullMQ/inline, notificação e gamificação).
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { withTenant } from '@/lib/db/tenant-client';
import { errorMessage } from '@/lib/db/prisma-errors';
import { logger } from '@/lib/observability/logger';
import {
  ROLE_CERTIFICATE_CATALOG,
  ROLE_CERTIFICATE_KINDS,
  buildRoleGroupSummary,
  buildRoleWorkload,
  type RoleCertificateGroupSummary,
  type RoleCertificateKind,
} from '@/domain/certificates/role-certificate-rules';
import { computeSpeakerWorkload } from '@/domain/speakers/speaker-rules';
import type { WorkloadBreakdownEntry, WorkloadResult } from '@/domain/certificates/certificate-rules';
import { issueCertificate } from '@/lib/certificates/certificate-service';

export interface EventRoleCertificateOverview {
  groups: RoleCertificateGroupSummary[];
}

export type RoleCertificateOverviewResult =
  | { ok: true; overview: EventRoleCertificateOverview }
  | { ok: false; code: 'INTERNAL'; message: string };

export async function loadEventRoleCertificateOverview(input: {
  tenantId: string;
  eventId: string;
}): Promise<RoleCertificateOverviewResult> {
  try {
    return await withTenant(input.tenantId, async (tx) => {
      const [teamMembers, eventRoles, speakers, reviews, authors, issuedCertificates] =
        await Promise.all([
          tx.eventTeamMember.findMany({
            where: { tenantId: input.tenantId, team: { eventId: input.eventId, isActive: true } },
            select: { userId: true, user: { select: { name: true } } },
          }),
          tx.roleAssignment.findMany({
            where: {
              tenantId: input.tenantId,
              scope: 'EVENT',
              eventId: input.eventId,
              revokedAt: null,
              role: { in: ['ORGANIZER', 'STAFF', 'CHAIR', 'FINANCE'] },
            },
            select: { userId: true, user: { select: { name: true } } },
          }),
          tx.activitySpeaker.findMany({
            where: {
              tenantId: input.tenantId,
              activity: { eventId: input.eventId, deletedAt: null },
              userId: { not: null },
            },
            select: { userId: true, user: { select: { name: true } } },
          }),
          tx.review.findMany({
            where: {
              tenantId: input.tenantId,
              submission: { eventId: input.eventId },
              submittedAt: { not: null },
            },
            select: { reviewerId: true, reviewer: { select: { name: true } } },
          }),
          tx.submissionAuthor.findMany({
            where: {
              tenantId: input.tenantId,
              userId: { not: null },
              submission: { eventId: input.eventId, status: 'ACCEPTED', deletedAt: null },
            },
            select: { userId: true, user: { select: { name: true } } },
          }),
          tx.certificate.findMany({
            where: {
              tenantId: input.tenantId,
              eventId: input.eventId,
              kind: { in: [...ROLE_CERTIFICATE_KINDS] },
              status: { not: 'REVOKED' },
            },
            select: { userId: true, kind: true },
          }),
        ]);

      const issuedByKind = new Map<RoleCertificateKind, Set<string>>();
      for (const kind of ROLE_CERTIFICATE_KINDS) {
        issuedByKind.set(kind, new Set<string>());
      }
      for (const cert of issuedCertificates) {
        const set = issuedByKind.get(cert.kind as RoleCertificateKind);
        if (set) set.add(cert.userId);
      }

      const organizerCandidates = [
        ...teamMembers.map((row) => ({ userId: row.userId, name: row.user.name })),
        ...eventRoles.map((row) => ({ userId: row.userId, name: row.user.name })),
      ];

      const speakerCandidates = speakers
        .filter((row): row is typeof row & { userId: string } => Boolean(row.userId))
        .map((row) => ({ userId: row.userId, name: row.user?.name ?? 'Palestrante' }));

      const reviewerCandidates = reviews.map((row) => ({
        userId: row.reviewerId,
        name: row.reviewer.name,
      }));

      const authorCandidates = authors
        .filter((row): row is typeof row & { userId: string } => Boolean(row.userId))
        .map((row) => ({ userId: row.userId, name: row.user?.name ?? 'Autor' }));

      const groups: RoleCertificateGroupSummary[] = [
        buildRoleGroupSummary({
          kind: 'ORGANIZER',
          candidates: organizerCandidates,
          issuedUserIds: issuedByKind.get('ORGANIZER')!,
        }),
        buildRoleGroupSummary({
          kind: 'SPEAKER',
          candidates: speakerCandidates,
          issuedUserIds: issuedByKind.get('SPEAKER')!,
        }),
        buildRoleGroupSummary({
          kind: 'REVIEWER',
          candidates: reviewerCandidates,
          issuedUserIds: issuedByKind.get('REVIEWER')!,
        }),
        buildRoleGroupSummary({
          kind: 'AUTHOR',
          candidates: authorCandidates,
          issuedUserIds: issuedByKind.get('AUTHOR')!,
        }),
      ];

      return { ok: true as const, overview: { groups } };
    });
  } catch (error) {
    logger.error(`[certificates] falha ao carregar papéis do evento: ${errorMessage(error)}`);
    return {
      ok: false as const,
      code: 'INTERNAL' as const,
      message: 'Não foi possível carregar os papéis elegíveis deste evento agora.',
    };
  }
}

export type RoleBatchIssueResult =
  | {
      ok: true;
      kind: RoleCertificateKind;
      totalCandidates: number;
      requested: number;
      alreadyExisted: number;
      generated: number;
      workloadMinutes: number;
    }
  | {
      ok: false;
      code: 'SIGNING_NOT_CONFIGURED' | 'NO_CANDIDATES' | 'INTERNAL';
      message: string;
    };

export async function issueEventRoleCertificatesBatch(input: {
  tenantId: string;
  eventId: string;
  kind: RoleCertificateKind;
  workloadMinutes: number;
  actorId: string;
  now?: Date;
}): Promise<RoleBatchIssueResult> {
  try {
    const now = input.now ?? new Date();

    const { candidateIds, speakerWorkloads } = await withTenant(input.tenantId, async (tx) => {
      const ids = new Set<string>();
      const speakerMap = new Map<string, WorkloadResult>();

      if (input.kind === 'ORGANIZER') {
        const [teamMembers, eventRoles] = await Promise.all([
          tx.eventTeamMember.findMany({
            where: { tenantId: input.tenantId, team: { eventId: input.eventId, isActive: true } },
            select: { userId: true },
          }),
          tx.roleAssignment.findMany({
            where: {
              tenantId: input.tenantId,
              scope: 'EVENT',
              eventId: input.eventId,
              revokedAt: null,
              role: { in: ['ORGANIZER', 'STAFF', 'CHAIR', 'FINANCE'] },
            },
            select: { userId: true },
          }),
        ]);

        for (const row of teamMembers) ids.add(row.userId);
        for (const row of eventRoles) ids.add(row.userId);
      } else if (input.kind === 'SPEAKER') {
        const links = await tx.activitySpeaker.findMany({
          where: {
            tenantId: input.tenantId,
            activity: { eventId: input.eventId, deletedAt: null },
            userId: { not: null },
          },
          select: {
            userId: true,
            activityId: true,
            workloadMinutes: true,
            activity: {
              select: {
                title: true,
                workloadMinutes: true,
                status: true,
                startsAt: true,
                endsAt: true,
              },
            },
          },
        });

        const byUser = new Map<string, typeof links>();
        for (const link of links) {
          if (!link.userId) continue;
          ids.add(link.userId);
          const list = byUser.get(link.userId) ?? [];
          list.push(link);
          byUser.set(link.userId, list);
        }

        for (const [userId, userLinks] of byUser) {
          const computed = computeSpeakerWorkload(
            userLinks.map((link) => ({
              activityId: link.activityId,
              activityTitle: link.activity?.title ?? 'Atividade',
              activityStatus: link.activity?.status ?? 'DRAFT',
              startsAt: link.activity?.startsAt ?? now,
              endsAt: link.activity?.endsAt ?? now,
              activityWorkloadMinutes: link.activity?.workloadMinutes ?? 0,
              declaredWorkloadMinutes: link.workloadMinutes ?? null,
            })),
            now,
          );

          const entries: WorkloadBreakdownEntry[] = computed.entries.map((entry) => ({
            activityId: entry.activityId,
            title: entry.activityTitle,
            type: null,
            minutesAttended: entry.minutes,
            workloadMinutes: entry.minutes,
            countedMinutes: entry.minutes,
            counted: entry.counted,
            reason: entry.reason,
          }));

          speakerMap.set(userId, {
            totalMinutes: computed.totalMinutes,
            entries,
            countedActivities: computed.countedActivities,
            declaredMinutes: entries.reduce((sum, entry) => sum + entry.workloadMinutes, 0),
          });
        }
      } else if (input.kind === 'REVIEWER') {
        const reviews = await tx.review.findMany({
          where: {
            tenantId: input.tenantId,
            submission: { eventId: input.eventId },
            submittedAt: { not: null },
          },
          select: { reviewerId: true },
          distinct: ['reviewerId'],
        });
        for (const row of reviews) ids.add(row.reviewerId);
      } else if (input.kind === 'AUTHOR') {
        const authors = await tx.submissionAuthor.findMany({
          where: {
            tenantId: input.tenantId,
            userId: { not: null },
            submission: { eventId: input.eventId, status: 'ACCEPTED', deletedAt: null },
          },
          select: { userId: true },
          distinct: ['userId'],
        });
        for (const row of authors) {
          if (row.userId) ids.add(row.userId);
        }
      }

      return { candidateIds: [...ids], speakerWorkloads: speakerMap };
    });

    if (candidateIds.length === 0) {
      const meta = ROLE_CERTIFICATE_CATALOG[input.kind];
      return {
        ok: false as const,
        code: 'NO_CANDIDATES' as const,
        message: `Nenhuma pessoa elegível encontrada para ${meta.title.toLowerCase()} neste evento.`,
      };
    }

    const meta = ROLE_CERTIFICATE_CATALOG[input.kind];
    let requested = 0;
    let alreadyExisted = 0;
    let generated = 0;

    for (const userId of candidateIds) {
      const workload = buildRoleWorkload({
        kind: input.kind,
        declaredMinutes: input.workloadMinutes,
        speakerWorkload: speakerWorkloads.get(userId) ?? null,
      });

      const issued = await issueCertificate({
        tenantId: input.tenantId,
        eventId: input.eventId,
        userId,
        kind: input.kind,
        actorId: input.actorId,
        now,
        roleWorkloadOverride: {
          workload,
          reason: meta.entryReason,
        },
      });

      if (!issued.ok) {
        if (issued.code === 'SIGNING_NOT_CONFIGURED') {
          return {
            ok: false as const,
            code: 'SIGNING_NOT_CONFIGURED' as const,
            message: issued.message,
          };
        }
        continue;
      }

      if (issued.existing) {
        alreadyExisted += 1;
      } else {
        requested += 1;
      }
      if (issued.generated) generated += 1;
    }

    return {
      ok: true as const,
      kind: input.kind,
      totalCandidates: candidateIds.length,
      requested,
      alreadyExisted,
      generated,
      workloadMinutes: input.workloadMinutes,
    };
  } catch (error) {
    logger.error(`[certificates] falha na emissão em lote por papel: ${errorMessage(error)}`);
    return {
      ok: false as const,
      code: 'INTERNAL' as const,
      message: 'Não foi possível emitir os certificados deste papel agora.',
    };
  }
}
