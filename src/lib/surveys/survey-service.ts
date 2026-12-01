/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  APLICAÇÃO — Pesquisa de Satisfação Pós-Evento (FASE 153 · ADR-555 / ADR-556)
 *
 *  • `getEventSurveyForAdmin`: lê em 1 transação `withTenant` a pesquisa do
 *    evento (ou gera o rascunho pré-preenchido com o template pós-evento),
 *    métricas resumidas de NPS/avaliação e total de inscritos elegíveis;
 *  • `saveEventSurvey`: grava configuração, status (`DRAFT`/`OPEN`/`CLOSED`),
 *    anonimato, política de certificado, XP e perguntas com auditoria;
 *  • `getEventSurveyForParticipant`: carrega a pesquisa para o participante,
 *    conferindo vínculo de inscrição e se já respondeu;
 *  • `submitEventSurveyResponse`: registra a resposta (idempotente via
 *    `UNIQUE(surveyId, userId)`) e credita XP opcional em falha-aberta;
 *  • `getEventSurveyGatesForUser`: devolve o estado das pesquisas abertas para
 *    a tela `/certificados` e `/minhas-inscricoes`.
 * ═══════════════════════════════════════════════════════════════════════════════
 */

import { randomUUID } from 'node:crypto';

import { withTenant } from '@/lib/db/tenant-client';
import { recordAudit } from '@/lib/admin/audit';
import { errorMessage, isUniqueViolation } from '@/lib/db/prisma-errors';
import { logger } from '@/lib/observability/logger';
import { awardForEvent } from '@/lib/gamification/reward-engine';
import {
  clampSurveyXpReward,
  computeSurveyMetrics,
  defaultSurveyQuestions,
  isSurveyCertificateGate,
  isSurveyStatus,
  sanitizeSurveyQuestions,
  type SurveyCertificateGate,
  type SurveyMetricsSummary,
  type SurveyQuestion,
  type SurveyStatus,
} from '@/domain/surveys/survey-rules';
import {
  buildSurveyResponsesCsv,
  computeSurveyAnalytics,
  type SurveyAnalyticsReport,
  type SurveyResponseFact,
} from '@/domain/surveys/survey-analytics-rules';
import { renderSurveyReportPdf } from '@/lib/surveys/survey-report-pdf';

export interface EventSurveyRecord {
  id: string | null;
  isPersisted: boolean;
  title: string;
  description: string;
  status: SurveyStatus;
  anonymousResponses: boolean;
  certificateGate: SurveyCertificateGate;
  xpReward: number;
  questions: SurveyQuestion[];
  openedAtIso: string | null;
  closedAtIso: string | null;
}

export interface EventSurveyAdminData {
  event: {
    id: string;
    slug: string;
    title: string;
  };
  tenantName: string;
  survey: EventSurveyRecord;
  metrics: SurveyMetricsSummary;
  analytics: SurveyAnalyticsReport;
}

