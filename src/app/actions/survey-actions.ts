'use server';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  Server Actions — Pesquisa de Satisfação Pós-Evento (FASE 153)
 *
 *  • `saveEventSurveyAction`: configura status, anonimato, política de
 *    certificado, XP e perguntas (`PERMISSIONS.EVENT_UPDATE`).
 *  • `submitEventSurveyResponseAction`: grava a resposta do participante
 *    autenticado e revalida `/certificados` e `/pesquisa`.
 * ═══════════════════════════════════════════════════════════════════════════════
 */

import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { guardAction, type ActionGuardState } from '@/lib/auth/guard-action';
import { getAuthenticatedUser } from '@/lib/auth/session';
import { getTenantContext } from '@/lib/events/event-repository';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import {
  SURVEY_CERTIFICATE_GATES,
  SURVEY_STATUSES,
  sanitizeSurveyQuestions,
  type SurveyCertificateGate,
  type SurveyStatus,
} from '@/domain/surveys/survey-rules';
import {
  saveEventSurvey,
  submitEventSurveyResponse,
} from '@/lib/surveys/survey-service';

export type SurveyActionState = ActionGuardState;

const saveSurveySchema = z.object({
  tenantSlug: z.string().trim().min(1).max(63),
  eventId: z.string().uuid(),
  title: z.string().trim().min(3, 'Informe um título para a pesquisa.').max(200),
  description: z.string().max(2000).default(''),
  status: z.enum(SURVEY_STATUSES).default('DRAFT'),
  anonymousResponses: z.enum(['true', 'false']).default('true'),
  certificateGate: z.enum(SURVEY_CERTIFICATE_GATES).default('SOFT_PROMPT'),
  xpReward: z.coerce.number().int().min(0).max(500).default(50),
  questionsJson: z.string().min(2).max(60_000),
});

export async function saveEventSurveyAction(
  _prev: SurveyActionState | null,
  formData: FormData,
): Promise<SurveyActionState> {
  const parsed = saveSurveySchema.safeParse({
    tenantSlug: formData.get('tenantSlug'),
    eventId: formData.get('eventId'),
    title: formData.get('title'),
    description: (formData.get('description') as string) ?? '',
    status: formData.get('status') || 'DRAFT',
    anonymousResponses: formData.get('anonymousResponses') === 'false' ? 'false' : 'true',
    certificateGate: formData.get('certificateGate') || 'SOFT_PROMPT',
    xpReward: formData.get('xpReward') ?? 50,
    questionsJson: formData.get('questionsJson') || '[]',
  });

  if (!parsed.success) {
    return {
      ok: false,
      code: 'INVALID_INPUT',
      message: parsed.error.issues[0]?.message ?? 'Revise os campos da pesquisa antes de salvar.',
    };
  }

  let rawQuestions: unknown;
  try {
    rawQuestions = JSON.parse(parsed.data.questionsJson);
  } catch {
    return {
      ok: false,
      code: 'INVALID_INPUT',
      message: 'A lista de perguntas está em formato inválido.',
    };
  }

  const auth = await guardAction<SurveyActionState>({
    tenantSlug: parsed.data.tenantSlug,
    permission: PERMISSIONS.EVENT_UPDATE,
    eventId: parsed.data.eventId,
    allowedScopes: ['TENANT', 'EVENT'],
  });

  if (!auth.ok) return auth.state;

  const result = await saveEventSurvey({
    tenantId: auth.tenantId,
    eventId: parsed.data.eventId,
    actorId: auth.userId,
    title: parsed.data.title,
    description: parsed.data.description,
    status: parsed.data.status as SurveyStatus,
    anonymousResponses: parsed.data.anonymousResponses === 'true',
    certificateGate: parsed.data.certificateGate as SurveyCertificateGate,
    xpReward: parsed.data.xpReward,
    questions: sanitizeSurveyQuestions(rawQuestions),
  });

  if (!result.ok) {
    return { ok: false, code: result.code, message: result.message };
  }

  revalidatePath(
    tenantPath(parsed.data.tenantSlug, `/administracao/eventos/${parsed.data.eventId}/pesquisa`),
  );
  revalidatePath(tenantPath(parsed.data.tenantSlug, `/eventos/${result.eventSlug}/pesquisa`));
  revalidatePath(tenantPath(parsed.data.tenantSlug, '/certificados'));

  const statusMsg =
    result.status === 'OPEN'
      ? 'Pesquisa salva e aberta! Os participantes já podem responder.'
      : result.status === 'CLOSED'
        ? 'Pesquisa salva e encerrada para novas respostas.'
        : 'Rascunho da pesquisa salvo. Altere a situação para "Aberta" quando quiser liberar.';

  return {
    ok: true,
    message: statusMsg,
    data: { surveyId: result.surveyId, status: result.status },
  };
}

const submitResponseSchema = z.object({
  tenantSlug: z.string().trim().min(1).max(63),
  eventSlug: z.string().trim().min(1).max(120),
  npsScore: z.coerce.number().int().min(0).max(10),
  overallRating: z.coerce.number().int().min(1).max(5),
  answersJson: z.string().max(40_000).default('{}'),
  highlightsText: z.string().max(2000).optional(),
  improvementsText: z.string().max(2000).optional(),
});

export async function submitEventSurveyResponseAction(
  _prev: SurveyActionState | null,
  formData: FormData,
): Promise<SurveyActionState> {
  const parsed = submitResponseSchema.safeParse({
    tenantSlug: formData.get('tenantSlug'),
    eventSlug: formData.get('eventSlug'),
    npsScore: formData.get('npsScore'),
    overallRating: formData.get('overallRating'),
    answersJson: (formData.get('answersJson') as string) || '{}',
    highlightsText: (formData.get('highlightsText') as string) || undefined,
    improvementsText: (formData.get('improvementsText') as string) || undefined,
  });

  if (!parsed.success) {
    return {
      ok: false,
      code: 'INVALID_INPUT',
      message: 'Selecione a nota NPS (0 a 10) e a avaliação geral (1 a 5 estrelas) antes de enviar.',
    };
  }

  const user = await getAuthenticatedUser();
  if (!user) {
    return {
      ok: false,
      code: 'UNAUTHENTICATED',
      message: 'Entre na sua conta para enviar sua resposta.',
    };
  }

  const tenant = await getTenantContext(parsed.data.tenantSlug);
  if (!tenant) {
    return { ok: false, code: 'NOT_FOUND', message: 'Instituição não encontrada.' };
  }

  let answers: Record<string, number | string | string[]> = {};
  try {
    const raw = JSON.parse(parsed.data.answersJson);
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      answers = raw as Record<string, number | string | string[]>;
    }
  } catch {
    answers = {};
  }

  const result = await submitEventSurveyResponse({
    tenantId: tenant.tenantId,
    eventSlug: parsed.data.eventSlug,
    userId: user.id,
    npsScore: parsed.data.npsScore,
    overallRating: parsed.data.overallRating,
    answers,
    highlightsText: parsed.data.highlightsText,
    improvementsText: parsed.data.improvementsText,
  });

  if (!result.ok) {
    return { ok: false, code: result.code, message: result.message };
  }

  revalidatePath(tenantPath(parsed.data.tenantSlug, '/certificados'));

  const xpSuffix = result.xpAwarded > 0 ? ` Você ganhou +${result.xpAwarded} XP!` : '';
  return {
    ok: true,
    message: `Obrigado pelo seu feedback! Resposta registrada com sucesso.${xpSuffix}`,
    data: { responseId: result.responseId, xpAwarded: result.xpAwarded },
  };
}
