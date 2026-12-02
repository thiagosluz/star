/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  TESTE DE INTEGRAÇÃO — API Mobile v1: Bearer Auth, Guard e `/me` (FASE 164)
 *
 *  Contra o PostgreSQL real e a instância `auth` (Better Auth com plugin `bearer()`),
 *  prova:
 *    1. `GET /api/mobile/v1/me` sem credencial retorna `401 UNAUTHORIZED`.
 *    2. Login via `/api/auth/sign-in/email` devolve `set-auth-token` aceito no
 *       cabeçalho `Authorization: Bearer <token>`, retornando `200` em `/me` com
 *       capacidades corretas por papel (`PARTICIPANT` vs `STAFF` de evento).
 *  3. `guardMobileTenantRoute` bloqueia `PARTICIPANT` em porta `REGISTRATION_CHECKIN`
 *     (`403 FORBIDDEN`) e autoriza `STAFF` no escopo `EVENT`.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { GET as getMobileMe } from '../../src/app/api/mobile/v1/me/route';
import { PERMISSIONS } from '../../src/domain/rbac/permissions';
import { auth } from '../../src/lib/auth/auth';
import { guardMobileTenantRoute } from '../../src/lib/auth/guard-mobile-api';
import { adminPrisma } from '../../src/lib/db/admin-client';
import { withTenant } from '../../src/lib/db/tenant-client';

const RUN = randomUUID().slice(0, 8);
const PASSWORD = 'senha-mobile-integracao-2026';

let tenantId: string;
let tenantSlug: string;
let eventId: string;
let participantUserId: string;
let staffUserId: string;
let participantBearer: string;
let staffBearer: string;

const createdUserIds: string[] = [];

async function signUpAndGetBearer(name: string, email: string): Promise<{
  userId: string;
  bearerToken: string;
}> {
  const signUpRes = await auth.handler(
    new Request('http://localhost:3000/api/auth/sign-up/email', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'http://localhost:3000',
      },
      body: JSON.stringify({ name, email, password: PASSWORD }),
    }),
  );

  if (!signUpRes.ok) {
    throw new Error(`Falha ao cadastrar usuário de teste: HTTP ${signUpRes.status}`);
  }

  const user = await adminPrisma.user.findUniqueOrThrow({
    where: { email },
    select: { id: true },
  });
  createdUserIds.push(user.id);

  const signInRes = await auth.handler(
    new Request('http://localhost:3000/api/auth/sign-in/email', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'http://localhost:3000',
      },
      body: JSON.stringify({ email, password: PASSWORD }),
    }),
  );

  if (!signInRes.ok) {
    throw new Error(`Falha no login para obter token Bearer: HTTP ${signInRes.status}`);
  }

  const bearerToken = signInRes.headers.get('set-auth-token');
  if (!bearerToken) {
    throw new Error('Header set-auth-token não foi emitido pelo plugin bearer().');
  }

  return { userId: user.id, bearerToken };
}

beforeAll(async () => {
  const tenant = await adminPrisma.tenant.create({
    data: {
      id: randomUUID(),
      slug: `f164-mobile-${RUN}`,
      name: `Instituição Mobile ${RUN}`,
      status: 'ACTIVE',
      plan: 'FREE',
      timezone: 'America/Sao_Paulo',
    },
    select: { id: true, slug: true },
  });
  tenantId = tenant.id;
  tenantSlug = tenant.slug;

  const participant = await signUpAndGetBearer(
    `Participante F164 ${RUN}`,
    `f164.part.${RUN}@exemplo.test`,
  );
  participantUserId = participant.userId;
  participantBearer = participant.bearerToken;

  const staff = await signUpAndGetBearer(
    `Staff F164 ${RUN}`,
    `f164.staff.${RUN}@exemplo.test`,
  );
  staffUserId = staff.userId;
  staffBearer = staff.bearerToken;

  await withTenant(tenantId, async (tx) => {
    const event = await tx.event.create({
      data: {
        id: randomUUID(),
        tenantId,
        slug: `evento-f164-${RUN}`,
        title: `Evento Mobile ${RUN}`,
        status: 'PUBLISHED',
        modality: 'IN_PERSON',
        startsAt: new Date(Date.now() + 86_400_000),
        endsAt: new Date(Date.now() + 2 * 86_400_000),
        timezone: 'America/Sao_Paulo',
      },
      select: { id: true },
    });
    eventId = event.id;

    await tx.userTenantProfile.createMany({
      data: [
        {
          id: randomUUID(),
          tenantId,
          userId: participantUserId,
          kind: 'PARTICIPANT',
          status: 'ACTIVE',
          joinedAt: new Date(),
        },
        {
          id: randomUUID(),
          tenantId,
          userId: staffUserId,
          kind: 'MEMBER',
          status: 'ACTIVE',
          joinedAt: new Date(),
        },
      ],
    });

    await tx.roleAssignment.createMany({
      data: [
        {
          id: randomUUID(),
          tenantId,
          userId: participantUserId,
          role: 'PARTICIPANT',
          scope: 'TENANT',
        },
        {
          id: randomUUID(),
          tenantId,
          userId: staffUserId,
          role: 'PARTICIPANT',
          scope: 'TENANT',
        },
        {
          id: randomUUID(),
          tenantId,
          userId: staffUserId,
          role: 'STAFF',
          scope: 'EVENT',
          eventId,
        },
      ],
    });
  });
});