export async function getEventSurveyForAdmin(
  tenantId: string,
  eventId: string,
): Promise<EventSurveyAdminData | null> {
  return withTenant(tenantId, async (tx) => {
    const [event, tenant, existing, eligibleCount] = await Promise.all([
      tx.event.findFirst({
        where: { id: eventId, tenantId, deletedAt: null },
        select: { id: true, slug: true, title: true },
      }),
      tx.tenant.findUnique({
        where: { id: tenantId },
        select: { name: true },
      }),
      tx.eventSurvey.findFirst({
        where: { tenantId, eventId },
      }),
      tx.registration.count({
        where: {
          tenantId,
          eventId,
          activityId: null,
          deletedAt: null,
          status: { in: ['CONFIRMED', 'PENDING'] },
        },
      }),
    ]);

    if (!event) return null;

    const anonymousResponses = existing ? existing.anonymousResponses : true;
    const rawResponses = existing
      ? await tx.eventSurveyResponse.findMany({
          where: { tenantId, surveyId: existing.id },
          orderBy: { submittedAt: 'desc' },
          select: {
            id: true,
            npsScore: true,
            overallRating: true,
            answers: true,
            highlightsText: true,
            improvementsText: true,
            isAnonymous: true,
            submittedAt: true,
            ...(anonymousResponses
              ? {}
              : { user: { select: { name: true, email: true } } }),
          },
        })
      : [];

    const responseFacts: SurveyResponseFact[] = rawResponses.map((row) => {
      const userObj =
        !anonymousResponses && 'user' in row && row.user
          ? (row.user as { name: string | null; email: string | null })
          : null;
      return {
        id: row.id,
        npsScore: row.npsScore,
        overallRating: row.overallRating,
        answers: row.answers,
        highlightsText: row.highlightsText,
        improvementsText: row.improvementsText,
        isAnonymous: row.isAnonymous,
        submittedAtIso: row.submittedAt.toISOString(),
        respondentName: anonymousResponses ? null : (userObj?.name ?? null),
        respondentEmail: anonymousResponses ? null : (userObj?.email ?? null),
      };
    });

    const survey: EventSurveyRecord = existing
      ? {
          id: existing.id,
          isPersisted: true,
          title: existing.title,
          description: existing.description ?? '',
          status: isSurveyStatus(existing.status) ? existing.status : 'DRAFT',
          anonymousResponses: existing.anonymousResponses,
          certificateGate: isSurveyCertificateGate(existing.certificateGate)
            ? existing.certificateGate
            : 'SOFT_PROMPT',
          xpReward: existing.xpReward,
          questions: sanitizeSurveyQuestions(existing.questions),
          openedAtIso: existing.openedAt?.toISOString() ?? null,
          closedAtIso: existing.closedAt?.toISOString() ?? null,
        }
      : {
          id: null,
          isPersisted: false,
          title: `Pesquisa de satisfação — ${event.title}`,
          description:
            'Sua opinião ajuda nossa equipe a melhorar as próximas edições. Leva menos de 1 minuto.',
          status: 'DRAFT',
          anonymousResponses: true,
          certificateGate: 'SOFT_PROMPT',
          xpReward: 50,
          questions: defaultSurveyQuestions(),
          openedAtIso: null,
          closedAtIso: null,
        };

    const analytics = computeSurveyAnalytics({
      questions: survey.questions,
      responses: responseFacts,
      eligibleCount,
      anonymousResponses: survey.anonymousResponses,
    });

    return {
      event,
      tenantName: tenant?.name ?? 'Instituição',
      survey,
      metrics: computeSurveyMetrics(responseFacts, eligibleCount),
      analytics,
    };
  });
}

export type SaveEventSurveyResult =
  | { ok: true; surveyId: string; eventSlug: string; status: SurveyStatus }
  | { ok: false; code: 'NOT_FOUND' | 'INTERNAL'; message: string };

