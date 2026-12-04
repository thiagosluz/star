
import { describe, expect, it } from 'vitest';

import {
  checkinContextKey,
  describeManualQueueTarget,
  describeParticipantContextEnrollment,
} from '@/domain/events/checkin-console-rules';

describe('FASE 115 — Regras puras de contexto sincronizado e vínculo na fila manual', () => {
  it('checkinContextKey devolve EVENT para portaria e o UUID quando o contexto é ACTIVITY', () => {
    expect(checkinContextKey({ kind: 'EVENT', activityId: null })).toBe('EVENT');
    expect(checkinContextKey({ kind: 'EVENT', activityId: 'act-1' })).toBe('EVENT');
    expect(checkinContextKey({ kind: 'ACTIVITY', activityId: 'act-1' })).toBe('act-1');
    expect(checkinContextKey({ kind: 'ACTIVITY', activityId: null })).toBe('EVENT');
  });

  it('describeManualQueueTarget descreve claramente Portaria vs Atividade aberta ou restrita', () => {
    const portaria = describeManualQueueTarget({ kind: 'EVENT' });
    expect(portaria.badgeLabel).toBe('Portaria');
    expect(portaria.targetTitle).toContain('Portaria do evento');

    const aberta = describeManualQueueTarget({
      kind: 'ACTIVITY',
      activityTitle: 'Cerimônia de abertura',
      requiresRegistration: false,
    });
    expect(aberta.badgeLabel).toBe('Atividade');
    expect(aberta.targetTitle).toBe('Atividade: Cerimônia de abertura');
    expect(aberta.helperText).toContain('Atividade aberta');

    const restrita = describeManualQueueTarget({
      kind: 'ACTIVITY',
      activityTitle: 'Minicurso de Rust',
      requiresRegistration: true,
    });
    expect(restrita.helperText).toContain('inscrição prévia');
  });

  it('describeParticipantContextEnrollment classifica inscrito, atividade aberta e presença avulsa', () => {
    expect(
      describeParticipantContextEnrollment({
        contextKind: 'ACTIVITY',
        activityId: 'act-rust',
        requiresRegistration: true,
        hasEventRegistration: true,
        registeredActivityIds: ['act-rust'],
        activityTitles: ['Minicurso de Rust'],
        fallbackActivityTitle: 'Minicurso de Rust',
      }),
    ).toEqual({
      label: 'Inscrito nesta atividade',
      tone: 'success',
    });

    expect(
      describeParticipantContextEnrollment({
        contextKind: 'ACTIVITY',
        activityId: 'act-cerimonia',
        requiresRegistration: false,
        hasEventRegistration: true,
        registeredActivityIds: ['act-rust'],
        activityTitles: ['Minicurso de Rust'],
        fallbackActivityTitle: 'Minicurso de Rust',
      }),
    ).toEqual({
      label: 'Atividade aberta do evento',
      tone: 'neutral',
    });

    expect(
      describeParticipantContextEnrollment({
        contextKind: 'ACTIVITY',
        activityId: 'act-oficina',
        requiresRegistration: true,
        hasEventRegistration: true,
        registeredActivityIds: [],
        activityTitles: [],
        fallbackActivityTitle: null,
      }),
    ).toEqual({
      label: 'Sem inscrição nesta atividade (presença avulsa)',
      tone: 'warning',
    });

    expect(
      describeParticipantContextEnrollment({
        contextKind: 'EVENT',
        activityId: null,
        requiresRegistration: false,
        hasEventRegistration: true,
        registeredActivityIds: ['act-1', 'act-2'],
        activityTitles: ['Oficina 1', 'Oficina 2'],
        fallbackActivityTitle: 'Oficina 1',
      }),
    ).toEqual({
      label: 'evento · +2 atividades',
      tone: 'neutral',
    });
  });
});

// FASE 175: as "catracas estruturais" desta fase buscavam `CHECKIN_CONTEXT_EVENT` e
// `max-h-[520px]` no texto. A troca de contexto do monitor mudando o alvo da fila é
// provada pelo uso em tests/componentes/fila-do-balcao.test.tsx.
