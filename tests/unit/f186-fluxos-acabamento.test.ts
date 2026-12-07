/** FASE 186 — acabamento dos fluxos que escrevem (regras puras de domínio). */
import { describe, expect, it } from 'vitest';

import { ACTIVITY_TYPE_LABELS, ACTIVITY_TYPE_OPTIONS, ACTIVITY_TYPES } from '@/domain/events/activity-rules';
import { showsEventLiveBanner, showsLaunchPath } from '@/domain/events/event-moment-rules';
import { buildEventCreatedQuery, parseEventCreatedNotice } from '@/domain/events/event-templates';
import { formatScorePtBr } from '@/domain/review/review-ux-rules';
import { SPEAKER_PORTAL_TAB_LABELS } from '@/domain/speakers/speaker-portal-rules';

describe('F186 · acabamento dos fluxos', () => {
  it('formata notas de avaliação em pt-BR com vírgula e 1 casa decimal', () => {
    expect(formatScorePtBr(80)).toBe('80,0');
    expect(formatScorePtBr(0)).toBe('0,0');
    expect(formatScorePtBr(100)).toBe('100,0');
    expect(formatScorePtBr(75.5)).toBe('75,5');
    expect(formatScorePtBr(88.24)).toBe('88,2');
  });

  it('usa fonte única ACTIVITY_TYPE_OPTIONS com Maratona em vez de Hackathon', () => {
    expect(ACTIVITY_TYPE_OPTIONS).toHaveLength(ACTIVITY_TYPES.length);
    const hackathon = ACTIVITY_TYPE_OPTIONS.find((opt) => opt.value === 'HACKATHON');
    expect(hackathon?.label).toBe('Maratona');
    for (const option of ACTIVITY_TYPE_OPTIONS) {
      expect(option.label).toBe(ACTIVITY_TYPE_LABELS[option.value]);
      expect(option.label).not.toMatch(/Hackathon/i);
    }
  });

  it('exibe o banner "evento no ar" apenas em BEFORE com todos os passos concluídos', () => {
    expect(showsLaunchPath('BEFORE', { completed: 4, total: 4 })).toBe(false);
    expect(showsEventLiveBanner('BEFORE', { completed: 4, total: 4 })).toBe(true);

    expect(showsEventLiveBanner('DRAFT', { completed: 4, total: 4 })).toBe(false);
    expect(showsEventLiveBanner('BEFORE', { completed: 3, total: 4 })).toBe(false);
    expect(showsEventLiveBanner('DURING', { completed: 4, total: 4 })).toBe(false);
    expect(showsEventLiveBanner('AFTER', { completed: 4, total: 4 })).toBe(false);
    expect(showsEventLiveBanner('CANCELED', { completed: 4, total: 4 })).toBe(false);
  });

  it('serializa e reconstrói com segurança o aviso de criação sem refletir texto livre da URL', () => {
    const plain = buildEventCreatedQuery(null, false);
    expect(parseEventCreatedNotice(Object.fromEntries(plain.entries()))).toBe('Evento criado.');

    const withTemplate = buildEventCreatedQuery(
      {
        template: 'WORKSHOP_RAPIDO',
        pageBlocks: 6,
        certificateCreated: true,
        trackCreated: false,
        plan: { page: 'CREATE', certificate: 'CREATE', track: 'SKIP_NOT_APPLICABLE' },
        failed: [],
      },
      true,
    );
    const parsed = parseEventCreatedNotice(Object.fromEntries(withTemplate.entries()));
    expect(parsed).toContain('Evento criado.');
    expect(parsed).toContain('Template Workshop Rápido');
    expect(parsed).toContain('página em rascunho com 6 blocos');
    expect(parsed).toContain('modelo de certificado criado');

    expect(parseEventCreatedNotice({ tpl: 'WORKSHOP_RAPIDO' })).toBeNull();
    expect(parseEventCreatedNotice({ criado: '1', tpl: '<script>alert(1)</script>' })).toBe('Evento criado.');
  });

  it('separa o título da aba de perfil no portal do palestrante do perfil público do participante', () => {
    expect(SPEAKER_PORTAL_TAB_LABELS.perfil).toBe('Ficha de palestrante');
  });
});