export async function saveEventSurvey(input: {
  tenantId: string;
  eventId: string;
  actorId: string;
  title: string;
  description: string;
  status: SurveyStatus;
  anonymousResponses: boolean;
  certificateGate: SurveyCertificateGate;
  xpReward: number;
  questions: SurveyQuestion[];
}): Promise<SaveEventSurveyResult> {
  try {
    return await withTenant(input.tenantId, async (tx) => {
      const event = await tx.event.findFirst({
        where: { id: input.eventId, tenantId: input.tenantId, deletedAt: null },
        select: { id: true, slug: true, title: true },
      });

      if (!event) {
        return { ok: false as const, code: 'NOT_FOUND' as const, message: 'Evento não encontrado.' };
      }

      const existing = await tx.eventSurvey.findFirst({
        where: { tenantId: input.tenantId, eventId: input.eventId },
        select: { id: true, status: true, openedAt: true, closedAt: true },
      });

      const now = new Date();
      const safeTitle = input.title.trim().slice(0, 200) || `Pesquisa — ${event.title}`;
      const safeDescription = input.description.trim().slice(0, 2000) || null;
      const safeXp = clampSurveyXpReward(input.xpReward);
      const safeQuestions = sanitizeSurveyQuestions(input.questions);

      const openedAt =
        input.status === 'OPEN' ? (existing?.openedAt ?? now) : (existing?.openedAt ?? null);
      const closedAt = input.status === 'CLOSED' ? (existing?.closedAt ?? now) : null;

      let surveyId: string;
      if (existing) {
        surveyId = existing.id;
        await tx.eventSurvey.update({
          where: { id: existing.id },
          data: {
            title: safeTitle,
            description: safeDescription,
            status: input.status,
            anonymousResponses: input.anonymousResponses,
            certificateGate: input.certificateGate,
            xpReward: safeXp,
            questions: safeQuestions as unknown as object,
            openedAt,
            closedAt,
          },
        });
      } else {
        surveyId = randomUUID();
        await tx.eventSurvey.create({
          data: {
            id: surveyId,
            tenantId: input.tenantId,
            eventId: input.eventId,
            title: safeTitle,
            description: safeDescription,
            status: input.status,
            anonymousResponses: input.anonymousResponses,
            certificateGate: input.certificateGate,
            xpReward: safeXp,
            questions: safeQuestions as unknown as object,
            openedAt,
            closedAt,
          },
        });
      }

      await recordAudit(
        {
          tenantId: input.tenantId,
          userId: input.actorId,
          action: existing ? 'UPDATE' : 'CREATE',
          entityType: 'event_survey',
          entityId: surveyId,
          changes: {
            status: { from: existing?.status ?? null, to: input.status },
            certificateGate: { from: null, to: input.certificateGate },
            xpReward: { from: null, to: safeXp },
          },
        },
        tx,
      );

      return { ok: true as const, surveyId, eventSlug: event.slug, status: input.status };
    });
  } catch (error) {
    logger.error(`[surveys] falha ao salvar pesquisa de satisfação: ${errorMessage(error)}`);
    return {
      ok: false as const,
      code: 'INTERNAL' as const,
      message: 'Não foi possível salvar a pesquisa agora.',
    };
  }
}

export interface ParticipantSurveyView {
  tenantName: string;
  event: { id: string; slug: string; title: string };
  survey: EventSurveyRecord;
  isEligible: boolean;
  alreadyResponded: boolean;
  respondedAtIso: string | null;
}

export async function getEventSurveyForParticipant(input: {
  tenantId: string;
  eventSlug: string;
  userId: string | null;
}): Promise<ParticipantSurveyView | null> {
  return withTenant(input.tenantId, async (tx) => {
    const [event, tenant] = await Promise.all([
      tx.event.findFirst({
        where: { tenantId: input.tenantId, slug: input.eventSlug, deletedAt: null },
        select: { id: true, slug: true, title: true },
      }),
      tx.tenant.findUnique({
        where: { id: input.tenantId },
        select: { name: true },
      }),
    ]);

    if (!event) return null;

    const existing = await tx.eventSurvey.findFirst({
      where: { tenantId: input.tenantId, eventId: event.id },
    });

    if (!existing || existing.status === 'DRAFT') return null;

    let isEligible = false;
    let alreadyResponded = false;
    let respondedAtIso: string | null = null;

    if (input.userId) {
      const [registration, response] = await Promise.all([
        tx.registration.findFirst({
          where: {
            tenantId: input.tenantId,
            eventId: event.id,
            userId: input.userId,
            deletedAt: null,
            status: { in: ['CONFIRMED', 'PENDING'] },
          },
          select: { id: true },
        }),
        tx.eventSurveyResponse.findUnique({
          where: { surveyId_userId: { surveyId: existing.id, userId: input.userId } },
          select: { submittedAt: true },
        }),
      ]);

      isEligible = Boolean(registration);
      alreadyResponded = Boolean(response);
      respondedAtIso = response?.submittedAt.toISOString() ?? null;
    }

    return {
      tenantName: tenant?.name ?? 'Instituição',
      event,
      survey: {
        id: existing.id,
        isPersisted: true,
        title: existing.title,
        description: existing.description ?? '',
        status: isSurveyStatus(existing.status) ? existing.status : 'CLOSED',
        anonymousResponses: existing.anonymousResponses,
        certificateGate: isSurveyCertificateGate(existing.certificateGate)
          ? existing.certificateGate
          : 'SOFT_PROMPT',
        xpReward: existing.xpReward,
        questions: sanitizeSurveyQuestions(existing.questions),
        openedAtIso: existing.openedAt?.toISOString() ?? null,
        closedAtIso: existing.closedAt?.toISOString() ?? null,
      },
      isEligible,
      alreadyResponded,
      respondedAtIso,
    };
  });
}

