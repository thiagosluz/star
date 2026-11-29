import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

import { formatSubmissionFileKindLabel } from '@/domain/review/review-ux-rules';
import { ReviewForm } from '@/components/review/review-form';

const RUBRIC = [
  { key: 'originalidade', label: 'Originalidade', weight: 3, maxScore: 10 },
  { key: 'clareza', label: 'Clareza', weight: 1, maxScore: 10 },
];

describe('FASE 140 — UX do Avaliador (Feedback Imediato, Leitura do Parecer e Artefatos)', () => {
  it('formatSubmissionFileKindLabel traduz todos os tipos de artefato para português', () => {
    expect(formatSubmissionFileKindLabel('BLIND_PDF')).toBe('Versão cega (sem identificação)');
    expect(formatSubmissionFileKindLabel('IDENTIFIED_PDF')).toBe('Versão identificada (com autores)');
    expect(formatSubmissionFileKindLabel('SUPPLEMENTARY')).toBe('Material suplementar');
    expect(formatSubmissionFileKindLabel('PRESENTATION')).toBe('Apresentação');
    expect(formatSubmissionFileKindLabel('CAMERA_READY')).toBe('Versão final (camera-ready)');
  });

  it('ReviewForm com alreadySubmitted=true exibe resumo completo do parecer enviado e link de volta', () => {
    const html = renderToStaticMarkup(
      createElement(ReviewForm, {
        tenantSlug: 'ufba-demo',
        submissionId: 'sub-1',
        rubric: RUBRIC,
        action: async () => ({ ok: true, message: 'ok' }),
        alreadySubmitted: true,
        submittedReview: {
          weightedScore: 82.5,
          recommendation: 'ACCEPT',
          scores: { originalidade: 8.5, clareza: 7.5 },
          feedbackToAuthor: 'Excelente contribuição metodológica.',
          confidentialComments: 'Recomendo destaque na sessão.',
        },
      }),
    );

    expect(html).toContain('review-already-submitted');
    expect(html).toContain('82.5 / 100');
    expect(html).toContain('Aceitar');
    expect(html).toContain('8.5 / 10');
    expect(html).toContain('Excelente contribuição metodológica.');
    expect(html).toContain('Recomendo destaque na sessão.');
    expect(html).toContain('Voltar para Minhas revisões');
  });

  it('ReviewForm pendente destaca critérios ainda não pontuados', () => {
    const html = renderToStaticMarkup(
      createElement(ReviewForm, {
        tenantSlug: 'ufba-demo',
        submissionId: 'sub-1',
        rubric: RUBRIC,
        action: async () => ({ ok: true, message: 'ok' }),
        alreadySubmitted: false,
      }),
    );

    expect(html).toContain('0 de 2 critérios avaliados');
    expect(html).toContain('arraste para pontuar');
  });
});
