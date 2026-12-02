/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  TESTE DE INTEGRAÇÃO — API Mobile v1 de Credenciamento & Sync (FASE 166)
 *
 *  Contra PostgreSQL real e `auth.handler` (`bearer()`):
 *    1. `401` sem credencial em `GET /credenciamento/contexto`.
 *    2. `403` para `PARTICIPANT` tentando `GET /credenciamento/contexto` e `POST /ler`.
 *    3. `STAFF` apenas de escopo `EVENT` obtém `200` em `/contexto`, registra chegada
 *       na Portaria via `POST /ler`, sincroniza lote fora de ordem `[OUT, IN]` + replay
 *       idempotente em `POST /sync` e fecha sessão aberta com `POST /fechar-sessoes`.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { GET as getCheckinContexto } from '../../src/app/api/mobile/v1/t/[tenantSlug]/credenciamento/contexto/route';
import { POST as postFecharSessoes } from '../../src/app/api/mobile/v1/t/[tenantSlug]/credenciamento/fechar-sessoes/route';
import { POST as postLerCracha } from '../../src/app/api/mobile/v1/t/[tenantSlug]/credenciamento/ler/route';
import { POST as postSyncLeituras } from '../../src/app/api/mobile/v1/t/[tenantSlug]/credenciamento/sync/route';
import { auth } from '../../src/lib/auth/auth';
import { adminPrisma } from '../../src/lib/db/admin-client';
import { withTenant } from '../../src/lib/db/tenant-client';
import { getOwnCredential } from '../../src/lib/events/credential-service';

const RUN = randomUUID().slice(0, 8);
const PASSWORD = 'senha-mobile-credenciamento-2026';

let tenantId: string;
let tenantSlug: string;
let eventId: string;
let activityId: string;
let participantUserId: string;
let staffUserId: string;
let participantBearer: string;
let staffBearer: string;
let badgeCode: string;

const createdTenantIds: string[] = [];
const createdUserIds: string[] = [];

async function signUpAndGetBearer(name: string, email: string): Promise<{
  id: string;
  token: string;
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
    throw new Error(`Falha ao cadastrar usuário F166: HTTP ${signUpRes.status}`);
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

  const token = signInRes.headers.get('set-auth-token');
  if (!signInRes.ok || !token) {
    throw new Error(`Falha no login Bearer F166: HTTP ${signInRes.status}`);
  }

  return { id: user.id, token };
}

beforeAll(async () => {
  const tenant = await adminPrisma.tenant.create({
    data: {
      id: randomUUID(),
      slug: `f166-checkin-${RUN}`,
      name: `Instituição Credenciamento ${RUN}`,
      status: 'ACTIVE',
      plan: 'FREE',
      timezone: 'America/Sao_Paulo',
    },
    select: { id: true, slug: true },
  });
  tenantId = tenant.id;
  tenantSlug = tenant.slug;
  createdTenantIds.push(tenantId);

  const [participant, staff] = await Promise.all([
    signUpAndGetBearer(`Participante F166 ${RUN}`, `f166.part.${RUN}@exemplo.test`),
    signUpAndGetBearer(`Staff Evento F166 ${RUN}`, `f166.staff.${RUN}@exemplo.test`),
  ]);
  participantUserId = participant.id;
  participantBearer = participant.token;
  staffUserId = staff.id;
  staffBearer = staff.token;

  const now = Date.now();

  await withTenant(tenantId, async (tx) => {
    const event = await tx.event.create({
      data: {
        id: randomUUID(),
        tenantId,
        slug: `evento-f166-${RUN}`,
        title: `Evento Portaria F166 ${RUN}`,
        status: 'PUBLISHED',
        modality: 'IN_PERSON',
        startsAt: new Date(now - 7_200_000),
        endsAt: new Date(now + 7_200_000),
        timezone: 'America/Sao_Paulo',
      },
      select: { id: true },
    });
    eventId = event.id;

    const activity = await tx.activity.create({
      data: {
        id: randomUUID(),
        tenantId,
        eventId,
        slug: `minicurso-f166-${RUN}`,
        title: `Minicurso Credenciamento ${RUN}`,
        type: 'MINI_COURSE',
        status: 'SCHEDULED',
        modality: 'IN_PERSON',
        startsAt: new Date(now - 3_600_000),
        endsAt: new Date(now + 3_600_000),
        checkInEnabled: true,
        workloadMinutes: 120,
        capacity: 50,
      },
      select: { id: true },
    });
    activityId = activity.id;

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
          role: 'STAFF',
          scope: 'EVENT',
          eventId,
        },
      ],
    });

    await tx.registration.createMany({
      data: [
        {
          id: randomUUID(),
          tenantId,
          eventId,
          activityId: null,
          userId: participantUserId,
          status: 'CONFIRMED',
        },
        {
          id: randomUUID(),
          tenantId,
          eventId,
          activityId,
          userId: participantUserId,
          status: 'CONFIRMED',
        },
      ],
    });
  });

  const ownBadge = await getOwnCredential({
    tenantId,
    userId: participantUserId,
    eventId,
  });
  if (!ownBadge.ok) {
    throw new Error(`Falha ao gerar crachá do participante F166: ${ownBadge.message}`);
  }
  badgeCode = ownBadge.code;
});