export type SubmitSurveyResponseResult =
  | { ok: true; responseId: string; xpAwarded: number }
  | {
      ok: false;
      code: 'NOT_FOUND' | 'CLOSED' | 'NOT_ELIGIBLE' | 'ALREADY_RESPONDED' | 'INTERNAL';
      message: string;
    };

export async function submitEventSurveyResponse(input: {
  tenantId: string;
  eventSlug: string;
  userId: string;
  npsScore: number;
  overallRating: number;
  answers: Record<string, number | string | string[]>;
  highlightsText?: string;
  improvementsText?: string;
}): Promise<SubmitSurveyResponseResult> {
  try {
    const saved = await withTenant(input.tenantId, async (tx) => {
      const event = await tx.event.findFirst({
        where: { tenantId: input.tenantId, slug: input.eventSlug, deletedAt: null },
        select: { id: true, title: true },
      });

      if (!event) {
        return { ok: false as const, code: 'NOT_FOUND' as const, message: 'Evento não encontrado.' };
      }

      const survey = await tx.eventSurvey.findFirst({
        where: { tenantId: input.tenantId, eventId: event.id },
      });

      if (!survey || survey.status === 'DRAFT') {
        return {
          ok: false as const,
          code: 'NOT_FOUND' as const,
          message: 'Pesquisa de satisfação não encontrada.',
        };
      }

      if (survey.status !== 'OPEN') {
        return {
          ok: false as const,
          code: 'CLOSED' as const,
          message: 'Esta pesquisa de satisfação já foi encerrada.',
        };
      }

      const registration = await tx.registration.findFirst({
        where: {
          tenantId: input.tenantId,
          eventId: event.id,
          userId: input.userId,
          deletedAt: null,
          status: { in: ['CONFIRMED', 'PENDING'] },
        },
        select: { id: true },
      });

      if (!registration) {
        return {
          ok: false as const,
          code: 'NOT_ELIGIBLE' as const,
          message: 'Apenas participantes inscritos neste evento podem responder à pesquisa.',
        };
      }

      const existing = await tx.eventSurveyResponse.findUnique({
        where: { surveyId_userId: { surveyId: survey.id, userId: input.userId } },
        select: { id: true },
      });

      if (existing) {
        return {
          ok: false as const,
          code: 'ALREADY_RESPONDED' as const,
          message: 'Você já respondeu à pesquisa deste evento. Obrigado pela participação!',
        };
      }

      const responseId = randomUUID();
      await tx.eventSurveyResponse.create({
        data: {
          id: responseId,
          tenantId: input.tenantId,
          eventId: event.id,
          surveyId: survey.id,
          userId: input.userId,
          npsScore: Math.min(10, Math.max(0, Math.round(input.npsScore))),
          overallRating: Math.min(5, Math.max(1, Math.round(input.overallRating))),
          answers: input.answers as unknown as object,
          highlightsText: input.highlightsText?.trim().slice(0, 2000) || null,
          improvementsText: input.improvementsText?.trim().slice(0, 2000) || null,
          isAnonymous: survey.anonymousResponses,
        },
      });

      return {
        ok: true as const,
        responseId,
        surveyId: survey.id,
        eventId: event.id,
        eventTitle: event.title,
        xpReward: survey.xpReward,
      };
    });

    if (!saved.ok) return saved;

    // Gamificação em falha-aberta (invariante nº 8: recompensa nunca derruba o fluxo principal)
    let xpAwarded = 0;
    if (saved.xpReward > 0) {
      try {
        const reward = await awardForEvent({
          tenantId: input.tenantId,
          userId: input.userId,
          source: 'BONUS',
          amount: saved.xpReward,
          idempotencyKey: `survey:${input.tenantId}:${saved.surveyId}:${input.userId}`,
          reason: `Pesquisa de satisfação: ${saved.eventTitle}`,
          eventId: saved.eventId,
        });
        if (reward.ok && !reward.duplicate) {
          xpAwarded = reward.xpAwarded;
        }
      } catch (rewardError) {
        logger.warn(
          `[surveys] falha não-fatal ao creditar XP da pesquisa ${saved.surveyId}: ${errorMessage(rewardError)}`,
        );
      }
    }

    return { ok: true, responseId: saved.responseId, xpAwarded };
  } catch (error) {
    if (isUniqueViolation(error)) {
      return {
        ok: false,
        code: 'ALREADY_RESPONDED',
        message: 'Você já respondeu à pesquisa deste evento. Obrigado!',
      };
    }
    logger.error(`[surveys] falha ao registrar resposta: ${errorMessage(error)}`);
    return {
      ok: false,
      code: 'INTERNAL',
      message: 'Não foi possível registrar sua resposta agora. Tente novamente.',
    };
  }
}

