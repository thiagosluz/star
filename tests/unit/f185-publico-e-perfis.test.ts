/**
 * FASE 185 — P1 do público, do palestrante, do patrocinador e do revisor (regras puras).
 *
 * Cada bloco prende uma frase que o visitante ou o perfil lia errado no piloto ensaiado
 * (docs/analise-ux-pre-piloto.md). Nenhum teste lê o banco: os serviços que usam estas
 * regras estão em tests/integration/f185-publico-e-perfis.test.ts.
 */
import { describe, expect, it } from 'vitest';

import { buildTenantNav } from '@/components/shell/tenant-nav';
import { eventCoverPlaceholder } from '@/domain/events/event-card-rules';
import {
  INSTITUTION_WIDE_SPONSORSHIP,
  sponsoredEventTitles,
  sponsoredEventsLine,
  sponsorShortcutFact,
} from '@/domain/events/sponsor-area-rules';
import {
  PLATFORM_METRICS_MINIMUMS,
  shouldShowPlatformMetrics,
} from '@/domain/platform/platform-metrics-rules';
import type { Principal, RoleAssignment } from '@/domain/rbac/authorization';
import { evaluateReviewQuorum } from '@/domain/review/affinity';
import { reviewDueSummary } from '@/domain/review/review-deadline-rules';
import { decisionRecordedMessage } from '@/domain/review/review-ux-rules';
import { THEME_MODE_DESCRIPTIONS, THEME_MODES } from '@/lib/theme/theme-mode';

// ─── ADR-660: a faixa de números e o seletor de tema ─────────────────────────────
describe('vitrine da plataforma: números que depõem a favor', () => {
  const acima = { totalTenants: 12, totalEvents: 140, totalRegistrations: 9_000, totalCertificates: 3_100 };

  it('mostra a faixa quando todos os contadores passam do mínimo', () => {
    expect(shouldShowPlatformMetrics(acima)).toBe(true);
    expect(shouldShowPlatformMetrics(PLATFORM_METRICS_MINIMUMS)).toBe(true);
  });

  it('esconde a faixa INTEIRA se um contador só ficar abaixo — "2+ eventos" depõe contra', () => {
    expect(shouldShowPlatformMetrics({ totalTenants: 2, totalEvents: 2, totalRegistrations: 3, totalCertificates: 4 })).toBe(false);
    expect(shouldShowPlatformMetrics({ ...acima, totalCertificates: 49 })).toBe(false);
    expect(shouldShowPlatformMetrics({ ...acima, totalTenants: 2 })).toBe(false);
  });

  it('a frase de cada opção de tema é curta: ela vira parte do nome do botão', () => {
    for (const modo of THEME_MODES) {
      const frase = THEME_MODE_DESCRIPTIONS[modo];
      expect(frase.length, modo).toBeGreaterThan(0);
      expect(frase.length, modo).toBeLessThanOrEqual(45);
    }
  });
});

// ─── ADR-661: capa sem imagem (o título da aba é catraca de código: catracas-de-codigo) ────────────────────────────────────
describe('cartão de evento sem capa', () => {
  it('a capa mostra o dia e o mês do evento, no fuso pedido', () => {
    // 18/12 às 01:00 UTC ainda é 17/12 em Salvador (UTC−3).
    const inicio = new Date('2026-12-18T01:00:00.000Z');
    expect(eventCoverPlaceholder(inicio, 'America/Bahia')).toEqual({
      day: '17',
      month: 'dez.',
      label: '17 de dezembro',
    });
    expect(eventCoverPlaceholder(inicio, 'UTC').day).toBe('18');
  });
});

// ─── ADR-662: patrocinador e palestrante ─────────────────────────────────────────
describe('área do patrocinador', () => {
  it('o evento do patrocínio vem do patrocinador, da cota e dos QR — sem repetir', () => {
    expect(
      sponsoredEventTitles({
        sponsorEventTitle: 'Congresso',
        tierEventTitle: 'Congresso',
        qrEventTitles: ['Mostra', 'Congresso'],
      }),
    ).toEqual(['Congresso', 'Mostra']);
    expect(sponsoredEventTitles({ sponsorEventTitle: null, tierEventTitle: 'Simpósio', qrEventTitles: [] })).toEqual([
      'Simpósio',
    ]);
  });

  it('sem evento nenhum, o patrocínio é da instituição — não "nenhum evento com QR"', () => {
    expect(sponsoredEventsLine([])).toBe(INSTITUTION_WIDE_SPONSORSHIP);
    expect(sponsoredEventsLine(['Congresso', 'Mostra'])).toBe('Congresso · Mostra');
  });

  it('o atalho do painel só fala de QR quando existe QR', () => {
    expect(sponsorShortcutFact([{ sponsorName: 'Instituto X', eventTitles: ['Congresso'], qrCount: 0 }])).toBe(
      'Instituto X — Congresso',
    );
    expect(sponsorShortcutFact([{ sponsorName: 'Instituto X', eventTitles: ['Congresso'], qrCount: 2 }])).toBe(
      'Instituto X — Congresso · 2 QR codes do estande',
    );
    expect(sponsorShortcutFact([{ sponsorName: 'Instituto X', eventTitles: [], qrCount: 1 }])).toBe(
      'Instituto X — patrocínio da instituição · 1 QR code do estande',
    );
  });
});

