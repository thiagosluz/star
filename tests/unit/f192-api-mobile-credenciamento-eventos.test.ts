import { describe, expect, it } from 'vitest';

import {
  buildOfflineRosterSnapshotItem,
  isConfirmedRegistrationStatus,
  computeOfflineRosterExpiresAt,
  isRetryableSyncErrorCode,
  resolveAuthorizedCheckinEventsScope,
} from '@/domain/mobile/mobile-checkin-rules';
import type { Principal } from '@/domain/rbac/authorization';

function makePrincipal(assignments: Principal['assignments']): Principal {
  return {
    userId: 'user-1',
    tenantId: 'tenant-1',
    membershipStatus: 'ACTIVE',
    assignments,
  };
}

describe('FASE 192 — resolveAuthorizedCheckinEventsScope (ADR-691)', () => {
  it('libera todos os eventos da instituição quando o operador possui papel de tenant com registration:checkin', () => {
    const principal = makePrincipal([
      {
        role: 'ORGANIZER',
        scope: 'TENANT',
        eventId: null,
        activityId: null,
        expiresAt: null,
        revokedAt: null,
      },
    ]);

    expect(resolveAuthorizedCheckinEventsScope(principal)).toEqual({ allEvents: true });
  });

  it('restringe aos eventIds ativos quando o operador possui apenas concessões de escopo EVENT', () => {
    const now = new Date('2026-12-14T15:00:00Z');
    const principal = makePrincipal([
      {
        role: 'STAFF',
        scope: 'EVENT',
        eventId: 'ev-ativo',
        activityId: null,
        expiresAt: new Date('2026-12-20T00:00:00Z'),
        revokedAt: null,
      },
      {
        role: 'STAFF',
        scope: 'EVENT',
        eventId: 'ev-revogado',
        activityId: null,
        expiresAt: null,
        revokedAt: new Date('2026-12-10T00:00:00Z'),
      },
      {
        role: 'REVIEWER',
        scope: 'EVENT',
        eventId: 'ev-sem-permissao',
        activityId: null,
        expiresAt: null,
        revokedAt: null,
      },
    ]);

    expect(resolveAuthorizedCheckinEventsScope(principal, now)).toEqual({
      allEvents: false,
      eventIds: ['ev-ativo'],
    });
  });

  it('retorna lista vazia quando nenhuma concessão ativa garante registration:checkin', () => {
    const principal = makePrincipal([
      {
        role: 'PARTICIPANT',
        scope: 'TENANT',
        eventId: null,
        activityId: null,
        expiresAt: null,
        revokedAt: null,
      },
    ]);

    expect(resolveAuthorizedCheckinEventsScope(principal)).toEqual({
      allEvents: false,
      eventIds: [],
    });
  });

  it('isRetryableSyncErrorCode diferencia falhas transitórias de definitivas', () => {
    expect(isRetryableSyncErrorCode('INTERNAL')).toBe(true);
    expect(isRetryableSyncErrorCode('NOT_FOUND')).toBe(false);
    expect(isRetryableSyncErrorCode('ALREADY_REVOKED')).toBe(false);
  });

  it('buildOfflineRosterSnapshotItem minimiza campos e deduplica atividades', () => {
    const item = buildOfflineRosterSnapshotItem({
      userId: 'u-1',
      name: '  Maria Silva  ',
      maskedEmail: 'm****@ufba.br',
      badgeCode: 'CR-1234',
      badgeStatus: 'ACTIVE',
      registeredEvent: true,
      activityIds: ['act-1', 'act-1', 'act-2'],
    });

    expect(item).toEqual({
      userId: 'u-1',
      name: 'Maria Silva',
      maskedEmail: 'm****@ufba.br',
      badgeCode: 'CR-1234',
      badgeState: 'ACTIVE',
      registeredEvent: true,
      eventRegistrationStatus: null,
      activityIds: ['act-1', 'act-2'],
      unconfirmedActivityIds: [],
    });
  });

  it('buildOfflineRosterSnapshotItem leva o status da inscrição para o aviso offline', () => {
    const item = buildOfflineRosterSnapshotItem({
      userId: 'u-2',
      name: 'Ana',
      maskedEmail: 'a****@ufba.br',
      badgeCode: 'CR-9999',
      badgeStatus: 'ACTIVE',
      registeredEvent: true,
      eventRegistrationStatus: 'WAITLISTED',
      activityIds: ['act-1', 'act-2'],
      unconfirmedActivityIds: ['act-2', 'act-2'],
    });

    expect(item.eventRegistrationStatus).toBe('WAITLISTED');
    expect(item.unconfirmedActivityIds).toEqual(['act-2']);
  });

  it('sem inscrição no evento não há status de inscrição', () => {
    const item = buildOfflineRosterSnapshotItem({
      userId: 'u-3',
      name: 'Bruno',
      maskedEmail: 'b****@ufba.br',
      badgeCode: null,
      badgeStatus: null,
      registeredEvent: false,
      eventRegistrationStatus: 'CONFIRMED',
      activityIds: [],
    });

    expect(item.eventRegistrationStatus).toBeNull();
    expect(isConfirmedRegistrationStatus('ATTENDED')).toBe(true);
    expect(isConfirmedRegistrationStatus('PENDING')).toBe(false);
  });

  it('computeOfflineRosterExpiresAt usa +48h do fim do evento ou +72h de fallback', () => {
    const now = new Date('2026-12-14T12:00:00.000Z');
    const futureEnd = new Date('2026-12-16T18:00:00.000Z');
    const pastEnd = new Date('2026-12-01T18:00:00.000Z');

    expect(computeOfflineRosterExpiresAt(futureEnd, now).toISOString()).toBe(
      '2026-12-18T18:00:00.000Z',
    );
    expect(computeOfflineRosterExpiresAt(pastEnd, now).toISOString()).toBe(
      '2026-12-17T12:00:00.000Z',
    );
    expect(computeOfflineRosterExpiresAt(null, now).toISOString()).toBe(
      '2026-12-17T12:00:00.000Z',
    );
  });
});
