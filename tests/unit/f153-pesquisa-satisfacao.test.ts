import { describe, expect, it } from 'vitest';

import {
  clampSurveyXpReward,
  classifyNpsScore,
  classifyNpsZone,
  computeSurveyMetrics,
  defaultSurveyQuestions,
  evaluateCertificateSurveyGate,
  sanitizeSurveyQuestions,
} from '@/domain/surveys/survey-rules';

describe('FASE 153 — Pesquisa de Satisfação Pós-Evento (regras puras)', () => {
  it('calcula NPS, zonas de qualidade, média em estrelas e taxa de resposta (null !== 0)', () => {
    const empty = computeSurveyMetrics([], 0);
    expect(empty.npsScore).toBeNull();
    expect(empty.npsZone).toBeNull();
    expect(empty.averageOverallRating).toBeNull();
    expect(empty.responseRatePercent).toBeNull();

    const metrics = computeSurveyMetrics(
      [
        { npsScore: 10, overallRating: 5 }, // Promotor
        { npsScore: 9, overallRating: 5 }, // Promotor
        { npsScore: 8, overallRating: 4 }, // Neutro
        { npsScore: 5, overallRating: 2 }, // Detrator
      ],
      10,
    );

    // (2 - 1) / 4 = +25
    expect(metrics.totalResponses).toBe(4);
    expect(metrics.promoters).toBe(2);
    expect(metrics.passives).toBe(1);
    expect(metrics.detractors).toBe(1);
    expect(metrics.npsScore).toBe(25);
    expect(metrics.npsZone).toBe('IMPROVEMENT');
    expect(metrics.averageOverallRating).toBe(4);
    expect(metrics.responseRatePercent).toBe(40);
  });

  it('classifica corretamente faixas de NPS e zonas', () => {
    expect(classifyNpsScore(10)).toBe('PROMOTER');
    expect(classifyNpsScore(9)).toBe('PROMOTER');
    expect(classifyNpsScore(8)).toBe('PASSIVE');
    expect(classifyNpsScore(7)).toBe('PASSIVE');
    expect(classifyNpsScore(6)).toBe('DETRACTOR');
    expect(classifyNpsScore(0)).toBe('DETRACTOR');

    expect(classifyNpsZone(80)).toBe('EXCELLENCE');
    expect(classifyNpsZone(60)).toBe('QUALITY');
    expect(classifyNpsZone(10)).toBe('IMPROVEMENT');
    expect(classifyNpsZone(-15)).toBe('CRITICAL');
  });

  it('avalia o portão de certificado nos 3 modos sem bloquear após resposta ou pesquisa fechada', () => {
    expect(
      evaluateCertificateSurveyGate({
        surveyStatus: 'OPEN',
        certificateGate: 'SOFT_PROMPT',
        hasResponded: false,
      }),
    ).toBe('SOFT_PROMPT');

    expect(
      evaluateCertificateSurveyGate({
        surveyStatus: 'OPEN',
        certificateGate: 'REQUIRED_FOR_DOWNLOAD',
        hasResponded: false,
      }),
    ).toBe('LOCKED_UNTIL_SURVEY');

    expect(
      evaluateCertificateSurveyGate({
        surveyStatus: 'OPEN',
        certificateGate: 'REQUIRED_FOR_DOWNLOAD',
        hasResponded: true,
      }),
    ).toBe('ALLOW');

    expect(
      evaluateCertificateSurveyGate({
        surveyStatus: 'CLOSED',
        certificateGate: 'REQUIRED_FOR_DOWNLOAD',
        hasResponded: false,
      }),
    ).toBe('ALLOW');

    expect(
      evaluateCertificateSurveyGate({
        surveyStatus: 'OPEN',
        certificateGate: 'OPTIONAL',
        hasResponded: false,
      }),
    ).toBe('ALLOW');
  });

  it('sanitiza perguntas, garante ids únicos e descarta múltipla escolha com menos de 2 opções', () => {
    const defaults = defaultSurveyQuestions();
    expect(defaults.length).toBe(4);

    const sanitized = sanitizeSurveyQuestions([
      { id: 'org', label: 'Organização', type: 'RATING_5', required: true },
      { id: 'org', label: 'Organização duplicada', type: 'TEXT', required: false },
      { id: 'invalida', label: 'Só 1 opção', type: 'SINGLE_CHOICE', options: ['Única'] },
      { id: 'valida', label: 'Turno', type: 'SINGLE_CHOICE', options: ['Manhã', 'Tarde'] },
      { label: '   ', type: 'TEXT' },
    ]);

    expect(sanitized).toHaveLength(3);
    expect(sanitized[0]?.id).toBe('org');
    expect(sanitized[1]?.id).toBe('org-2');
    expect(sanitized[2]?.options).toEqual(['Manhã', 'Tarde']);
  });

  it('limita a recompensa de XP dentro da faixa segura 0..500', () => {
    expect(clampSurveyXpReward(50)).toBe(50);
    expect(clampSurveyXpReward(-10)).toBe(0);
    expect(clampSurveyXpReward(9999)).toBe(500);
    expect(clampSurveyXpReward('invalido')).toBe(0);
  });
});
