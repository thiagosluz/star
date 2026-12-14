import { describe, expect, it } from 'vitest';

import { parseMobileCheckinSearchQuery } from '@/domain/mobile/mobile-checkin-rules';
import {
  mapFavoriteErrorToMobileCode,
  mapTaskErrorToMobileCode,
  parseMobileRequiredUuidParam,
} from '@/domain/mobile/mobile-participant-rules';

describe('FASE 191 — Regras puras da API Mobile v1 (Sprint 3)', () => {
  it('parseMobileCheckinSearchQuery exige ao menos 2 caracteres e limita a 100', () => {
    expect(parseMobileCheckinSearchQuery(null).ok).toBe(false);
    expect(parseMobileCheckinSearchQuery(' ').ok).toBe(false);
    expect(parseMobileCheckinSearchQuery('a').ok).toBe(false);
    expect(parseMobileCheckinSearchQuery('a'.repeat(101)).ok).toBe(false);

    const valid = parseMobileCheckinSearchQuery('  Maria Silva  ');
    expect(valid).toEqual({ ok: true, data: 'Maria Silva' });
  });

  it('parseMobileRequiredUuidParam valida UUID obrigatório de rota', () => {
    expect(parseMobileRequiredUuidParam('', 'Missão').ok).toBe(false);
    expect(parseMobileRequiredUuidParam('nao-uuid', 'Missão').ok).toBe(false);

    const id = '0195a3d4-7e12-7000-8000-000000000010';
    expect(parseMobileRequiredUuidParam(` ${id} `, 'Missão')).toEqual({
      ok: true,
      id,
    });
  });

  it('mapeia erros de missão e favorito para códigos da API Mobile v1', () => {
    expect(mapTaskErrorToMobileCode('NOT_FOUND')).toBe('NOT_FOUND');
    expect(mapTaskErrorToMobileCode('NOT_CLAIMABLE')).toBe('CONFLICT');
    expect(mapTaskErrorToMobileCode('INTERNAL')).toBe('INTERNAL_ERROR');

    expect(mapFavoriteErrorToMobileCode('INVALID_INPUT')).toBe('INVALID_INPUT');
    expect(mapFavoriteErrorToMobileCode('ACTIVITY_NOT_AVAILABLE')).toBe('NOT_FOUND');
    expect(mapFavoriteErrorToMobileCode('INTERNAL')).toBe('INTERNAL_ERROR');
  });
});
