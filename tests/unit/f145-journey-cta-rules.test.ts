/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  UNITÁRIOS — FASE 145: Fechamento de Jornadas e CTA Consciente (ADR-544)
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { describe, expect, it } from 'vitest';

import { resolveEventHeroCta } from '@/domain/events/journey-cta-rules';

const BASE = {
  eventId: '01950000-0000-7000-8000-000000000010',
  eventSlug: 'congresso-2026',
  windowOpen: true,
  windowMessage: 'Inscrições encerradas',
};

describe('FASE 145 — resolveEventHeroCta (ADR-544)', () => {
  it('visitante não inscrito com janela aberta recebe CTA "Inscrever-se no evento"', () => {
    const cta = resolveEventHeroCta({ ...BASE, viewerStatus: null });
    expect(cta).toEqual({
      kind: 'REGISTER',
      badgeLabel: null,
      primaryLabel: 'Inscrever-se no evento',
      primaryPath: '/eventos/congresso-2026/inscricao',
      secondaryLabel: null,
      secondaryPath: null,
    });
  });

  it('inscrito confirmado ou presente recebe CTA direto para "Ver meu crachá" e "Minhas inscrições"', () => {
    const confirmed = resolveEventHeroCta({ ...BASE, viewerStatus: 'CONFIRMED' });
    expect(confirmed.kind).toBe('REGISTERED');
    expect(confirmed.badgeLabel).toBe('Você já está inscrito');
    expect(confirmed.primaryLabel).toBe('Ver meu crachá');
    expect(confirmed.primaryPath).toBe(`/meu-cracha?evento=${BASE.eventId}`);
    expect(confirmed.secondaryPath).toBe('/minhas-inscricoes');

    const attended = resolveEventHeroCta({ ...BASE, viewerStatus: 'ATTENDED' });
    expect(attended.badgeLabel).toBe('Presença registrada');
    expect(attended.primaryLabel).toBe('Ver meu crachá');
  });

  it('vaga pendente ou lista de espera direcionam para acompanhamento em Minhas inscrições e Minha agenda', () => {
    const pending = resolveEventHeroCta({ ...BASE, viewerStatus: 'PENDING' });
    expect(pending.kind).toBe('REGISTERED');
    expect(pending.primaryLabel).toBe('Acompanhar confirmação');
    expect(pending.primaryPath).toBe('/minhas-inscricoes');
    expect(pending.secondaryPath).toBe('/minha-agenda');

    const waitlisted = resolveEventHeroCta({ ...BASE, viewerStatus: 'WAITLISTED' });
    expect(waitlisted.kind).toBe('REGISTERED');
    expect(waitlisted.primaryLabel).toBe('Acompanhar fila');
    expect(waitlisted.primaryPath).toBe('/minhas-inscricoes');
  });

  it('visitante não inscrito com janela fechada vê apenas o selo de encerramento', () => {
    const closed = resolveEventHeroCta({
      ...BASE,
      windowOpen: false,
      viewerStatus: null,
    });
    expect(closed).toEqual({
      kind: 'CLOSED',
      badgeLabel: 'Inscrições encerradas',
      primaryLabel: null,
      primaryPath: null,
      secondaryLabel: null,
      secondaryPath: null,
    });
  });
});
