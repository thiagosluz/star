/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Análise Pós-Evento, Temas Recorrentes e CSV (FASE 154 · ADR-558)
 *
 *  Módulo 100% puro (sem Prisma nem Next):
 *    • Agrega histograma 1–5 estrelas, médias por critério `RATING_5`,
 *      distribuição de escolha única/múltipla e série diária de adesão;
 *    • Extrai temas recorrentes em português (`extractTopThemes`) removendo
 *      stopwords e gera síntese executiva determinística (`buildExecutiveSurveySummary`);
 *    • Serializa CSV UTF-8 BOM (`buildSurveyResponsesCsv`) respeitando o modo
 *      anônimo (omite colunas de nome e e-mail quando `anonymousResponses = true`).
 * ═══════════════════════════════════════════════════════════════════════════════
 */

import { asRecordOrNull } from '@/domain/shared/json-record';
import {
  NPS_ZONE_META,
  classifyNpsScore,
  computeSurveyMetrics,
  type NpsSegment,
  type SurveyMetricsSummary,
  type SurveyQuestion,
} from '@/domain/surveys/survey-rules';
import { concordarPt } from '@/domain/shared/text-rules';

export interface SurveyResponseFact {
  id: string;
  npsScore: number;
  overallRating: number;
  answers: unknown;
  highlightsText: string | null;
  improvementsText: string | null;
  isAnonymous: boolean;
  submittedAtIso: string;
  /** Preenchidos apenas quando a pesquisa NÃO é anônima. */
  respondentName?: string | null;
  respondentEmail?: string | null;
}

export interface RatingDistributionItem {
  stars: 1 | 2 | 3 | 4 | 5;
  count: number;
  percent: number;
}

export interface QuestionChoiceStat {
  option: string;
  count: number;
  percent: number;
}

export interface QuestionBreakdown {
  id: string;
  label: string;
  type: SurveyQuestion['type'];
  answeredCount: number;
  /** Preenchido apenas para `RATING_5` (`null` sem respostas). */
  averageRating: number | null;
  /** Preenchido para `SINGLE_CHOICE` / `MULTI_CHOICE`. */
  choices: QuestionChoiceStat[];
}

export interface DailyResponsePoint {
  dateKey: string;
  label: string;
  count: number;
}

export interface ThemeFrequency {
  term: string;
  count: number;
}

export interface FeedbackEntryView {
  id: string;
  npsScore: number;
  segment: NpsSegment;
  overallRating: number;
  highlightsText: string | null;
  improvementsText: string | null;
  submittedAtIso: string;
  respondentLabel: string;
}

export interface SurveyAnalyticsReport {
  metrics: SurveyMetricsSummary;
  promotersPct: number;
  passivesPct: number;
  detractorsPct: number;
  ratingDistribution: RatingDistributionItem[];
  questionBreakdowns: QuestionBreakdown[];
  dailySeries: DailyResponsePoint[];
  highlightThemes: ThemeFrequency[];
  improvementThemes: ThemeFrequency[];
  executiveSummary: string;
  feedbackEntries: FeedbackEntryView[];
}

const PT_STOPWORDS = new Set([
  'para', 'como', 'mais', 'muito', 'muita', 'muitos', 'muitas', 'sobre', 'pelo', 'pela', 'pelos',
  'pelas', 'este', 'esta', 'esse', 'essa', 'isso', 'aquele', 'aquela', 'entre', 'depois', 'antes',
  'ainda', 'tambem', 'porque', 'quando', 'onde', 'qual', 'quais', 'todo', 'toda', 'todos', 'todas',
  'tudo', 'nada', 'cada', 'outro', 'outra', 'outros', 'outras', 'pode', 'poderia', 'poderiam',
  'fazer', 'feito', 'sendo', 'foram', 'eram', 'estava', 'estavam', 'teve', 'tiveram', 'tinha',
  'teria', 'seria', 'foram', 'aqui', 'voce', 'voces', 'nosso', 'nossa', 'nossos', 'nossas',
  'evento', 'edicao', 'proxima', 'gostei', 'achei', 'acho', 'otimo', 'otima', 'muito', 'bem',
  'bom', 'boa', 'excelente', 'legal', 'mais', 'menos', 'melhor', 'melhorar', 'faltou', 'precisa',
  'ter', 'mais', 'com', 'sem', 'dos', 'das', 'nos', 'nas', 'por', 'que', 'uma', 'uns', 'umas',
]);

