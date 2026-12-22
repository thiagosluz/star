/**
 * FASE 190 — integração real (PostgreSQL):
 *   1. Resgate auditado de 2FA (`resetUserTwoFactorBySupport`).
 *   2. Paginação real de certificados no painel (`listCertificatesPaginatedForAdmin`).
 *   3. Proteção same-origin nas rotas POST pré-hidratação e rota GET de notificações.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const sessao = vi.hoisted(() => ({
  authenticated: true,
  userId: '',
  tenantId: '',
}));

vi.mock('../../src/lib/auth/session', () => ({
  getAuthenticatedUser: async () =>
    sessao.authenticated
      ? {
          id: sessao.userId,
          name: 'Operadora F190',
          email: 'operadora.f190@exemplo.test',
          image: null,
          publicHandle: null,
          emailVerified: true,
        }
      : null,
  loadPrincipal: async (userId: string, tenantId: string) => ({
    userId,
    tenantId,
    membershipStatus: 'ACTIVE' as const,
    assignments: [{ role: 'OWNER' as const, scope: 'TENANT' as const }],
  }),
}));

vi.mock('../../src/lib/auth/guard-action', () => {
  /** A mesma resposta nas duas portas: a do evento só acrescenta o alvo (F199). */
  const mesmaGuarda = async () =>
    sessao.authenticated
      ? {
          ok: true,
          userId: sessao.userId,
          tenantId: sessao.tenantId,
          principal: {
            userId: sessao.userId,
            tenantId: sessao.tenantId,
            membershipStatus: 'ACTIVE' as const,
            assignments: [{ role: 'OWNER' as const, scope: 'TENANT' as const }],
          },
        }
      : {
          ok: false,
          reason: 'NOT_AUTHENTICATED' as const,
          state: { ok: false, code: 'NOT_AUTHENTICATED', message: 'Sessão expirada.' },
        };

  return {
    guardAction: mesmaGuarda,
    guardEventAction: mesmaGuarda,
  };
});

import { adminPrisma } from '../../src/lib/db/admin-client';
import { withTenant } from '../../src/lib/db/tenant-client';
import { resetUserTwoFactorBySupport } from '../../src/lib/platform/two-factor-recovery-service';
import { listCertificatesPaginatedForAdmin } from '../../src/lib/admin/gamification-admin-service';
import { redirectSeeOther, redirectTenantReturn } from '../../src/lib/http/native-form-post';
import * as notificationsRoute from '../../src/app/api/t/[tenantSlug]/notificacoes/route';
import * as confirmItemRoute from '../../src/app/api/t/[tenantSlug]/confirmacoes/item/route';
import * as checkinRoute from '../../src/app/api/t/[tenantSlug]/credenciamento/acao/route';
import * as inscricoesRoute from '../../src/app/api/t/[tenantSlug]/inscricoes/acao/route';

const RUN = randomUUID().slice(0, 8);
const TENANT_SLUG = `f190-int-${RUN}`;
const TENANT_ID = randomUUID();
const ADMIN_ID = randomUUID();
const TARGET_USER_ID = randomUUID();
const EVENT_ID = randomUUID();
const EXTRA_CERT_USER_IDS = [randomUUID(), randomUUID(), randomUUID(), randomUUID()] as const;

