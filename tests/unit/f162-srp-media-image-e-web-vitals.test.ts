/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  FASE 162 — Onda 3: Fatiamento SRP, `<MediaImage />` e Web Vitals Budgets
 *
 *  Valida:
 *   1. `sanitizeMediaImageSrc` aceita rotas internas/HTTP(S)/data:image seguro e bloqueia XSS/protocol-relative.
 *   2. `resolveMediaImageLoading` distingue `priority: true` vs `false`.
 *   3. `evaluateWebVitalsBudget` aprova amostras dentro do budget e lista violações reais.
 *   4. Catraca SRP: `platform-forms.tsx`, `account-forms.tsx` e todos os 11 submódulos <= 300 linhas.
 *   5. `MediaImage` é Server-safe (sem `'use client'`) e reexportado em `@/components/ui`.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  resolveMediaImageLoading,
  sanitizeMediaImageSrc,
} from '@/domain/ui/media-image-rules';
import {
  DEFAULT_WEB_VITALS_BUDGET,
  evaluateWebVitalsBudget,
} from '@/domain/performance/web-vitals-rules';

const ROOT = process.cwd();

describe('FASE 162 — Domínio de MediaImage (media-image-rules)', () => {
  it('sanitiza URLs de mídia aceitando caminhos relativos seguros e bloqueando esquemas maliciosos', () => {
    expect(sanitizeMediaImageSrc('/api/media/abc.webp')).toBe('/api/media/abc.webp');
    expect(sanitizeMediaImageSrc('https://cdn.koveno.app/logo.png')).toBe(
      'https://cdn.koveno.app/logo.png',
    );
    expect(sanitizeMediaImageSrc('data:image/png;base64,iVBORw0KGgo=')).toBe(
      'data:image/png;base64,iVBORw0KGgo=',
    );

    expect(sanitizeMediaImageSrc('')).toBeNull();
    expect(sanitizeMediaImageSrc(null)).toBeNull();
    expect(sanitizeMediaImageSrc('//evil.example/x.png')).toBeNull();
    expect(sanitizeMediaImageSrc('javascript:alert(1)')).toBeNull();
    expect(sanitizeMediaImageSrc('data:text/html;base64,PHNjcmlwdD4=')).toBeNull();
  });

  it('resolve atributos de carregamento conforme prioridade (above-the-fold vs lazy)', () => {
    expect(resolveMediaImageLoading(false)).toEqual({
      loading: 'lazy',
      decoding: 'async',
      fetchPriority: 'auto',
    });
    expect(resolveMediaImageLoading(true)).toEqual({
      loading: 'eager',
      decoding: 'sync',
      fetchPriority: 'high',
    });
  });
});

describe('FASE 162 — Budgets de Core Web Vitals (web-vitals-rules)', () => {
  it('aprova rotas dentro do teto e reporta violações de LCP, CLS e TTFB', () => {
    const ok = evaluateWebVitalsBudget({
      route: '/',
      lcpMs: 1_120,
      cls: 0.01,
      ttfbMs: 180,
    });
    expect(ok).toEqual({ ok: true, violations: [] });

    const fail = evaluateWebVitalsBudget({
      route: '/eventos',
      lcpMs: DEFAULT_WEB_VITALS_BUDGET.maxLcpMs + 300,
      cls: 0.25,
      ttfbMs: DEFAULT_WEB_VITALS_BUDGET.maxTtfbMs + 200,
    });
    expect(fail.ok).toBe(false);
    expect(fail.violations).toHaveLength(3);
  });
});

describe('FASE 162 — Catracas SRP e MediaImage', () => {
  it('mantém platform-forms, account-forms e seus 11 submódulos abaixo de 300 linhas', () => {
    const files = [
      'src/components/platform/platform-forms.tsx',
      'src/components/platform/forms/platform-form-primitives.tsx',
      'src/components/platform/forms/provision-tenant-form.tsx',
      'src/components/platform/forms/tenant-status-profile-forms.tsx',
      'src/components/platform/forms/tenant-plan-member-forms.tsx',
      'src/components/platform/forms/superadmin-access-forms.tsx',
      'src/components/account/account-forms.tsx',
      'src/components/account/forms/account-feedback.tsx',
      'src/components/account/forms/account-profile-email-forms.tsx',
      'src/components/account/forms/account-avatar-field.tsx',
      'src/components/account/forms/account-password-form.tsx',
      'src/components/account/forms/account-two-factor-panel.tsx',
      'src/components/account/forms/account-deletion-form.tsx',
    ];

    for (const rel of files) {
      const full = path.join(ROOT, rel);
      expect(fs.existsSync(full), `Falta ${rel}`).toBe(true);
      const lineCount = fs.readFileSync(full, 'utf8').split(/\r?\n/).length;
      expect(lineCount, `${rel} tem ${lineCount} linhas (teto 300)`).toBeLessThanOrEqual(300);
    }
  });

  it('mantém MediaImage como componente server-safe reexportado em @/components/ui', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/components/ui/media-image.tsx'), 'utf8');
    expect(src.slice(0, 120)).not.toMatch(/^['"]use client['"]/m);
    expect(src).toContain('sanitizeMediaImageSrc');

    const barrel = fs.readFileSync(path.join(ROOT, 'src/components/ui/index.ts'), 'utf8');
    expect(barrel).toContain("from './media-image'");
  });
});
