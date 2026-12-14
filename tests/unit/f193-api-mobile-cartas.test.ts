import { describe, expect, it } from 'vitest';

import {
  mapCardErrorToMobileCode,
  mapCardShareErrorToMobileCode,
  mapCardTradeErrorToMobileCode,
  parseMobileCardTradeMode,
} from '@/domain/mobile/mobile-participant-rules';

describe('FASE 193 — Regras puras das rotas mobile de cartas (ADR-692)', () => {
  it('parseMobileCardTradeMode aceita apenas XP ou FOIL', () => {
    expect(parseMobileCardTradeMode('XP')).toMatchObject({ ok: true, mode: 'XP' });
    expect(parseMobileCardTradeMode('FOIL')).toMatchObject({ ok: true, mode: 'FOIL' });
    expect(parseMobileCardTradeMode('OUTRO').ok).toBe(false);
    expect(parseMobileCardTradeMode(null).ok).toBe(false);
  });

  it('mapeia erros de destaque, troca e compartilhamento para códigos HTTP v1', () => {
    expect(mapCardErrorToMobileCode('NOT_OWNED')).toBe('NOT_FOUND');
    expect(mapCardErrorToMobileCode('PIN_LIMIT')).toBe('CONFLICT');
    expect(mapCardTradeErrorToMobileCode('NOT_FOUND')).toBe('NOT_FOUND');
    expect(mapCardTradeErrorToMobileCode('NOT_ENOUGH')).toBe('CONFLICT');
    expect(mapCardShareErrorToMobileCode('NOT_OWNED')).toBe('NOT_FOUND');
    expect(mapCardShareErrorToMobileCode('INVALID_VALIDITY')).toBe('INVALID_INPUT');
  });
});
