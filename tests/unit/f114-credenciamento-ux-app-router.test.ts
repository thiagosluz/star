import { describe, expect, it } from 'vitest';

import {
  buildCheckinHref,
  describeSelfCheckinPolicySummary,
  formatQueueTruncationNotice,
  resolveCheckinQueueStatusFilter,
  resolveCheckinTab,
} from '@/domain/events/checkin-console-rules';

describe('FASE 114 — Regras puras do balcão de credenciamento', () => {
  it('resolveCheckinTab aceita apenas autocredenciamento e faz fallback seguro para balcao', () => {
    expect(resolveCheckinTab('autocredenciamento')).toBe('autocredenciamento');
    expect(resolveCheckinTab('balcao')).toBe('balcao');
    expect(resolveCheckinTab('outra-coisa')).toBe('balcao');
    expect(resolveCheckinTab(undefined)).toBe('balcao');
  });

  it('resolveCheckinQueueStatusFilter aceita pending e inside com fallback em all', () => {
    expect(resolveCheckinQueueStatusFilter('pending')).toBe('pending');
    expect(resolveCheckinQueueStatusFilter('inside')).toBe('inside');
    expect(resolveCheckinQueueStatusFilter('invalido')).toBe('all');
    expect(resolveCheckinQueueStatusFilter(null)).toBe('all');
  });

  it('buildCheckinHref preserva evento e limpa filtros de fila ao ir para autocredenciamento', () => {
    expect(
      buildCheckinHref({
        tenantSlug: 'ufba-demo',
        eventId: 'ev-1',
        tab: 'autocredenciamento',
        query: 'maria',
        status: 'inside',
      }),
    ).toBe('/t/ufba-demo/credenciamento?evento=ev-1&aba=autocredenciamento');

    expect(
      buildCheckinHref({
        tenantSlug: 'ufba-demo',
        eventId: 'ev-1',
        tab: 'balcao',
        query: 'joão',
        status: 'pending',
      }),
    ).toBe('/t/ufba-demo/credenciamento?evento=ev-1&q=jo%C3%A3o&situacao=pending');
  });

  it('formatQueueTruncationNotice só anuncia quando total excede a janela renderizada', () => {
    expect(formatQueueTruncationNotice(60, 60)).toBeNull();
    expect(formatQueueTruncationNotice(12, 10)).toBeNull();
    expect(formatQueueTruncationNotice(60, 145)).toBe(
      'Mostrando os 60 primeiros de 145 registros — refine pela busca acima.',
    );
  });

  it('describeSelfCheckinPolicySummary resume estado ativo/inativo e GPS em 1 frase', () => {
    expect(
      describeSelfCheckinPolicySummary({
        enabled: false,
        hasEventCoordinates: false,
        requireGeo: true,
        geoRadiusMeters: 200,
        blockConcurrentActivity: true,
        requireEventArrivalBeforeActivity: false,
      }),
    ).toBe('Autocredenciamento desativado neste evento.');

    expect(
      describeSelfCheckinPolicySummary({
        enabled: true,
        hasEventCoordinates: true,
        requireGeo: true,
        geoRadiusMeters: 250,
        blockConcurrentActivity: true,
        requireEventArrivalBeforeActivity: true,
      }),
    ).toBe('GPS ativo (raio 250 m) · anti-ubiquidade ON · exige portaria prévia');
  });
});

// FASE 175: as "catracas estruturais" desta fase buscavam texto nos .tsx do balcão
// (posição de `monitor-feedback` antes de `<ScanGate`, `lastActionKind`, `incluirPin=1`).
// O balcão é usado de verdade em tests/componentes/fila-do-balcao.test.tsx e nos E2E de
// credenciamento (tests/e2e/f114-*.spec.ts); as regras puras acima continuam aqui.
