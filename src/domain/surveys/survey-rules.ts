/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Pesquisa de Satisfação Pós-Evento (FASE 153 · ADR-555 / ADR-556)
 *
 *  Módulo 100% puro (sem Prisma nem Next):
 *    • Estados da pesquisa (`DRAFT` | `OPEN` | `CLOSED`) e política com
 *      certificado (`OPTIONAL` | `SOFT_PROMPT` | `REQUIRED_FOR_DOWNLOAD`);
 *    • Template padrão de perguntas pós-evento + sanitização tolerante de JSON;
 *    • Cálculo puro de NPS (-100..+100), zonas de qualidade, médias de 1–5
 *      estrelas e taxa de resposta com semântica `null !== 0`;
 *    • Regra pura de portão de certificado (`evaluateCertificateSurveyGate`).
 * ═══════════════════════════════════════════════════════════════════════════════
 */

import { asRecordOrNull } from '@/domain/shared/json-record';

export const SURVEY_STATUSES = ['DRAFT', 'OPEN', 'CLOSED'] as const;
export type SurveyStatus = (typeof SURVEY_STATUSES)[number];

export const SURVEY_STATUS_META: Readonly<
  Record<SurveyStatus, { label: string; tone: 'neutral' | 'success' | 'warning' }>
> = {
  DRAFT: { label: 'Rascunho', tone: 'neutral' },
  OPEN: { label: 'Aberta para respostas', tone: 'success' },
  CLOSED: { label: 'Encerrada', tone: 'warning' },
};

export function isSurveyStatus(value: unknown): value is SurveyStatus {
  return typeof value === 'string' && (SURVEY_STATUSES as readonly string[]).includes(value);
}

export const SURVEY_CERTIFICATE_GATES = [
  'OPTIONAL',
  'SOFT_PROMPT',
  'REQUIRED_FOR_DOWNLOAD',
] as const;
export type SurveyCertificateGate = (typeof SURVEY_CERTIFICATE_GATES)[number];

export const SURVEY_CERTIFICATE_GATE_META: Readonly<
  Record<SurveyCertificateGate, { label: string; description: string }>
> = {
  OPTIONAL: {
    label: 'Opcional (apenas link)',
    description: 'A pesquisa fica disponível pelo link público e nas inscrições, sem aviso nos certificados.',
  },
  SOFT_PROMPT: {
    label: 'Convite em destaque no certificado (Recomendado)',
    description:
      'Mostra um convite amigável antes do certificado sem bloquear o download — maximiza adesão com feedback sincero.',
  },
  REQUIRED_FOR_DOWNLOAD: {
    label: 'Exigir resposta antes do download do PDF',
    description:
      'Libera o botão de download do certificado após a resposta registrada. Atenção: pode gerar notas apressadas; o certificado continua emitindo e validando por QR Code.',
  },
};

export function isSurveyCertificateGate(value: unknown): value is SurveyCertificateGate {
  return (
    typeof value === 'string' &&
    (SURVEY_CERTIFICATE_GATES as readonly string[]).includes(value)
  );
}

export const SURVEY_QUESTION_TYPES = [
  'RATING_5',
  'SINGLE_CHOICE',
  'MULTI_CHOICE',
  'TEXT',
] as const;
export type SurveyQuestionType = (typeof SURVEY_QUESTION_TYPES)[number];

export const SURVEY_QUESTION_TYPE_LABELS: Readonly<Record<SurveyQuestionType, string>> = {
  RATING_5: 'Nota de 1 a 5 estrelas',
  SINGLE_CHOICE: 'Escolha única',
  MULTI_CHOICE: 'Múltipla escolha',
  TEXT: 'Texto aberto',
};

export interface SurveyQuestion {
  id: string;
  label: string;
  type: SurveyQuestionType;
  required: boolean;
  options: string[];
}

export const MAX_SURVEY_QUESTIONS = 15;
export const MAX_SURVEY_XP_REWARD = 500;

export function defaultSurveyQuestions(): SurveyQuestion[] {
  return [
    {
      id: 'organizacao',
      label: 'Organização geral e comunicação do evento',
      type: 'RATING_5',
      required: true,
      options: [],
    },
    {
      id: 'conteudo',
      label: 'Qualidade do conteúdo e dos palestrantes',
      type: 'RATING_5',
      required: true,
      options: [],
    },
    {
      id: 'infraestrutura',
      label: 'Infraestrutura, credenciamento e pontualidade',
      type: 'RATING_5',
      required: true,
      options: [],
    },
    {
      id: 'como-soube',
      label: 'Como você ficou sabendo deste evento?',
      type: 'SINGLE_CHOICE',
      required: false,
      options: [
        'Redes sociais',
        'E-mail institucional',
        'Indicação de colegas ou docentes',
        'Site da instituição',
        'Outro',
      ],
    },
  ];
}

function slugifyQuestionId(label: string, fallbackIndex: number): string {
  const base = label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return base.length >= 2 ? base : `pergunta-${fallbackIndex + 1}`;
}