export interface UserEventSurveyGateInfo {
  eventId: string;
  eventSlug: string;
  eventTitle: string;
  surveyTitle: string;
  surveyStatus: SurveyStatus;
  certificateGate: SurveyCertificateGate;
  xpReward: number;
  hasResponded: boolean;
}

/**
 * Carrega em 1 transação o estado das pesquisas abertas para todos os eventos
 * em que o participante tem inscrição ou certificado (usado em `/certificados`).
 */
export async function getUserEventSurveyGates(
  tenantId: string,
  userId: string,
  eventIds: readonly string[],
): Promise<Map<string, UserEventSurveyGateInfo>> {
  const uniqueIds = Array.from(new Set(eventIds.filter(Boolean)));
  const map = new Map<string, UserEventSurveyGateInfo>();
  if (uniqueIds.length === 0) return map;

  await withTenant(tenantId, async (tx) => {
    const [surveys, responses] = await Promise.all([
      tx.eventSurvey.findMany({
        where: { tenantId, eventId: { in: uniqueIds }, status: 'OPEN' },
        select: {
          id: true,
          eventId: true,
          title: true,
          status: true,
          certificateGate: true,
          xpReward: true,
          event: { select: { slug: true, title: true } },
        },
      }),
      tx.eventSurveyResponse.findMany({
        where: { tenantId, userId, eventId: { in: uniqueIds } },
        select: { eventId: true },
      }),
    ]);

    const respondedSet = new Set(responses.map((r) => r.eventId));

    for (const s of surveys) {
      map.set(s.eventId, {
        eventId: s.eventId,
        eventSlug: s.event.slug,
        eventTitle: s.event.title,
        surveyTitle: s.title,
        surveyStatus: isSurveyStatus(s.status) ? s.status : 'OPEN',
        certificateGate: isSurveyCertificateGate(s.certificateGate)
          ? s.certificateGate
          : 'SOFT_PROMPT',
        xpReward: s.xpReward,
        hasResponded: respondedSet.has(s.eventId),
      });
    }
  });

  return map;
}

// ───────────────────────────────────────────────────────────────────────────────
//  FASE 154 — Exportação CSV anonimizada e Relatório Executivo PDF
// ───────────────────────────────────────────────────────────────────────────────

export type ExportSurveyCsvResult =
  | { ok: true; csv: string; filename: string }
  | { ok: false; code: 'NOT_FOUND' | 'INTERNAL'; message: string };

