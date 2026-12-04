/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  FASE 163 — Verso Personalizável e Giro 3D do Crachá Virtual
 *
 *  Valida:
 *   1. `readEventBadgeBack` opera em modo fail-open (eventos antigos → `enabled: false`).
 *   2. `sanitizeBadgeBackInput` bloqueia URLs XSS, aplica clamp e faz fallback de `CUSTOM_ART` sem arte.
 *   3. `hasBadgeBackContent` identifica presença de conteúdo útil no verso.
 *   4. `globals.css` define `.badge-flip-scene`/`.badge-flip-card` com fallback `prefers-reduced-motion`.
 *   5. Integração completa: `own-badge.tsx`, `badge-back-face.tsx` e `dados/page.tsx`.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { describe, expect, it } from 'vitest';

import {
  DEFAULT_BADGE_BACK_CONFIG,
  hasBadgeBackContent,
  readEventBadgeBack,
  sanitizeBadgeBackInput,
} from '@/domain/events/badge-back-rules';

describe('FASE 163 — Domínio do Verso do Crachá Virtual (badge-back-rules)', () => {
  it('lê settings ausentes ou corrompidos em modo fail-open mantendo o verso desativado', () => {
    expect(readEventBadgeBack(null)).toEqual(DEFAULT_BADGE_BACK_CONFIG);
    expect(readEventBadgeBack({})).toEqual(DEFAULT_BADGE_BACK_CONFIG);
    expect(readEventBadgeBack({ badgeBack: 'invalido' })).toEqual(DEFAULT_BADGE_BACK_CONFIG);
  });

  it('sanitiza URLs, faz fallback de CUSTOM_ART sem imagem e limita textos longos', () => {
    const fallback = sanitizeBadgeBackInput({
      enabled: true,
      style: 'CUSTOM_ART',
      backgroundImageUrl: 'javascript:alert(1)',
      sponsorLogoUrl: '//evil.example/logo.png',
      headline: 'A'.repeat(120),
      wifiNetwork: '  Koveno-5G  ',
      wifiPassword: '  senha2026  ',
      infoNote: 'B'.repeat(300),
      foilEffect: true,
    });

    expect(fallback.enabled).toBe(true);
    expect(fallback.style).toBe('THEME_GRADIENT');
    expect(fallback.backgroundImageUrl).toBeNull();
    expect(fallback.sponsorLogoUrl).toBeNull();
    expect(fallback.headline).toHaveLength(80);
    expect(fallback.infoNote).toHaveLength(240);
    expect(fallback.wifiNetwork).toBe('Koveno-5G');
    expect(fallback.wifiPassword).toBe('senha2026');
    expect(fallback.foilEffect).toBe(true);

    const customArt = sanitizeBadgeBackInput({
      enabled: true,
      style: 'CUSTOM_ART',
      backgroundImageUrl: '/api/media/arte-congresso.webp',
    });
    expect(customArt.style).toBe('CUSTOM_ART');
    expect(customArt.backgroundImageUrl).toBe('/api/media/arte-congresso.webp');
  });

  it('detecta corretamente quando há conteúdo configurado no verso', () => {
    expect(hasBadgeBackContent(DEFAULT_BADGE_BACK_CONFIG)).toBe(false);
    expect(
      hasBadgeBackContent({
        ...DEFAULT_BADGE_BACK_CONFIG,
        wifiNetwork: 'UFBA-Eventos',
      }),
    ).toBe(true);
  });
});

// FASE 175: o giro do crachá é usado no navegador em tests/e2e/f163-verso-cracha-virtual.spec.ts
// (frente → verso → frente). A regra do movimento reduzido no CSS foi para
// tests/unit/catracas-de-codigo.test.ts; a busca de `BadgeBackFace` no .tsx saiu.