beforeAll(async () => {
  sessao.userId = ADMIN_ID;
  sessao.tenantId = TENANT_ID;

  await adminPrisma.user.createMany({
    data: [
      {
        id: ADMIN_ID,
        name: 'Operadora F190',
        email: `f190-admin-${RUN}@exemplo.test`,
        emailVerified: true,
      },
      {
        id: TARGET_USER_ID,
        name: 'Organizador Sem Celular',
        email: `f190-target-${RUN}@exemplo.test`,
        emailVerified: true,
        twoFactorEnabled: true,
      },
      ...EXTRA_CERT_USER_IDS.map((id, idx) => ({
        id,
        name: `Participante Cert F190 ${idx + 2}`,
        email: `f190-cert-${idx + 2}-${RUN}@exemplo.test`,
        emailVerified: true,
      })),
    ],
  });

  await adminPrisma.twoFactor.create({
    data: {
      id: randomUUID(),
      userId: TARGET_USER_ID,
      secret: 'encrypted-totp-secret-nao-deve-vazar',
      backupCodes: 'encrypted-backup-codes',
    },
  });

  await adminPrisma.session.createMany({
    data: [
      {
        id: randomUUID(),
        userId: TARGET_USER_ID,
        token: `tok-a-${RUN}`,
        expiresAt: new Date(Date.now() + 86_400_000),
      },
      {
        id: randomUUID(),
        userId: TARGET_USER_ID,
        token: `tok-b-${RUN}`,
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    ],
  });

  await adminPrisma.tenant.create({
    data: {
      id: TENANT_ID,
      slug: TENANT_SLUG,
      name: `Instituição F190 ${RUN}`,
      status: 'ACTIVE',
      plan: 'FREE',
    },
  });

  await adminPrisma.userTenantProfile.create({
    data: { tenantId: TENANT_ID, userId: ADMIN_ID, kind: 'MEMBER', status: 'ACTIVE' },
  });

  await withTenant(TENANT_ID, async (tx) => {
    await tx.event.create({
      data: {
        id: EVENT_ID,
        tenantId: TENANT_ID,
        slug: `ev-f190-${RUN}`,
        title: `Evento F190 ${RUN}`,
        status: 'PUBLISHED',
        startsAt: new Date('2026-12-20T09:00:00.000Z'),
        endsAt: new Date('2026-12-20T18:00:00.000Z'),
      },
    });

    for (let i = 1; i <= 5; i++) {
      const certUserId = i === 1 ? ADMIN_ID : EXTRA_CERT_USER_IDS[i - 2]!;
      await tx.certificate.create({
        data: {
          id: randomUUID(),
          tenantId: TENANT_ID,
          eventId: EVENT_ID,
          userId: certUserId,
          validationCode: `F190-${RUN}-${i}`,
          kind: 'PARTICIPATION',
          status: i === 5 ? 'FAILED' : 'ISSUED',
          failureReason: i === 5 ? 'Erro simulado de fonte' : null,
          title: `Certificado F190 ${i}`,
          recipientName: `Participante ${i}`,
          bodyText: `Certificamos Participante ${i} no Evento F190 ${RUN}.`,
          workloadMinutes: 120,
          contentHash: `hash-${RUN}-${i}`.padEnd(64, '0'),
          signatureAlg: 'HMAC-SHA256',
          signatureKeyId: 'dev-key',
          signature: `sig-${RUN}-${i}`,
        },
      });
    }
  });
});

afterAll(async () => {
  await adminPrisma.emailMessage.deleteMany({
    where: { toUserId: { in: [ADMIN_ID, TARGET_USER_ID] } },
  });
  await adminPrisma.identityAuditLog.deleteMany({
    where: { OR: [{ userId: TARGET_USER_ID }, { actorId: ADMIN_ID }] },
  });
  await adminPrisma.session.deleteMany({
    where: { userId: { in: [ADMIN_ID, TARGET_USER_ID] } },
  });
  await adminPrisma.twoFactor.deleteMany({
    where: { userId: { in: [ADMIN_ID, TARGET_USER_ID] } },
  });
  await adminPrisma.tenant.delete({ where: { id: TENANT_ID } });
  await adminPrisma.user.deleteMany({
    where: { id: { in: [ADMIN_ID, TARGET_USER_ID, ...EXTRA_CERT_USER_IDS] } },
  });
});

describe('F190 · integração real', () => {
  it('resgate de 2FA remove two_factor, zera flag, encerra sessões e grava trilha crítica sem segredos', async () => {
    const email = `f190-target-${RUN}@exemplo.test`;

    const selfBlocked = await resetUserTwoFactorBySupport({
      email: `f190-admin-${RUN}@exemplo.test`,
      reason: 'Tentativa de auto-reset pelo painel de suporte',
      actorId: ADMIN_ID,
      source: 'superadmin',
    });
    expect(selfBlocked).toMatchObject({ ok: false, code: 'SELF_RESET_FORBIDDEN' });

    const done = await resetUserTwoFactorBySupport({
      email,
      reason: 'Celular roubado e códigos reservas perdidos — conferido por chamada',
      actorId: ADMIN_ID,
      source: 'superadmin',
      ipAddress: '187.10.20.30',
      userAgent: 'Vitest',
    });

    expect(done).toEqual({
      ok: true,
      userId: TARGET_USER_ID,
      email,
      name: 'Organizador Sem Celular',
      sessionsRevoked: 2,
    });

    const userAfter = await adminPrisma.user.findUniqueOrThrow({
      where: { id: TARGET_USER_ID },
      select: { twoFactorEnabled: true },
    });
    expect(userAfter.twoFactorEnabled).toBe(false);
    expect(await adminPrisma.twoFactor.count({ where: { userId: TARGET_USER_ID } })).toBe(0);
    expect(await adminPrisma.session.count({ where: { userId: TARGET_USER_ID } })).toBe(0);

    const audit = await adminPrisma.identityAuditLog.findFirst({
      where: { userId: TARGET_USER_ID, event: 'TWO_FACTOR_RESET_BY_SUPPORT' },
      orderBy: { createdAt: 'desc' },
    });
    expect(audit).not.toBeNull();
    expect(audit?.actorId).toBe(ADMIN_ID);
    expect(JSON.stringify(audit?.details ?? {})).not.toContain('encrypted-totp-secret');

    const secondAttempt = await resetUserTwoFactorBySupport({
      email,
      reason: 'Segunda tentativa após já ter sido desligado',
      actorId: ADMIN_ID,
      source: 'cli',
    });
    expect(secondAttempt).toMatchObject({ ok: false, code: 'NOT_ENABLED' });
  });

  it('paginação de certificados devolve total real e fatia exata por página', async () => {
    const p1 = await listCertificatesPaginatedForAdmin(TENANT_ID, { page: 1, pageSize: 2 });
    const p2 = await listCertificatesPaginatedForAdmin(TENANT_ID, { page: 2, pageSize: 2 });
    const p3 = await listCertificatesPaginatedForAdmin(TENANT_ID, { page: 3, pageSize: 2 });

    expect(p1.total).toBe(5);
    expect(p1.failedTotal).toBe(1);
    expect(p1.totalPages).toBe(3);
    expect(p1.items).toHaveLength(2);
    expect(p2.items).toHaveLength(2);
    expect(p3.items).toHaveLength(1);
    expect(p3.hasNext).toBe(false);
  });

  it('GET /api/t/[slug]/notificacoes responde private no-store autenticado e 401 anônimo', async () => {
    sessao.authenticated = true;
    const okRes = await notificationsRoute.GET(
      new Request(`http://localhost/api/t/${TENANT_SLUG}/notificacoes`),
      { params: Promise.resolve({ tenantSlug: TENANT_SLUG }) },
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get('cache-control')).toBe('private, no-store');
    const body = (await okRes.json()) as { ok: boolean; newCount: number; items: unknown[] };
    expect(body.ok).toBe(true);
    expect(Array.isArray(body.items)).toBe(true);

    sessao.authenticated = false;
    const unauthRes = await notificationsRoute.GET(
      new Request(`http://localhost/api/t/${TENANT_SLUG}/notificacoes`),
      { params: Promise.resolve({ tenantSlug: TENANT_SLUG }) },
    );
    expect(unauthRes.status).toBe(401);
    sessao.authenticated = true;
  });

  it('rotas POST pré-hidratação recusam origem externa (CSRF) com HTTP 403', async () => {
    const crossOriginHeaders = {
      origin: 'https://atacante.test',
      host: 'localhost:3000',
    };
    const handlers = [
      confirmItemRoute.POST,
      checkinRoute.POST,
      inscricoesRoute.POST,
    ];

    for (const handler of handlers) {
      const form = new FormData();
      const res = await handler(
        new Request(`http://localhost/api/t/${TENANT_SLUG}/acao`, {
          method: 'POST',
          headers: crossOriginHeaders,
          body: form,
        }),
        { params: Promise.resolve({ tenantSlug: TENANT_SLUG }) },
      );
      expect(res.status).toBe(403);
    }
  });

  it('redirectSeeOther e redirectTenantReturn emitem Location relativa (nunca 0.0.0.0) em HTTP 303', () => {
    const r1 = redirectSeeOther(`/t/${TENANT_SLUG}/credenciamento?evento=1`);
    expect(r1.status).toBe(303);
    expect(r1.headers.get('location')).toBe(`/t/${TENANT_SLUG}/credenciamento?evento=1`);

    const blocked = redirectSeeOther('//evil.test/roubar');
    expect(blocked.status).toBe(303);
    expect(blocked.headers.get('location')).toBe('/');

    const crlf = redirectSeeOther(`/t/${TENANT_SLUG}/credenciamento\r\nX-Inject: 1`);
    expect(crlf.headers.get('location')).toBe('/');

    const ret = redirectTenantReturn(
      TENANT_SLUG,
      `https://attacker.test/phish`,
      `/t/${TENANT_SLUG}/credenciamento`,
      { erroBalcao: 'FAILED' },
    );
    expect(ret.status).toBe(303);
    expect(ret.headers.get('location')).toBe(`/t/${TENANT_SLUG}/credenciamento?erroBalcao=FAILED`);
    expect(ret.headers.get('location')).not.toContain('0.0.0.0');
  });
});
