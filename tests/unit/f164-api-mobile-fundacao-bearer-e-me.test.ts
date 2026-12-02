/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  FASE 164 — Fundação da API Mobile v1 (Flutter): Bearer Auth, Guard e `/me`
 *
 *  Valida:
 *   1. `extractBearerToken` aceita `Bearer <token>` (case-insensitive) e rejeita entradas inválidas.
 *   2. `httpStatusForMobileError` e os envelopes `buildMobileSuccessEnvelope` / `buildMobileErrorEnvelope`.
 *   3. `resolveMobileTenantCapabilities` deriva corretamente `canParticipate`, `canCheckin` e `isEventStaff`
 *      para `PARTICIPANT`, `STAFF` em escopo `EVENT` e `ADMIN` em escopo `TENANT`.
 *   4. Catraca estrutural: `src/lib/auth/auth.ts` habilita `bearer()` antes de `nextCookies()`.
 *   5. Catraca estrutural: `/api/mobile/v1/me/route.ts` usa `authenticateMobileRequest`, `resolveMobileTenantCapabilities` e `force-dynamic`.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  MOBILE_API_VERSION,
  buildMobileErrorEnvelope,
  buildMobileSuccessEnvelope,
  extractBearerToken,
  httpStatusForMobileError,
  resolveMobileTenantCapabilities,
} from '@/domain/mobile/mobile-api-rules';
import type { Principal } from '@/domain/rbac/authorization';

const ROOT = process.cwd();
const TENANT_ID = '11111111-2222-4333-8444-555555555555';
const EVENT_ID = '22222222-3333-4444-8555-666666666666';
const USER_ID = '33333333-4444-4555-8666-777777777777';

describe('FASE 164 — Domínio da API Mobile v1 (mobile-api-rules)', () => {
  it('extrai Authorization Bearer com segurança e rejeita cabeçalhos inválidos', () => {
    expect(extractBearerToken('Bearer tok_abc.123')).toBe('tok_abc.123');
    expect(extractBearerToken('  bearer   tok_xyz  ')).toBe('tok_xyz');

    expect(extractBearerToken(null)).toBeNull();
    expect(extractBearerToken('')).toBeNull();
    expect(extractBearerToken('Basic abc123')).toBeNull();
    expect(extractBearerToken('Bearer   ')).toBeNull();
    expect(extractBearerToken('Bearer a b')).toBeNull();
  });

  it('mapeia erros para status HTTP canônicos e constrói envelopes versionados', () => {
    expect(httpStatusForMobileError('UNAUTHORIZED')).toBe(401);
    expect(httpStatusForMobileError('FORBIDDEN')).toBe(403);
    expect(httpStatusForMobileError('NOT_FOUND')).toBe(404);
    expect(httpStatusForMobileError('INVALID_INPUT')).toBe(400);
    expect(httpStatusForMobileError('CONFLICT')).toBe(409);
    expect(httpStatusForMobileError('RATE_LIMITED')).toBe(429);
    expect(httpStatusForMobileError('INTERNAL_ERROR')).toBe(500);

    expect(buildMobileSuccessEnvelope({ id: '1' })).toEqual({
      ok: true,
      version: MOBILE_API_VERSION,
      data: { id: '1' },
    });

    expect(buildMobileErrorEnvelope('FORBIDDEN', 'Sem acesso.', ['detalhe'])).toEqual({
      ok: false,
      version: MOBILE_API_VERSION,
      error: {
        code: 'FORBIDDEN',
        message: 'Sem acesso.',
        details: ['detalhe'],
      },
    });
  });

  it('calcula capacidades móveis por papel (Participante vs Staff de Evento vs Admin)', () => {
    const participant: Principal = {
      userId: USER_ID,
      tenantId: TENANT_ID,
      membershipStatus: 'ACTIVE',
      assignments: [{ role: 'PARTICIPANT', scope: 'TENANT' }],
    };
    expect(resolveMobileTenantCapabilities(participant)).toEqual({
      canParticipate: true,
      canCheckin: false,
      isEventStaff: false,
    });

    const eventStaffOnly: Principal = {
      userId: USER_ID,
      tenantId: TENANT_ID,
      membershipStatus: 'ACTIVE',
      assignments: [{ role: 'STAFF', scope: 'EVENT', eventId: EVENT_ID }],
    };
    expect(resolveMobileTenantCapabilities(eventStaffOnly)).toEqual({
      canParticipate: false,
      canCheckin: true,
      isEventStaff: true,
    });

    const participantAndStaff: Principal = {
      userId: USER_ID,
      tenantId: TENANT_ID,
      membershipStatus: 'ACTIVE',
      assignments: [
        { role: 'PARTICIPANT', scope: 'TENANT' },
        { role: 'STAFF', scope: 'EVENT', eventId: EVENT_ID },
      ],
    };
    expect(resolveMobileTenantCapabilities(participantAndStaff)).toEqual({
      canParticipate: true,
      canCheckin: true,
      isEventStaff: true,
    });

    const admin: Principal = {
      userId: USER_ID,
      tenantId: TENANT_ID,
      membershipStatus: 'ACTIVE',
      assignments: [{ role: 'ADMIN', scope: 'TENANT' }],
    };
    expect(resolveMobileTenantCapabilities(admin)).toEqual({
      canParticipate: true,
      canCheckin: true,
      isEventStaff: true,
    });
  });
});

describe('FASE 164 — Catracas estruturais do Better Auth Bearer e rota /me', () => {
  it('registra plugin bearer() antes de nextCookies() em src/lib/auth/auth.ts', () => {
    const authSrc = fs.readFileSync(path.join(ROOT, 'src/lib/auth/auth.ts'), 'utf8');
    expect(authSrc).toContain('bearer()');
    const bearerIdx = authSrc.indexOf('bearer()');
    const nextCookiesIdx = authSrc.indexOf('nextCookies()');
    expect(bearerIdx).toBeGreaterThan(-1);
    expect(nextCookiesIdx).toBeGreaterThan(bearerIdx);
  });

  it('mantém /api/mobile/v1/me autenticado via guard-mobile-api e dinâmico', () => {
    const routeSrc = fs.readFileSync(
      path.join(ROOT, 'src/app/api/mobile/v1/me/route.ts'),
      'utf8',
    );
    expect(routeSrc).toContain("export const dynamic = 'force-dynamic'");
    expect(routeSrc).toContain('authenticateMobileRequest');
    expect(routeSrc).toContain('resolveMobileTenantCapabilities');
  });
});