export function sanitizeSurveyQuestions(raw: unknown): SurveyQuestion[] {
  if (!Array.isArray(raw)) return defaultSurveyQuestions();

  const seen = new Set<string>();
  const result: SurveyQuestion[] = [];

  for (let idx = 0; idx < raw.length && result.length < MAX_SURVEY_QUESTIONS; idx++) {
    const item = asRecordOrNull(raw[idx]);
    if (!item) continue;

    const label = typeof item.label === 'string' ? item.label.trim().slice(0, 180) : '';
    if (!label) continue;

    const type: SurveyQuestionType =
      typeof item.type === 'string' &&
      (SURVEY_QUESTION_TYPES as readonly string[]).includes(item.type)
        ? (item.type as SurveyQuestionType)
        : 'RATING_5';

    const rawId = typeof item.id === 'string' ? item.id.trim().slice(0, 48) : '';
    let id = rawId ? slugifyQuestionId(rawId, idx) : slugifyQuestionId(label, idx);
    if (seen.has(id)) id = `${id}-${idx + 1}`;
    seen.add(id);

    const options =
      type === 'SINGLE_CHOICE' || type === 'MULTI_CHOICE'
        ? (Array.isArray(item.options) ? item.options : [])
            .map((opt) => (typeof opt === 'string' ? opt.trim().slice(0, 120) : ''))
            .filter(Boolean)
            .slice(0, 10)
        : [];

    if ((type === 'SINGLE_CHOICE' || type === 'MULTI_CHOICE') && options.length < 2) {
      continue;
    }

    result.push({
      id,
      label,
      type,
      required: Boolean(item.required),
      options,
    });
  }

  return result;
}

export function clampSurveyXpReward(raw: unknown): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return 0;
  return Math.min(MAX_SURVEY_XP_REWARD, Math.max(0, Math.round(n)));
}

export type NpsSegment = 'PROMOTER' | 'PASSIVE' | 'DETRACTOR';

export function classifyNpsScore(score: number): NpsSegment {
  if (score >= 9) return 'PROMOTER';
  if (score >= 7) return 'PASSIVE';
  return 'DETRACTOR';
}

export type NpsZone = 'EXCELLENCE' | 'QUALITY' | 'IMPROVEMENT' | 'CRITICAL';

export const NPS_ZONE_META: Readonly<
  Record<NpsZone, { label: string; tone: 'success' | 'info' | 'warning' | 'danger' }>
> = {
  EXCELLENCE: { label: 'Zona de Excelência', tone: 'success' },
  QUALITY: { label: 'Zona de Qualidade', tone: 'info' },
  IMPROVEMENT: { label: 'Zona de Aperfeiçoamento', tone: 'warning' },
  CRITICAL: { label: 'Zona Crítica', tone: 'danger' },
};

export function classifyNpsZone(nps: number): NpsZone {
  if (nps >= 75) return 'EXCELLENCE';
  if (nps >= 50) return 'QUALITY';
  if (nps >= 0) return 'IMPROVEMENT';
  return 'CRITICAL';
}

export interface SurveyMetricsSummary {
  totalResponses: number;
  eligibleCount: number;
  /** `null` quando `eligibleCount === 0` (semântica `null !== 0`). */
  responseRatePercent: number | null;
  /** `null` quando `totalResponses === 0`. */
  npsScore: number | null;
  npsZone: NpsZone | null;
  promoters: number;
  passives: number;
  detractors: number;
  /** Média geral 1..5 (`null` sem respostas). */
  averageOverallRating: number | null;
}

export function computeSurveyMetrics(
  responses: readonly { npsScore: number; overallRating: number }[],
  eligibleCount: number,
): SurveyMetricsSummary {
  const total = responses.length;
  const safeEligible = Math.max(0, Math.round(eligibleCount));
  const responseRatePercent =
    safeEligible > 0 ? Math.min(100, Math.round((total / safeEligible) * 1000) / 10) : null;

  if (total === 0) {
    return {
      totalResponses: 0,
      eligibleCount: safeEligible,
      responseRatePercent,
      npsScore: null,
      npsZone: null,
      promoters: 0,
      passives: 0,
      detractors: 0,
      averageOverallRating: null,
    };
  }

  let promoters = 0;
  let passives = 0;
  let detractors = 0;
  let ratingSum = 0;

  for (const r of responses) {
    const seg = classifyNpsScore(r.npsScore);
    if (seg === 'PROMOTER') promoters += 1;
    else if (seg === 'PASSIVE') passives += 1;
    else detractors += 1;
    ratingSum += Math.min(5, Math.max(1, r.overallRating));
  }

  const npsScore = Math.round(((promoters - detractors) / total) * 100);
  const averageOverallRating = Math.round((ratingSum / total) * 10) / 10;

  return {
    totalResponses: total,
    eligibleCount: safeEligible,
    responseRatePercent,
    npsScore,
    npsZone: classifyNpsZone(npsScore),
    promoters,
    passives,
    detractors,
    averageOverallRating,
  };
}

export type CertificateSurveyGateDecision = 'ALLOW' | 'SOFT_PROMPT' | 'LOCKED_UNTIL_SURVEY';

/**
 * Decide como o botão de download do certificado reage à pesquisa pós-evento:
 *   • Sem pesquisa `OPEN` ou já respondida → `ALLOW`;
 *   • `OPTIONAL` → `ALLOW`;
 *   • `SOFT_PROMPT` → `SOFT_PROMPT` (mostra convite sem bloquear download);
 *   • `REQUIRED_FOR_DOWNLOAD` → `LOCKED_UNTIL_SURVEY`.
 */
export function evaluateCertificateSurveyGate(input: {
  surveyStatus: SurveyStatus | null;
  certificateGate: SurveyCertificateGate;
  hasResponded: boolean;
}): CertificateSurveyGateDecision {
  if (input.surveyStatus !== 'OPEN' || input.hasResponded) return 'ALLOW';
  if (input.certificateGate === 'REQUIRED_FOR_DOWNLOAD') return 'LOCKED_UNTIL_SURVEY';
  if (input.certificateGate === 'SOFT_PROMPT') return 'SOFT_PROMPT';
  return 'ALLOW';
}
