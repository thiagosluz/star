import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  assignmentStatusTone,
  formatAffinitySummary,
  formatAssignmentStatusLabel,
  parseExpertiseKeywords,
} from '@/domain/review/review-ux-rules';
import { ReviewerProfileCard } from '@/components/review/reviewer-profile-card';

describe('FASE 139 — Perfil do Avaliador, Elegibilidade Real e Clareza na Distribuição', () => {
  it('traduz todos os 6 valores reais do enum ReviewStatus sem vazar INVITED/ACCEPTED/RECUSED', () => {
    expect(formatAssignmentStatusLabel('INVITED')).toBe('Convidado');
    expect(formatAssignmentStatusLabel('ACCEPTED')).toBe('Aceito');
    expect(formatAssignmentStatusLabel('IN_PROGRESS')).toBe('Em andamento');
    expect(formatAssignmentStatusLabel('SUBMITTED')).toBe('Parecer enviado');
    expect(formatAssignmentStatusLabel('DECLINED')).toBe('Recusado');
    expect(formatAssignmentStatusLabel('RECUSED')).toBe('Impedido');

    expect(assignmentStatusTone('SUBMITTED')).toBe('success');
    expect(assignmentStatusTone('INVITED')).toBe('info');
    expect(assignmentStatusTone('ACCEPTED')).toBe('info');
    expect(assignmentStatusTone('IN_PROGRESS')).toBe('warning');
    expect(assignmentStatusTone('DECLINED')).toBe('destructive');
    expect(assignmentStatusTone('RECUSED')).toBe('destructive');
  });

  it('formatAffinitySummary explica claramente o score de afinidade 0–100 em português', () => {
    expect(formatAffinitySummary('EXCELLENT', 84.4)).toBe('Afinidade excelente (84/100)');
    expect(formatAffinitySummary('GOOD', 61.6)).toBe('Afinidade boa (62/100)');
    expect(formatAffinitySummary('FAIR', 29)).toBe('Afinidade razoável (29/100)');
    expect(formatAffinitySummary('WEAK', 23)).toBe('Afinidade fraca (23/100)');
  });

  it('parseExpertiseKeywords normaliza, deduplica e limita a 20 termos', () => {
    expect(
      parseExpertiseKeywords('IA, Saúde Pública, ia,  Educação Inclusiva \n Robótica'),
    ).toEqual(['IA', 'Saúde Pública', 'Educação Inclusiva', 'Robótica']);

    const many = Array.from({ length: 30 }, (_, i) => `tema-${i}`).join(', ');
    expect(parseExpertiseKeywords(many)).toHaveLength(20);
  });

  it('ReviewerProfileCard renderiza SSR aberto quando não configurado e com campos esperados', () => {
    const html = renderToStaticMarkup(
      createElement(ReviewerProfileCard, {
        tenantSlug: 'ufba-demo',
        initial: {
          declaredInstitution: '',
          expertiseKeywords: [],
          preferredTrackIds: [],
          maxConcurrentAssignments: 5,
          isAvailable: true,
          configured: false,
        },
        tracks: [{ id: 'tr-1', name: 'Tecnologia Educacional', eventTitle: 'Congresso 2026' }],
        action: async () => ({ ok: true, message: 'Perfil de avaliador salvo.' }),
      }),
    );

    expect(html).toContain('Meu perfil de avaliador');
    expect(html).toContain('Preencha suas áreas para melhorar as atribuições');
    expect(html).toContain('name="declaredInstitution"');
    expect(html).toContain('name="expertiseKeywords"');
    expect(html).toContain('name="preferredTrackIds"');
    expect(html).toContain('name="isAvailable"');
  });
});