export async function exportEventSurveyCsv(input: {
  tenantId: string;
  eventId: string;
  actorId: string;
}): Promise<ExportSurveyCsvResult> {
  try {
    const data = await getEventSurveyForAdmin(input.tenantId, input.eventId);
    if (!data) {
      return { ok: false, code: 'NOT_FOUND', message: 'Evento não encontrado.' };
    }

    const responses = await withTenant(input.tenantId, async (tx) => {
      if (!data.survey.id) return [] as SurveyResponseFact[];
      const rows = await tx.eventSurveyResponse.findMany({
        where: { tenantId: input.tenantId, surveyId: data.survey.id },
        orderBy: { submittedAt: 'desc' },
        select: {
          id: true,
          npsScore: true,
          overallRating: true,
          answers: true,
          highlightsText: true,
          improvementsText: true,
          isAnonymous: true,
          submittedAt: true,
          ...(data.survey.anonymousResponses
            ? {}
            : { user: { select: { name: true, email: true } } }),
        },
      });

      await recordAudit(
        {
          tenantId: input.tenantId,
          userId: input.actorId,
          action: 'EXPORT',
          entityType: 'event_survey',
          entityId: data.survey.id,
          changes: {
            format: { from: null, to: 'csv' },
            rows: { from: null, to: rows.length },
          },
        },
        tx,
      );

      return rows.map((row) => {
        const userObj =
          !data.survey.anonymousResponses && 'user' in row && row.user
            ? (row.user as { name: string | null; email: string | null })
            : null;
        return {
          id: row.id,
          npsScore: row.npsScore,
          overallRating: row.overallRating,
          answers: row.answers,
          highlightsText: row.highlightsText,
          improvementsText: row.improvementsText,
          isAnonymous: row.isAnonymous,
          submittedAtIso: row.submittedAt.toISOString(),
          respondentName: data.survey.anonymousResponses ? null : (userObj?.name ?? null),
          respondentEmail: data.survey.anonymousResponses ? null : (userObj?.email ?? null),
        };
      });
    });

    const csv = buildSurveyResponsesCsv({
      questions: data.survey.questions,
      responses,
      anonymousResponses: data.survey.anonymousResponses,
    });

    return {
      ok: true,
      csv,
      filename: `pesquisa-${data.event.slug}.csv`,
    };
  } catch (error) {
    logger.error(`[surveys] falha ao exportar CSV da pesquisa: ${errorMessage(error)}`);
    return {
      ok: false,
      code: 'INTERNAL',
      message: 'Não foi possível exportar o CSV da pesquisa agora.',
    };
  }
}

export type ExportSurveyPdfResult =
  | { ok: true; pdf: Buffer; filename: string }
  | { ok: false; code: 'NOT_FOUND' | 'INTERNAL'; message: string };

export async function exportEventSurveyReportPdf(input: {
  tenantId: string;
  eventId: string;
  actorId: string;
}): Promise<ExportSurveyPdfResult> {
  try {
    const data = await getEventSurveyForAdmin(input.tenantId, input.eventId);
    if (!data) {
      return { ok: false, code: 'NOT_FOUND', message: 'Evento não encontrado.' };
    }

    const pdf = renderSurveyReportPdf({
      tenantName: data.tenantName,
      eventTitle: data.event.title,
      surveyTitle: data.survey.title,
      report: data.analytics,
    });

    await withTenant(input.tenantId, async (tx) => {
      await recordAudit(
        {
          tenantId: input.tenantId,
          userId: input.actorId,
          action: 'EXPORT',
          entityType: 'event_survey',
          entityId: data.survey.id ?? data.event.id,
          changes: {
            format: { from: null, to: 'pdf' },
            totalResponses: { from: null, to: data.metrics.totalResponses },
          },
        },
        tx,
      );
    });

    return {
      ok: true,
      pdf,
      filename: `relatorio-satisfacao-${data.event.slug}.pdf`,
    };
  } catch (error) {
    logger.error(`[surveys] falha ao gerar PDF da pesquisa: ${errorMessage(error)}`);
    return {
      ok: false,
      code: 'INTERNAL',
      message: 'Não foi possível gerar o relatório executivo em PDF agora.',
    };
  }
}
