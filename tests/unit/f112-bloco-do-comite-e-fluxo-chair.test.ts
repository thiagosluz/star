/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  TESTES UNITÁRIOS E CATRACAS DE FONTE — FASE 112
 *  Bloco do Comitê Científico (`CHAIR`) no Painel e Fechamento do Fluxo Editorial
 * ═══════════════════════════════════════════════════════════════════════════════
 */

import { describe, expect, it } from 'vitest';

import {
  DASHBOARD_BLOCK_META,
  dashboardBlockHref,
  dashboardBlocksFor,
  type DashboardSubject,
} from '../../src/domain/platform/dashboard-blocks';
import { EVENT_AREAS } from '../../src/domain/events/event-areas';
import {
  THEME_COLOR_PRESETS,
  colorSchema,
  toColorPickerHex,
} from '../../src/domain/events/landing-page';
import { PERMISSIONS, ROLE_PERMISSIONS } from '../../src/domain/rbac/permissions';

function subject(overrides: Partial<DashboardSubject> = {}): DashboardSubject {
  return {
    roles: [],
    hasDeadlineAction: false,
    hasSpeakerProfile: false,
    hasSponsorLink: false,
    hasPendingInvite: false,
    ...overrides,
  };
}

describe('FASE 112 — Bloco do Comitê Científico (CHAIR) e Fluxo Editorial', () => {
  describe('1. Domínio do painel: separação entre comite (/comite) e pareceres (/revisoes)', () => {
    it('declara o bloco comite apontando para /comite com título e descrição próprios', () => {
      expect(DASHBOARD_BLOCK_META.comite).toEqual({
        path: '/comite',
        title: 'Pareceres e decisões',
        description: 'Trabalhos recebidos, distribuição de revisores e decisões das chamadas.',
      });
      expect(dashboardBlockHref('comite', 'ufba-2026')).toBe('/t/ufba-2026/comite');
    });

    it('CHAIR isolado vê participacao, submissoes e comite — e NÃO vê pareceres (/revisoes vazio)', () => {
      const plano = dashboardBlocksFor(subject({ roles: ['CHAIR'] }));
      expect(plano.blocks).toEqual(['participacao', 'submissoes', 'comite']);
      expect(plano.hidden).toBe(0);
    });

    it('REVIEWER isolado vê apenas pareceres (/revisoes) — e NÃO vê comite', () => {
      const plano = dashboardBlocksFor(subject({ roles: ['REVIEWER'] }));
      expect(plano.blocks).toEqual(['pareceres']);
      expect(plano.hidden).toBe(0);
    });

    it('CHAIR + REVIEWER acumulados veem AMBOS os blocos: comite (/comite) e pareceres (/revisoes)', () => {
      const plano = dashboardBlocksFor(subject({ roles: ['CHAIR', 'REVIEWER'] }));
      expect(plano.blocks).toEqual(['participacao', 'submissoes', 'comite', 'pareceres']);
      expect(plano.hidden).toBe(0);
    });

    it('OWNER, ADMIN e ORGANIZER não ganham comite — e pareceres só com atribuição (F185)', () => {
      expect(dashboardBlocksFor(subject({ roles: ['OWNER'] })).blocks).toEqual([
        'gestao',
        'participacao',
        'submissoes',
        'equipe',
      ]);
      expect(dashboardBlocksFor(subject({ roles: ['ADMIN'] })).blocks).toEqual([
        'gestao',
        'participacao',
        'submissoes',
        'equipe',
      ]);
      expect(dashboardBlocksFor(subject({ roles: ['ORGANIZER'] })).blocks).toEqual([
        'gestao',
        'equipe',
      ]);
      expect(
        dashboardBlocksFor(subject({ roles: ['ORGANIZER'], hasReviewAssignments: true })).blocks,
      ).toEqual(['gestao', 'pareceres', 'equipe']);
    });
  });

  // FASE 175: as seções 2 e 4 e a metade de "página" da 3 buscavam texto nas páginas
  // (`visible('comite') ? listSubmissionsForChair`, `chair-proceedings-links`). O que
  // elas queriam provar — o CHAIR vê o bloco com contagem real, chega aos Anais e
  // publica — é o que tests/e2e/f112-bloco-do-comite-e-fluxo-chair.spec.ts faz.

  describe('3. Permissão de curadoria de Anais (submission:decide) e ponte /comite ↔ /anais', () => {
    it('CHAIR, ORGANIZER, ADMIN e OWNER possuem submission:decide no catálogo RBAC', () => {
      expect(ROLE_PERMISSIONS.CHAIR).toContain(PERMISSIONS.SUBMISSION_DECIDE);
      expect(ROLE_PERMISSIONS.ORGANIZER).toContain(PERMISSIONS.SUBMISSION_DECIDE);
      expect(ROLE_PERMISSIONS.ADMIN).toContain(PERMISSIONS.SUBMISSION_DECIDE);
      expect(ROLE_PERMISSIONS.OWNER).toContain(PERMISSIONS.SUBMISSION_DECIDE);
    });

    it('a área anais em EVENT_AREAS exige PERMISSIONS.SUBMISSION_DECIDE', () => {
      const areaAnais = EVENT_AREAS.find((a) => a.id === 'anais');
      expect(areaAnais?.permission).toBe(PERMISSIONS.SUBMISSION_DECIDE);
    });
  });

  describe('5. Paletas do tema', () => {
    it('cada preset de cor é válido e o seletor recebe um hex de 6 dígitos', () => {
      for (const presets of Object.values(THEME_COLOR_PRESETS)) {
        expect(presets.length).toBeGreaterThanOrEqual(6);
        for (const preset of presets) {
          expect(colorSchema.safeParse(preset.value).success).toBe(true);
        }
      }
      expect(toColorPickerHex('#1d4ed8', 'primaryColor')).toBe('#1d4ed8');
      expect(toColorPickerHex('#abc', 'primaryColor')).toBe('#aabbcc');
      expect(toColorPickerHex('', 'primaryColor')).toBe('#4f46e5');
      expect(toColorPickerHex('oklch(0.26 0.01 265)', 'secondaryColor')).toBe('#f1f3ff');
    });
  });
});