describe('a porta do papel vem primeiro no menu', () => {
  const principal = (...assignments: RoleAssignment[]): Principal => ({
    userId: 'u',
    tenantId: 't',
    membershipStatus: 'ACTIVE',
    assignments,
  });
  const participacao = (p: Principal, extra: { hasPendingSpeakerInvite?: boolean; hasSponsorAccess?: boolean } = {}) =>
    buildTenantNav({ tenantSlug: 'ufba', principal: p, ...extra }).find(
      (group) => group.title === 'Minha participação',
    )?.items.map((item) => item.label) ?? [];

  it('o palestrante vê o portal no topo de "Minha participação"', () => {
    const itens = participacao(principal({ role: 'SPEAKER', scope: 'TENANT' }, { role: 'PARTICIPANT', scope: 'TENANT' }));
    expect(itens[0]).toBe('Portal do palestrante');
  });

  it('o convidado a palestrar também — o item é a porta do convite', () => {
    const itens = participacao(principal({ role: 'PARTICIPANT', scope: 'TENANT' }), { hasPendingSpeakerInvite: true });
    expect(itens[0]).toBe('Convite de palestrante');
  });

  it('o dono detém a permissão do portal, mas não é palestrante: o item fica onde estava', () => {
    const itens = participacao(principal({ role: 'OWNER', scope: 'TENANT' }));
    expect(itens).toContain('Portal do palestrante');
    expect(itens[0]).not.toBe('Portal do palestrante');
    expect(itens.at(-1)).toBe('Portal do palestrante');
  });

  it('o patrocinador vinculado vê a área no topo', () => {
    const itens = participacao(principal({ role: 'SPONSOR', scope: 'TENANT' }, { role: 'PARTICIPANT', scope: 'TENANT' }), {
      hasSponsorAccess: true,
    });
    expect(itens[0]).toBe('Área do patrocinador');
  });
});

// ─── ADR-663: quanto falta para o parecer ────────────────────────────────────────
describe('prazo do parecer, contado por dia no fuso do evento', () => {
  const tz = 'America/Bahia';
  // Prazo: fim do dia 18/12 em Salvador (23:59 −03:00).
  const prazo = new Date('2026-12-19T02:59:00.000Z');
  const resumo = (agoraIso: string, hasReview = false) =>
    reviewDueSummary({ dueAt: prazo, hasReview, now: new Date(agoraIso), timeZone: tz });

  it('faltam N dias, vence amanhã, vence hoje', () => {
    expect(resumo('2026-12-10T12:00:00.000Z')).toMatchObject({ tone: 'later', countdown: 'faltam 8 dias' });
    expect(resumo('2026-12-15T12:00:00.000Z')).toMatchObject({ tone: 'soon', countdown: 'faltam 3 dias' });
    expect(resumo('2026-12-17T12:00:00.000Z')).toMatchObject({ tone: 'soon', countdown: 'vence amanhã' });
    // 22h em Salvador do próprio dia 18 (01:00 UTC do 19): ainda é "hoje", não atraso.
    expect(resumo('2026-12-19T01:00:00.000Z')).toMatchObject({ tone: 'today', countdown: 'vence hoje' });
  });

  it('atrasado há N dias, com a data no fuso do evento', () => {
    expect(resumo('2026-12-20T12:00:00.000Z')).toEqual({
      tone: 'overdue',
      countdown: 'atrasado há 2 dias',
      dateLabel: '18/12/2026',
    });
    expect(resumo('2026-12-19T12:00:00.000Z').countdown).toBe('atrasado há 1 dia');
  });

  it('parecer entregue não é cobrado, e sem prazo não há conta', () => {
    expect(resumo('2026-12-30T12:00:00.000Z', true)).toEqual({ tone: 'none', countdown: null, dateLabel: '18/12/2026' });
    expect(reviewDueSummary({ dueAt: null, hasReview: false, now: new Date(), timeZone: tz })).toEqual({
      tone: 'none',
      countdown: null,
      dateLabel: null,
    });
  });
});

// ─── ADR-664: o que o comitê lê ──────────────────────────────────────────────────
describe('decisão e quórum em português', () => {
  it('a confirmação diz a decisão, não o enum', () => {
    expect(decisionRecordedMessage('ACCEPTED')).toBe('Decisão registrada: trabalho aceito.');
    expect(decisionRecordedMessage('REJECTED')).toBe('Decisão registrada: trabalho rejeitado.');
    expect(decisionRecordedMessage('REVISION_REQUESTED')).toBe('Decisão registrada: revisão solicitada ao autor.');
    expect(decisionRecordedMessage('ACCEPTED')).not.toMatch(/[A-Z]{4,}/);
  });

  it('o quórum concorda verbo, substantivo e particípio com o número', () => {
    expect(evaluateReviewQuorum(0, 1).message).toBe('Falta 1 parecer de 1 exigido.');
    expect(evaluateReviewQuorum(0, 2).message).toBe('Faltam 2 pareceres de 2 exigidos.');
    expect(evaluateReviewQuorum(1, 3).message).toBe('Faltam 2 pareceres de 3 exigidos.');
    expect(evaluateReviewQuorum(2, 3).message).toBe('Falta 1 parecer de 3 exigidos.');
  });
});