function normalizeToken(word: string): string {
  return word
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Extrai até `limit` termos recorrentes em textos abertos em português,
 * preservando a grafia acentuada mais frequente encontrada nas respostas.
 */
export function extractTopThemes(texts: readonly (string | null | undefined)[], limit = 8): ThemeFrequency[] {
  const counts = new Map<string, { display: string; count: number }>();

  for (const raw of texts) {
    if (!raw || !raw.trim()) continue;
    const seenInResponse = new Set<string>();
    const words = raw.split(/[\s,.;:!?()[\]{}"'\/\\-]+/).filter(Boolean);

    for (const word of words) {
      const norm = normalizeToken(word);
      if (norm.length < 4 || /^\d+$/.test(norm) || PT_STOPWORDS.has(norm)) continue;
      if (seenInResponse.has(norm)) continue;
      seenInResponse.add(norm);

      const current = counts.get(norm);
      if (current) {
        current.count += 1;
      } else {
        counts.set(norm, { display: word.toLowerCase(), count: 1 });
      }
    }
  }

  return Array.from(counts.values())
    .sort((a, b) => b.count - a.count || a.display.localeCompare(b.display, 'pt-BR'))
    .slice(0, limit)
    .map((entry) => ({ term: entry.display, count: entry.count }));
}

export function buildExecutiveSurveySummary(input: {
  metrics: SurveyMetricsSummary;
  questionBreakdowns: readonly QuestionBreakdown[];
  highlightThemes: readonly ThemeFrequency[];
  improvementThemes: readonly ThemeFrequency[];
}): string {
  const { metrics, questionBreakdowns, highlightThemes, improvementThemes } = input;
  if (metrics.totalResponses === 0 || metrics.npsScore === null) {
    return 'Ainda não há respostas registradas. Compartilhe o link da pesquisa com os participantes para gerar o diagnóstico pós-evento.';
  }

  const zoneLabel = metrics.npsZone ? NPS_ZONE_META[metrics.npsZone].label : '';
  const npsSigned = `${metrics.npsScore > 0 ? '+' : ''}${metrics.npsScore}`;
  const rateText =
    metrics.responseRatePercent !== null
      ? ` (${metrics.responseRatePercent.toLocaleString('pt-BR')}% de adesão)`
      : '';

  const parts: string[] = [
    concordarPt(`Com ${metrics.totalResponses} resposta(s)${rateText}, o evento alcançou NPS ${npsSigned} (${zoneLabel}) e média geral de ${metrics.averageOverallRating?.toLocaleString('pt-BR') ?? '—'}/5 estrelas.`),
  ];

  const ratedQuestions = questionBreakdowns
    .filter((q) => q.type === 'RATING_5' && q.averageRating !== null)
    .sort((a, b) => (b.averageRating ?? 0) - (a.averageRating ?? 0));

  if (ratedQuestions.length >= 2) {
    const best = ratedQuestions[0];
    const lowest = ratedQuestions[ratedQuestions.length - 1];
    if (best && lowest && best.id !== lowest.id) {
      parts.push(
        `O critério mais bem avaliado foi "${best.label}" (${best.averageRating?.toLocaleString('pt-BR')}/5) e o maior espaço de evolução ficou em "${lowest.label}" (${lowest.averageRating?.toLocaleString('pt-BR')}/5).`,
      );
    }
  }

  if (highlightThemes.length > 0 || improvementThemes.length > 0) {
    const topPos = highlightThemes.slice(0, 3).map((t) => t.term).join(', ');
    const topImp = improvementThemes.slice(0, 3).map((t) => t.term).join(', ');
    const fragments: string[] = [];
    if (topPos) fragments.push(`elogios concentrados em ${topPos}`);
    if (topImp) fragments.push(`sugestões recorrentes sobre ${topImp}`);
    if (fragments.length > 0) {
      parts.push(`Nos comentários abertos, destacam-se ${fragments.join(' e ')}.`);
    }
  }

  return parts.join(' ');
}

export function computeSurveyAnalytics(input: {
  questions: readonly SurveyQuestion[];
  responses: readonly SurveyResponseFact[];
  eligibleCount: number;
  anonymousResponses: boolean;
}): SurveyAnalyticsReport {
  const { questions, responses, eligibleCount, anonymousResponses } = input;
  const metrics = computeSurveyMetrics(responses, eligibleCount);
  const total = metrics.totalResponses;

  const pct = (count: number) => (total > 0 ? Math.round((count / total) * 1000) / 10 : 0);

  // Histograma 5 → 1 estrelas
  const starCounts: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const dailyMap = new Map<string, number>();

  for (const r of responses) {
    const clamped = Math.min(5, Math.max(1, Math.round(r.overallRating))) as 1 | 2 | 3 | 4 | 5;
    starCounts[clamped] += 1;

    const dateKey = r.submittedAtIso.slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
      dailyMap.set(dateKey, (dailyMap.get(dateKey) ?? 0) + 1);
    }
  }

  const ratingDistribution: RatingDistributionItem[] = ([5, 4, 3, 2, 1] as const).map((stars) => ({
    stars,
    count: starCounts[stars],
    percent: pct(starCounts[stars]),
  }));

  // Breakdown por pergunta configurada
  const questionBreakdowns: QuestionBreakdown[] = questions.map((q) => {
    let answeredCount = 0;
    let ratingSum = 0;
    const choiceCounts = new Map<string, number>();
    for (const opt of q.options) choiceCounts.set(opt, 0);

    for (const r of responses) {
      const rec = asRecordOrNull(r.answers);
      if (!rec) continue;
      const val = rec[q.id];

      if (q.type === 'RATING_5') {
        const num = typeof val === 'number' ? val : Number(val);
        if (Number.isFinite(num) && num >= 1 && num <= 5) {
          answeredCount += 1;
          ratingSum += num;
        }
      } else if (q.type === 'SINGLE_CHOICE') {
        if (typeof val === 'string' && val.trim()) {
          answeredCount += 1;
          choiceCounts.set(val, (choiceCounts.get(val) ?? 0) + 1);
        }
      } else if (q.type === 'MULTI_CHOICE') {
        if (Array.isArray(val) && val.length > 0) {
          answeredCount += 1;
          for (const item of val) {
            if (typeof item === 'string' && item.trim()) {
              choiceCounts.set(item, (choiceCounts.get(item) ?? 0) + 1);
            }
          }
        }
      } else if (q.type === 'TEXT') {
        if (typeof val === 'string' && val.trim()) answeredCount += 1;
      }
    }

    const choices: QuestionChoiceStat[] =
      q.type === 'SINGLE_CHOICE' || q.type === 'MULTI_CHOICE'
        ? Array.from(choiceCounts.entries())
            .map(([option, count]) => ({
              option,
              count,
              percent: answeredCount > 0 ? Math.round((count / answeredCount) * 1000) / 10 : 0,
            }))
            .sort((a, b) => b.count - a.count)
        : [];

    return {
      id: q.id,
      label: q.label,
      type: q.type,
      answeredCount,
      averageRating:
        q.type === 'RATING_5' && answeredCount > 0
          ? Math.round((ratingSum / answeredCount) * 10) / 10
          : null,
      choices,
    };
  });

  // Série diária ordenada cronologicamente
  const dailySeries: DailyResponsePoint[] = Array.from(dailyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dateKey, count]) => {
      const [, mm, dd] = dateKey.split('-');
      return { dateKey, label: `${dd}/${mm}`, count };
    });

  const highlightThemes = extractTopThemes(responses.map((r) => r.highlightsText));
  const improvementThemes = extractTopThemes(responses.map((r) => r.improvementsText));

  const executiveSummary = buildExecutiveSurveySummary({
    metrics,
    questionBreakdowns,
    highlightThemes,
    improvementThemes,
  });

  const feedbackEntries: FeedbackEntryView[] = responses.map((r, index) => ({
    id: r.id,
    npsScore: r.npsScore,
    segment: classifyNpsScore(r.npsScore),
    overallRating: r.overallRating,
    highlightsText: r.highlightsText?.trim() || null,
    improvementsText: r.improvementsText?.trim() || null,
    submittedAtIso: r.submittedAtIso,
    respondentLabel:
      anonymousResponses || r.isAnonymous
        ? `Participante anônimo #${responses.length - index}`
        : r.respondentName?.trim() || `Participante #${responses.length - index}`,
  }));

  return {
    metrics,
    promotersPct: pct(metrics.promoters),
    passivesPct: pct(metrics.passives),
    detractorsPct: pct(metrics.detractors),
    ratingDistribution,
    questionBreakdowns,
    dailySeries,
    highlightThemes,
    improvementThemes,
    executiveSummary,
    feedbackEntries,
  };
}

function csvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

const SEGMENT_LABELS: Readonly<Record<NpsSegment, string>> = {
  PROMOTER: 'Promotor',
  PASSIVE: 'Neutro',
  DETRACTOR: 'Detrator',
};

/**
 * Gera CSV UTF-8 BOM das respostas da pesquisa.
 * Quando `anonymousResponses === true`, omite completamente nome e e-mail.
 */
export function buildSurveyResponsesCsv(input: {
  questions: readonly SurveyQuestion[];
  responses: readonly SurveyResponseFact[];
  anonymousResponses: boolean;
}): string {
  const { questions, responses, anonymousResponses } = input;
  const headers = [
    'Data/Hora (UTC)',
    ...(anonymousResponses ? [] : ['Participante', 'E-mail']),
    'Nota NPS (0-10)',
    'Perfil NPS',
    'Avaliação Geral (1-5)',
    ...questions.map((q) => q.label),
    'Onde acertamos',
    'O que melhorar',
  ];

  const lines: string[] = [headers.map(csvCell).join(';')];

  for (const r of responses) {
    const rec = asRecordOrNull(r.answers);
    const dynamicCells = questions.map((q) => {
      const val = rec?.[q.id];
      if (Array.isArray(val)) return val.join(', ');
      return val ?? '';
    });

    const row = [
      r.submittedAtIso,
      ...(anonymousResponses
        ? []
        : [r.isAnonymous ? 'Anônimo' : (r.respondentName ?? ''), r.isAnonymous ? '' : (r.respondentEmail ?? '')]),
      r.npsScore,
      SEGMENT_LABELS[classifyNpsScore(r.npsScore)],
      r.overallRating,
      ...dynamicCells,
      r.highlightsText ?? '',
      r.improvementsText ?? '',
    ];
    lines.push(row.map(csvCell).join(';'));
  }

  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
