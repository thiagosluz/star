/**
 * FASE 199 — quem tem o papel em UM evento alcança aquele evento, e só ele; e a
 * plataforma só abre com o segundo fator ligado.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const contexto = vi.hoisted(() => ({
  atual: null as null | { user: object; principal: object; twoFactorEnabled: boolean },
}));

vi.mock('@/lib/auth/session', () => ({ getPlatformContext: async () => contexto.atual }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));

import { EVENT_AREA_PERMISSIONS, visibleEventAreas } from '@/domain/events/event-areas';
import {
  PLATFORM_TWO_FACTOR_PATH,
  requiresTwoFactorNotice,
} from '@/domain/platform/platform-nav-rules';
import type { Principal } from '@/domain/rbac/authorization';
import {
  accessibleEvents,
  accessibleEventsForAny,
  canInEvent,
  eventIdFilter,
  reachesAnyEvent,
} from '@/domain/rbac/event-access';
import { PERMISSIONS, type RoleName } from '@/domain/rbac/permissions';
import { buildTenantNav } from '@/components/shell/tenant-nav';
import { requirePlatformPermission } from '@/lib/platform/guard';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const AGORA = new Date('2026-12-22T12:00:00Z');

function pessoa(
  assignments: Partial<Principal['assignments'][number]>[],
  membershipStatus: Principal['membershipStatus'] = 'ACTIVE',
): Principal {
  return { userId: 'u', tenantId: 't', membershipStatus, assignments } as Principal;
}
const noEvento = (role: RoleName, eventId = A, extra: object = {}) =>
  pessoa([{ role, scope: 'EVENT', eventId, ...extra } as never]);
const naInstituicao = (role: RoleName) => pessoa([{ role, scope: 'TENANT' } as never]);

describe('em quais eventos a pessoa pode', () => {
  it('papel na instituição vale para todos; papel no evento, só para ele', () => {
    expect(accessibleEvents(naInstituicao('ORGANIZER'), PERMISSIONS.EVENT_UPDATE, AGORA)).toEqual({ all: true });
    expect(accessibleEvents(noEvento('ORGANIZER'), PERMISSIONS.EVENT_UPDATE, AGORA)).toEqual({
      all: false,
      eventIds: [A],
    });
    expect(canInEvent(noEvento('ORGANIZER'), PERMISSIONS.EVENT_UPDATE, A)).toBe(true);
    expect(canInEvent(noEvento('ORGANIZER'), PERMISSIONS.EVENT_UPDATE, B)).toBe(false);
  });

  it('dois papéis em dois eventos não se misturam', () => {
    const duas = pessoa([
      { role: 'ORGANIZER', scope: 'EVENT', eventId: A } as never,
      { role: 'FINANCE', scope: 'EVENT', eventId: B } as never,
    ]);
    expect(accessibleEvents(duas, PERMISSIONS.EVENT_UPDATE, AGORA)).toEqual({ all: false, eventIds: [A] });
    const patrocinio = accessibleEvents(duas, PERMISSIONS.SPONSOR_MANAGE, AGORA);
    expect(patrocinio).toEqual({ all: false, eventIds: [A, B] });
  });

  it.each([
    ['vencido', { expiresAt: new Date('2026-12-01T00:00:00Z') }],
    ['revogado', { revokedAt: new Date('2026-12-01T00:00:00Z') }],
  ])('papel %s não abre evento nenhum', (_nome, extra) => {
    const access = accessibleEvents(noEvento('ORGANIZER', A, extra), PERMISSIONS.EVENT_UPDATE, AGORA);
    expect(reachesAnyEvent(access)).toBe(false);
  });

  it('vínculo suspenso e visitante sem sessão não alcançam nada', () => {
    const suspensa = pessoa([{ role: 'ORGANIZER', scope: 'EVENT', eventId: A } as never], 'SUSPENDED');
    expect(reachesAnyEvent(accessibleEvents(suspensa, PERMISSIONS.EVENT_UPDATE, AGORA))).toBe(false);
    expect(reachesAnyEvent(accessibleEvents(null, PERMISSIONS.EVENT_UPDATE, AGORA))).toBe(false);
  });

  it('o recorte da consulta é vazio para ninguém — nunca "sem filtro"', () => {
    expect(eventIdFilter({ all: true })).toBeUndefined();
    expect(eventIdFilter({ all: false, eventIds: [] })).toEqual({ in: [] });
  });
});

// Os cartões do evento por papel: a tabela é o contrato da fase.
describe('o que cada papel por evento abre', () => {
  const areas = (principal: Principal, eventId = A) =>
    visibleEventAreas({ allowed: (permission) => canInEvent(principal, permission, eventId) }).map(
      (area) => area.id,
    );

  it('organizador abre as mesmas áreas que o da instituição, no evento dele', () => {
    expect(areas(noEvento('ORGANIZER'))).toEqual(areas(naInstituicao('ORGANIZER')));
    expect(areas(noEvento('ORGANIZER')).length).toBeGreaterThan(15);
  });

  it('financeiro abre patrocínio, e não a programação', () => {
    expect(areas(noEvento('FINANCE'))).toContain('patrocinadores');
    expect(areas(noEvento('FINANCE'))).not.toContain('programacao');
  });

  it.each(['REVIEWER', 'PARTICIPANT'] as const)('%s não abre área de gestão', (role) => {
    expect(reachesAnyEvent(accessibleEventsForAny(noEvento(role), EVENT_AREA_PERMISSIONS, AGORA))).toBe(false);
  });
});

describe('o menu', () => {
  const itens = (principal: Principal) =>
    buildTenantNav({ tenantSlug: 'casa', principal } as never)
      .flatMap((grupo) => grupo.items)
      .map((item) => item.label);

  it('quem organiza um evento chega a ele por "Gestão de eventos"', () => {
    expect(itens(noEvento('ORGANIZER'))).toContain('Gestão de eventos');
    expect(itens(noEvento('ORGANIZER'))).not.toContain('Administração');
  });

  it('quem administra a instituição não ganha dois caminhos para o mesmo lugar', () => {
    expect(itens(naInstituicao('OWNER'))).toContain('Administração');
    expect(itens(naInstituicao('OWNER'))).not.toContain('Gestão de eventos');
  });

  it('participante não vê nenhum dos dois', () => {
    expect(itens(naInstituicao('PARTICIPANT'))).not.toContain('Gestão de eventos');
  });
});

describe('a plataforma exige o segundo fator (ADR-717)', () => {
  const superadmin = {
    userId: 'u',
    tenantId: null,
    membershipStatus: 'ACTIVE',
    assignments: [{ role: 'SUPERADMIN', scope: 'PLATFORM' }],
  };
  const user = { id: 'u', name: 'Operadora', email: 'operadora@example.test' };

  beforeEach(() => {
    contexto.atual = null;
  });

  it('visitante e pessoa comum continuam recebendo 404, com ou sem segundo fator', async () => {
    await expect(requirePlatformPermission()).rejects.toThrow('NOT_FOUND');
    for (const twoFactorEnabled of [true, false]) {
      contexto.atual = { user, principal: { ...superadmin, assignments: [] }, twoFactorEnabled };
      await expect(requirePlatformPermission()).rejects.toThrow('NOT_FOUND');
    }
  });

  it('SuperAdmin sem segundo fator é levado à conta; com ele, entra', async () => {
    contexto.atual = { user, principal: superadmin, twoFactorEnabled: false };
    await expect(requirePlatformPermission()).rejects.toThrow(`REDIRECT ${PLATFORM_TWO_FACTOR_PATH}`);

    contexto.atual = { user, principal: superadmin, twoFactorEnabled: true };
    await expect(requirePlatformPermission()).resolves.toMatchObject({ userId: 'u' });
  });

  it('só o aviso conhecido aparece na conta', () => {
    expect(requiresTwoFactorNotice('segundo-fator')).toBe(true);
    expect(requiresTwoFactorNotice('outro')).toBe(false);
    expect(requiresTwoFactorNotice(undefined)).toBe(false);
  });
});