afterAll(async () => {
  if (createdTenantIds.length > 0) {
    await adminPrisma.tenant.deleteMany({ where: { id: { in: createdTenantIds } } });
  }
  if (createdUserIds.length > 0) {
    await adminPrisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  }
  await adminPrisma.$disconnect();
});

describe('FASE 166 — API Mobile v1 de Credenciamento & Sync Offline (Integração Postgres)', () => {
  it('exige Bearer válido (401) e bloqueia PARTICIPANT em contexto/leitura (403)', async () => {
    const unauthRes = await getCheckinContexto(
      new Request(`http://localhost:3000/api/mobile/v1/t/${tenantSlug}/credenciamento/contexto?evento=${eventId}`),
      { params: Promise.resolve({ tenantSlug }) },
    );
    expect(unauthRes.status).toBe(401);

    const deniedCtx = await getCheckinContexto(
      new Request(`http://localhost:3000/api/mobile/v1/t/${tenantSlug}/credenciamento/contexto?evento=${eventId}`, {
        headers: { authorization: `Bearer ${participantBearer}` },
      }),
      { params: Promise.resolve({ tenantSlug }) },
    );
    expect(deniedCtx.status).toBe(403);

    const deniedScan = await postLerCracha(
      new Request(`http://localhost:3000/api/mobile/v1/t/${tenantSlug}/credenciamento/ler`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${participantBearer}`,
        },
        body: JSON.stringify({ eventId, code: badgeCode, contextKind: 'EVENT', mode: 'IN' }),
      }),
      { params: Promise.resolve({ tenantSlug }) },
    );
    expect(deniedScan.status).toBe(403);
  });

  it('permite STAFF de escopo EVENT ler contexto, registrar portaria, sincronizar lote fora de ordem + replay e fechar sessões', async () => {
    const ctxRes = await getCheckinContexto(
      new Request(`http://localhost:3000/api/mobile/v1/t/${tenantSlug}/credenciamento/contexto?evento=${eventId}`, {
        headers: { authorization: `Bearer ${staffBearer}` },
      }),
      { params: Promise.resolve({ tenantSlug }) },
    );
    expect(ctxRes.status).toBe(200);
    const ctxBody = (await ctxRes.json()) as {
      ok: boolean;
      data: {
        event: { id: string };
        summary: { confirmedRegistrations: number; insideNowCount: number };
        activities: Array<{ id: string }>;
      };
    };
    expect(ctxBody.ok).toBe(true);
    expect(ctxBody.data.event.id).toBe(eventId);
    expect(ctxBody.data.activities.some((a) => a.id === activityId)).toBe(true);

    const arrivalRes = await postLerCracha(
      new Request(`http://localhost:3000/api/mobile/v1/t/${tenantSlug}/credenciamento/ler`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${staffBearer}`,
        },
        body: JSON.stringify({
          eventId,
          code: badgeCode,
          contextKind: 'EVENT',
          mode: 'IN',
        }),
      }),
      { params: Promise.resolve({ tenantSlug }) },
    );
    expect(arrivalRes.status).toBe(200);
    const arrivalBody = (await arrivalRes.json()) as {
      ok: boolean;
      data: { action: string; attendanceId: string | null };
    };
    expect(arrivalBody.ok).toBe(true);
    expect(arrivalBody.data.action).toBe('CHECKED_IN');
    expect(arrivalBody.data.attendanceId).toBeTruthy();

    const baseTime = Date.now() - 2_700_000;
    const inIso = new Date(baseTime).toISOString();
    const outIso = new Date(baseTime + 1_800_000).toISOString();

    const syncRes = await postSyncLeituras(
      new Request(`http://localhost:3000/api/mobile/v1/t/${tenantSlug}/credenciamento/sync`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${staffBearer}`,
        },
        body: JSON.stringify({
          eventId,
          scans: [
            {
              id: 'offline-out-1',
              code: badgeCode,
              contextKind: 'ACTIVITY',
              activityId,
              mode: 'OUT',
              readAt: outIso,
              idempotencyKey: `k-out-${RUN}`,
            },
            {
              id: 'offline-in-1',
              code: badgeCode,
              contextKind: 'ACTIVITY',
              activityId,
              mode: 'IN',
              readAt: inIso,
              idempotencyKey: `k-in-${RUN}`,
            },
          ],
        }),
      }),
      { params: Promise.resolve({ tenantSlug }) },
    );
    expect(syncRes.status).toBe(200);
    const syncBody = (await syncRes.json()) as {
      ok: boolean;
      data: {
        total: number;
        succeeded: number;
        failed: number;
        results: Array<{ id: string; ok: boolean; action?: string; minutes?: number | null }>;
      };
    };
    expect(syncBody.ok).toBe(true);
    expect(syncBody.data.total).toBe(2);
    expect(syncBody.data.succeeded).toBe(2);
    expect(syncBody.data.results[0]?.id).toBe('offline-in-1');
    expect(syncBody.data.results[0]?.action).toBe('CHECKED_IN');
    expect(syncBody.data.results[1]?.id).toBe('offline-out-1');
    expect(syncBody.data.results[1]?.action).toBe('CHECKED_OUT');
    expect(syncBody.data.results[1]?.minutes).toBe(30);

    const replayRes = await postSyncLeituras(
      new Request(`http://localhost:3000/api/mobile/v1/t/${tenantSlug}/credenciamento/sync`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${staffBearer}`,
        },
        body: JSON.stringify({
          eventId,
          scans: [
            {
              id: 'offline-in-1',
              code: badgeCode,
              contextKind: 'ACTIVITY',
              activityId,
              mode: 'IN',
              readAt: inIso,
              idempotencyKey: `k-in-${RUN}`,
            },
          ],
        }),
      }),
      { params: Promise.resolve({ tenantSlug }) },
    );
    expect(replayRes.status).toBe(200);
    const replayBody = (await replayRes.json()) as {
      data: { results: Array<{ ok: boolean; warnings?: string[] }> };
    };
    expect(replayBody.data.results[0]?.ok).toBe(true);
    expect(replayBody.data.results[0]?.warnings?.[0]).toContain('idempotente');

    const reopenRes = await postLerCracha(
      new Request(`http://localhost:3000/api/mobile/v1/t/${tenantSlug}/credenciamento/ler`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${staffBearer}`,
        },
        body: JSON.stringify({
          eventId,
          code: badgeCode,
          contextKind: 'ACTIVITY',
          activityId,
          mode: 'IN',
        }),
      }),
      { params: Promise.resolve({ tenantSlug }) },
    );
    expect(reopenRes.status).toBe(200);

    const closeRes = await postFecharSessoes(
      new Request(`http://localhost:3000/api/mobile/v1/t/${tenantSlug}/credenciamento/fechar-sessoes`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${staffBearer}`,
        },
        body: JSON.stringify({ eventId, activityId }),
      }),
      { params: Promise.resolve({ tenantSlug }) },
    );
    expect(closeRes.status).toBe(200);
    const closeBody = (await closeRes.json()) as {
      ok: boolean;
      data: { closed: number; activityId: string | null };
    };
    expect(closeBody.ok).toBe(true);
    expect(closeBody.data.activityId).toBe(activityId);
    expect(closeBody.data.closed).toBeGreaterThanOrEqual(1);
  });
});