afterAll(async () => {
  await adminPrisma.tenant.deleteMany({ where: { id: tenantId } });
  if (createdUserIds.length > 0) {
    await adminPrisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  }
  await adminPrisma.$disconnect();
});

describe('FASE 164 — API Mobile v1 (Bearer Auth, Guard e GET /api/mobile/v1/me)', () => {
  it('recusa requisição sem token em GET /api/mobile/v1/me com 401 UNAUTHORIZED', async () => {
    const res = await getMobileMe(new Request('http://localhost:3000/api/mobile/v1/me'));
    expect(res.status).toBe(401);

    const body = (await res.json()) as {
      ok: boolean;
      version: string;
      error: { code: string };
    };
    expect(body.ok).toBe(false);
    expect(body.version).toBe('v1');
    expect(body.error.code).toBe('UNAUTHORIZED');
  });

  it('autentica com Authorization Bearer e retorna instituições e capacidades por papel', async () => {
    const partRes = await getMobileMe(
      new Request('http://localhost:3000/api/mobile/v1/me', {
        headers: { authorization: `Bearer ${participantBearer}` },
      }),
    );
    expect(partRes.status).toBe(200);
    const partBody = (await partRes.json()) as {
      ok: boolean;
      data: {
        user: { id: string };
        tenants: Array<{
          slug: string;
          capabilities: { canParticipate: boolean; canCheckin: boolean; isEventStaff: boolean };
        }>;
      };
    };
    expect(partBody.ok).toBe(true);
    expect(partBody.data.user.id).toBe(participantUserId);
    const partTenant = partBody.data.tenants.find((t) => t.slug === tenantSlug);
    expect(partTenant?.capabilities).toEqual({
      canParticipate: true,
      canCheckin: false,
      isEventStaff: false,
    });

    const staffRes = await getMobileMe(
      new Request('http://localhost:3000/api/mobile/v1/me', {
        headers: { authorization: `Bearer ${staffBearer}` },
      }),
    );
    expect(staffRes.status).toBe(200);
    const staffBody = (await staffRes.json()) as typeof partBody;
    const staffTenant = staffBody.data.tenants.find((t) => t.slug === tenantSlug);
    expect(staffTenant?.capabilities).toEqual({
      canParticipate: true,
      canCheckin: true,
      isEventStaff: true,
    });
  });

  it('guardMobileTenantRoute bloqueia PARTICIPANT em REGISTRATION_CHECKIN e autoriza STAFF do evento', async () => {
    const denied = await guardMobileTenantRoute({
      request: new Request('http://localhost:3000/api/mobile/v1/test', {
        headers: { authorization: `Bearer ${participantBearer}` },
      }),
      tenantSlug,
      permission: PERMISSIONS.REGISTRATION_CHECKIN,
      allowedScopes: ['TENANT', 'EVENT'],
      eventId,
    });
    expect(denied.ok).toBe(false);
    if (!denied.ok) {
      expect(denied.response.status).toBe(403);
    }

    const allowed = await guardMobileTenantRoute({
      request: new Request('http://localhost:3000/api/mobile/v1/test', {
        headers: { authorization: `Bearer ${staffBearer}` },
      }),
      tenantSlug,
      permission: PERMISSIONS.REGISTRATION_CHECKIN,
      allowedScopes: ['TENANT', 'EVENT'],
      eventId,
    });
    expect(allowed.ok).toBe(true);
    if (allowed.ok) {
      expect(allowed.user.id).toBe(staffUserId);
      expect(allowed.tenantId).toBe(tenantId);
    }
  });
});
