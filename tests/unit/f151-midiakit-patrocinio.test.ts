/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  FASE 151 (ADR-550) — Mídia Kit de Patrocínio: Regras Puras de Domínio
 *
 *  Valida:
 *    1. `defaultMediaKitContent` e `readMediaKitContent` (tolerância a JSON torto,
 *       clamping de percentuais e bloqueio de URL `javascript:`);
 *    2. `sanitizeMediaKitColor` (allowlist hex/oklch contra injeção CSS);
 *    3. `buildWhatsAppUrl` (normalização DDI 55 e recusa de telefones curtos);
 *    4. `normalizeDemographicBars` e `formatCompactNumber`.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { describe, expect, it } from 'vitest';

import {
  MEDIA_KIT_DEFAULT_COLORS,
  buildWhatsAppUrl,
  defaultMediaKitContent,
  formatCompactNumber,
  isMediaKitLayout,
  normalizeDemographicBars,
  readMediaKitContent,
  sanitizeMediaKitColor,
  sanitizeMediaKitUrl,
} from '../../src/domain/sponsors/media-kit-rules';

describe('FASE 151 — media-kit-rules', () => {
  it('defaultMediaKitContent preenche os 6 blocos com seed do evento', () => {
    const content = defaultMediaKitContent({
      brandName: 'Congresso de IA 2026',
      location: 'Salvador, BA',
      eventPeriodLabel: '10 a 12 de novembro de 2026',
    });

    expect(content.profile.brandName).toBe('Congresso de IA 2026');
    expect(content.profile.location).toBe('Salvador, BA');
    expect(content.demographics.ageGroups.length).toBeGreaterThan(0);
    expect(content.commercial.packages.length).toBeGreaterThan(0);
    expect(content.contact.enableInquiryForm).toBe(true);
  });

  it('readMediaKitContent tolera JSON corrompido, bloqueia javascript: e limita percentuais', () => {
    const malformed = readMediaKitContent('não-é-objeto');
    expect(malformed.profile.brandName).toBe('Evento em destaque');

    const sanitized = readMediaKitContent({
      profile: { brandName: 'Evento Seguro' },
      metrics: { expectedAudience: -50, engagementRate: 180 },
      socials: [
        { platform: 'instagram', handle: '@ok', url: 'javascript:alert(1)', followers: 1200 },
        { platform: 'linkedin', handle: 'empresa', url: 'https://linkedin.com/company/x', followers: 500 },
      ],
      demographics: {
        ageGroups: [{ label: '18-24', percent: 150 }],
      },
    });

    expect(sanitized.metrics.expectedAudience).toBe(0);
    expect(sanitized.metrics.engagementRate).toBe(100);
    expect(sanitized.socials[0]?.url).toBe('');
    expect(sanitized.socials[1]?.url).toBe('https://linkedin.com/company/x');
    expect(sanitized.demographics.ageGroups[0]?.percent).toBe(100);
  });

  it('sanitizeMediaKitColor aceita hex/oklch válidos e recusa injeção CSS', () => {
    expect(sanitizeMediaKitColor('#3525cd', '#000000')).toBe('#3525cd');
    expect(sanitizeMediaKitColor('oklch(0.6 0.2 260)', '#000000')).toBe('oklch(0.6 0.2 260)');
    expect(sanitizeMediaKitColor('red; background:url(x)', MEDIA_KIT_DEFAULT_COLORS.primary)).toBe(
      MEDIA_KIT_DEFAULT_COLORS.primary,
    );
    expect(sanitizeMediaKitUrl('/api/media/abc')).toBe('/api/media/abc');
    expect(sanitizeMediaKitUrl('//evil.test/x')).toBe('');
  });

  it('buildWhatsAppUrl normaliza DDI 55 e recusa números inválidos', () => {
    const url = buildWhatsAppUrl('(71) 99988-7766', 'Congresso UFBA');
    expect(url).toContain('https://wa.me/5571999887766?text=');
    expect(url).toContain('Congresso%20UFBA');

    expect(buildWhatsAppUrl('12345', 'Congresso')).toBeNull();
    expect(buildWhatsAppUrl('', 'Congresso')).toBeNull();
  });

  it('normalizeDemographicBars, formatCompactNumber e isMediaKitLayout funcionam nas bordas', () => {
    const bars = normalizeDemographicBars([
      { label: 'A', percent: 50 },
      { label: 'B', percent: 25 },
      { label: 'C', percent: 0 },
    ]);
    expect(bars.map((b) => b.widthPct)).toEqual([100, 50, 0]);

    expect(formatCompactNumber(15_000)).toBe('15 mil');
    expect(formatCompactNumber(1_200_000)).toBe('1,2 mi');
    expect(isMediaKitLayout('CORPORATE')).toBe(true);
    expect(isMediaKitLayout('UNKNOWN')).toBe(false);
  });
});
