import { describe, expect, it } from 'vitest';

import { defaultSurveyQuestions } from '@/domain/surveys/survey-rules';
import {
  buildSurveyResponsesCsv,
  computeSurveyAnalytics,
  extractTopThemes,
  type SurveyResponseFact,
} from '@/domain/surveys/survey-analytics-rules';
import { renderSurveyReportPdf } from '@/lib/surveys/survey-report-pdf';

const SAMPLE_RESPONSES: SurveyResponseFact[] = [
  {
    id: 'r1',
    npsScore: 10,
    overallRating: 5,
    answers: { organizacao: 5, conteudo: 5, infraestrutura: 4, 'como-soube': 'Redes sociais' },
    highlightsText: 'Palestrantes incríveis e credenciamento muito ágil.',
    improvementsText: 'Acústica do auditório e coffee break mais variado.',
    isAnonymous: true,
    submittedAtIso: '2026-12-01T14:00:00.000Z',
    respondentName: 'Ana Silva',
    respondentEmail: 'ana@example.test',
  },
  {
    id: 'r2',
    npsScore: 9,
    overallRating: 5,
    answers: { organizacao: 5, conteudo: 5, infraestrutura: 3, 'como-soube': 'Redes sociais' },
    highlightsText: 'Adorei os palestrantes e o networking com pesquisadores.',
    improvementsText: 'Acústica da sala principal poderia melhorar.',
    isAnonymous: true,
    submittedAtIso: '2026-12-01T16:30:00.000Z',
    respondentName: 'Bruno Lima',
    respondentEmail: 'bruno@example.test',
  },
  {
    id: 'r3',
    npsScore: 5,
    overallRating: 3,
    answers: { organizacao: 4, conteudo: 4, infraestrutura: 2, 'como-soube': 'E-mail institucional' },
    highlightsText: 'Conteúdo técnico relevante.',
    improvementsText: 'Atraso no credenciamento e acústica ruim.',
    isAnonymous: true,
    submittedAtIso: '2026-12-02T10:00:00.000Z',
    respondentName: 'Carla Dias',
    respondentEmail: 'carla@example.test',
  },
];

describe('FASE 154 — Análise Pós-Evento, Temas, CSV Anonimizado e Relatório PDF', () => {
  it('agrega histograma 5→1, médias por critério, escolhas e curva diária', () => {
    const report = computeSurveyAnalytics({
      questions: defaultSurveyQuestions(),
      responses: SAMPLE_RESPONSES,
      eligibleCount: 6,
      anonymousResponses: true,
    });

    expect(report.metrics.totalResponses).toBe(3);
    expect(report.metrics.npsScore).toBe(33); // (2-1)/3 = 33
    expect(report.promotersPct).toBe(66.7);
    expect(report.detractorsPct).toBe(33.3);

    const fiveStars = report.ratingDistribution.find((r) => r.stars === 5);
    expect(fiveStars?.count).toBe(2);

    const org = report.questionBreakdowns.find((q) => q.id === 'organizacao');
    const infra = report.questionBreakdowns.find((q) => q.id === 'infraestrutura');
    expect(org?.averageRating).toBe(4.7);
    expect(infra?.averageRating).toBe(3);

    const source = report.questionBreakdowns.find((q) => q.id === 'como-soube');
    expect(source?.choices[0]).toEqual({ option: 'Redes sociais', count: 2, percent: 66.7 });

    expect(report.dailySeries).toEqual([
      { dateKey: '2026-12-01', label: '01/12', count: 2 },
      { dateKey: '2026-12-02', label: '02/12', count: 1 },
    ]);
  });

  it('extrai temas recorrentes em português ignorando stopwords e gera síntese executiva', () => {
    const posThemes = extractTopThemes(SAMPLE_RESPONSES.map((r) => r.highlightsText));
    const impThemes = extractTopThemes(SAMPLE_RESPONSES.map((r) => r.improvementsText));

    expect(posThemes[0]).toEqual({ term: 'palestrantes', count: 2 });
    expect(impThemes[0]).toEqual({ term: 'acústica', count: 3 });

    const report = computeSurveyAnalytics({
      questions: defaultSurveyQuestions(),
      responses: SAMPLE_RESPONSES,
      eligibleCount: 6,
      anonymousResponses: true,
    });

    expect(report.executiveSummary).toContain('NPS +33');
    expect(report.executiveSummary).toContain('palestrantes');
    expect(report.executiveSummary).toContain('acústica');
  });

  it('oculta nome e e-mail no feedback e no CSV quando anonymousResponses = true', () => {
    const report = computeSurveyAnalytics({
      questions: defaultSurveyQuestions(),
      responses: SAMPLE_RESPONSES,
      eligibleCount: 6,
      anonymousResponses: true,
    });

    expect(report.feedbackEntries[0]?.respondentLabel).toContain('anônimo');
    expect(report.feedbackEntries[0]?.respondentLabel).not.toContain('Ana');

    const csv = buildSurveyResponsesCsv({
      questions: defaultSurveyQuestions(),
      responses: SAMPLE_RESPONSES,
      anonymousResponses: true,
    });

    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).not.toContain('Ana Silva');
    expect(csv).not.toContain('ana@example.test');
    expect(csv).toContain('Promotor');
    expect(csv).toContain('Detrator');
  });

  it('neutraliza fórmulas no CSV contra CSV Injection', () => {
    const csv = buildSurveyResponsesCsv({
      questions: [],
      responses: [
        {
          ...SAMPLE_RESPONSES[0]!,
          highlightsText: '=CMD|calc',
          improvementsText: '+SUM(A1:A2)',
        },
      ],
      anonymousResponses: true,
    });

    expect(csv).toContain("\"'=CMD|calc\"");
    expect(csv).toContain("\"'+SUM(A1:A2)\"");
  });

  it('gera Relatório Executivo PDF vetorial válido e determinístico', () => {
    const report = computeSurveyAnalytics({
      questions: defaultSurveyQuestions(),
      responses: SAMPLE_RESPONSES,
      eligibleCount: 6,
      anonymousResponses: true,
    });

    const fixedDate = new Date('2026-12-01T15:00:00.000Z');
    const pdfA = renderSurveyReportPdf({
      tenantName: 'UFBA Demo',
      eventTitle: 'Congresso de Tecnologia 2026',
      surveyTitle: 'Pesquisa Pós-Evento',
      report,
      generatedAt: fixedDate,
    });
    const pdfB = renderSurveyReportPdf({
      tenantName: 'UFBA Demo',
      eventTitle: 'Congresso de Tecnologia 2026',
      surveyTitle: 'Pesquisa Pós-Evento',
      report,
      generatedAt: fixedDate,
    });

    expect(pdfA.equals(pdfB)).toBe(true);
    const latin1 = pdfA.toString('latin1');
    expect(latin1.startsWith('%PDF-1.4\n')).toBe(true);
    expect(latin1.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(latin1).toContain('/Encoding /WinAnsiEncoding');
    expect(latin1).toContain('NPS +33');
  });
});
