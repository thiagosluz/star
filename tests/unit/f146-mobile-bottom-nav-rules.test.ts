/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  UNITÁRIOS — FASE 146: Navegação Inferior Mobile (ADR-545)
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { describe, expect, it } from 'vitest';

import {
  buildMobileBottomNavItems,
  isMobileBottomNavItemActive,
} from '@/domain/navigation/mobile-bottom-nav-rules';

describe('FASE 146 — buildMobileBottomNavItems e estado ativo (ADR-545)', () => {
  it('participante recebe 5 atalhos com Agenda, Crachá, Inscrições e Conquistas', () => {
    const items = buildMobileBottomNavItems({ tenantSlug: 'ufba', canCheckIn: false });
    expect(items.map((item) => item.key)).toEqual([
      'dashboard',
      'agenda',
      'badge',
      'registrations',
      'achievements',
    ]);
    expect(items.find((item) => item.key === 'agenda')?.href).toBe('/t/ufba/minha-agenda');
    expect(items.find((item) => item.key === 'badge')?.href).toBe('/t/ufba/meu-cracha');
  });

  it('equipe de operação (canCheckIn) troca o 4º atalho para Balcão (/credenciamento)', () => {
    const items = buildMobileBottomNavItems({ tenantSlug: 'ufba', canCheckIn: true });
    expect(items.map((item) => item.key)).toEqual([
      'dashboard',
      'agenda',
      'badge',
      'checkin',
      'achievements',
    ]);
    expect(items.find((item) => item.key === 'checkin')?.href).toBe('/t/ufba/credenciamento');
  });

  it('isMobileBottomNavItemActive usa correspondência exata no Painel e prefixo nas demais rotas', () => {
    const dashboard = { href: '/t/ufba/dashboard', exact: true };
    expect(isMobileBottomNavItemActive('/t/ufba/dashboard', dashboard)).toBe(true);
    expect(isMobileBottomNavItemActive('/t/ufba/dashboard/sub', dashboard)).toBe(false);

    const checkin = { href: '/t/ufba/credenciamento' };
    expect(isMobileBottomNavItemActive('/t/ufba/credenciamento', checkin)).toBe(true);
    expect(isMobileBottomNavItemActive('/t/ufba/credenciamento/crachas', checkin)).toBe(true);
    expect(isMobileBottomNavItemActive('/t/ufba/credenciamento-outro', checkin)).toBe(false);
  });
});
