/**
 * FASE 201 — o foco da capa é gravado, auditado e lido; a governança lê os nomes.
 */
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { getLandingForEdit, saveCoverFocus } from '../../src/lib/admin/landing-service';
import { cloneEventBasicData } from '../../src/lib/admin/event-lifecycle-service';
import { adminPrisma } from '../../src/lib/db/admin-client';
import { listPermissionChanges, searchPublicEvents } from '../../src/lib/platform/global-repository';

const RUN = randomUUID().slice(0, 8);
const SLUG = `f201-${RUN}`;
let tenantId = '';
let outroTenantId = '';
let userId = '';
let eventId = '';

beforeAll(async () => {
  const tenant = await adminPrisma.tenant.create({
    data: { slug: SLUG, name: `Casa F201 ${RUN}`, status: 'ACTIVE' },
  });
  tenantId = tenant.id;
  outroTenantId = (
    await adminPrisma.tenant.create({
      data: { slug: `${SLUG}-b`, name: `Outra F201 ${RUN}`, status: 'ACTIVE' },
    })
  ).id;
  userId = (
    await adminPrisma.user.create({ data: { name: `Pessoa F201 ${RUN}`, email: `f201.${RUN}@example.test` } })
  ).id;
  eventId = (
    await adminPrisma.event.create({
      data: {
        tenantId,
        slug: `evento-${RUN}`,
        title: `Evento F201 ${RUN}`,
        status: 'PUBLISHED',
        startsAt: new Date(Date.now() + 86_400_000),
        endsAt: new Date(Date.now() + 172_800_000),
        timezone: 'America/Bahia',
      },
    })
  ).id;
});

afterAll(async () => {
  await adminPrisma.auditLog.deleteMany({ where: { OR: [{ tenantId }, { entityId: userId }] } });
  await adminPrisma.tenant.deleteMany({ where: { id: { in: [tenantId, outroTenantId] } } });
  await adminPrisma.user.deleteMany({ where: { id: userId } });
});

const salvar = (x: number, y: number, tenant = tenantId) =>
  saveCoverFocus({ tenantId: tenant, eventId, actorId: userId, focus: { x, y } });

describe('ponto de foco da capa', () => {
  it('nasce no centro e não se escolhe sem capa', async () => {
    const landing = await getLandingForEdit(tenantId, eventId);
    expect([landing!.coverFocalX, landing!.coverFocalY]).toEqual([50, 50]);
    expect(await salvar(10, 10)).toMatchObject({ ok: false, code: 'NO_COVER' });
  });

  it('grava dentro da faixa, audita uma vez e chega à lista pública', async () => {
    await adminPrisma.event.update({ where: { id: eventId }, data: { coverImageUrl: 'http://localhost/capa.webp' } });

    expect(await salvar(20, 180)).toEqual({ ok: true, focus: { x: 20, y: 100 } });
    // Salvar o mesmo ponto não cria um segundo registro.
    expect(await salvar(20, 100)).toMatchObject({ ok: true });

    const trilha = await adminPrisma.auditLog.findMany({
      where: { tenantId, entityId: eventId },
      select: { changes: true },
    });
    expect(trilha.map((linha) => linha.changes)).toEqual([
      { coverFocus: { from: '50% × 50%', to: '20% × 100%' } },
    ]);

    const publica = await searchPublicEvents({ query: `Evento F201 ${RUN}` });
    expect(publica.items[0]).toMatchObject({ coverFocalX: 20, coverFocalY: 100 });
  });

  it('a cópia do evento leva o foco junto com a capa', async () => {
    const copia = await cloneEventBasicData({
      tenantId,
      actorId: userId,
      sourceEventId: eventId,
      title: `Cópia F201 ${RUN}`,
      slug: `copia-${RUN}`,
      startsAt: new Date(Date.now() + 86_400_000),
      endsAt: new Date(Date.now() + 172_800_000),
    });
    expect(copia.ok).toBe(true);
    const copias = await adminPrisma.event.findMany({
      where: { tenantId, id: { not: eventId } },
      select: { coverFocalX: true, coverFocalY: true },
    });
    expect(copias).toEqual([{ coverFocalX: 20, coverFocalY: 100 }]);
  });

  it('outra instituição não alcança o evento', async () => {
    expect(await salvar(1, 1, outroTenantId)).toMatchObject({ ok: false, code: 'NOT_FOUND' });
  });

  it('o banco recusa um ponto fora da imagem', async () => {
    await expect(
      adminPrisma.event.update({ where: { id: eventId }, data: { coverFocalX: 101 } }),
    ).rejects.toThrow();
  });
});

describe('mudanças de permissão da plataforma', () => {
  it('traz a pessoa, a instituição e quem fez, mesmo com outros registros no meio', async () => {
    await adminPrisma.auditLog.create({
      data: {
        tenantId: null,
        userId,
        action: 'PERMISSION_CHANGE',
        entityType: 'TenantMember',
        entityId: userId,
        changes: { tenant: { from: null, to: SLUG }, role: { from: null, to: 'ADMIN' } },
      },
    });

    const mudancas = await listPermissionChanges(200);
    expect(mudancas.find((mudanca) => mudanca.tenantName === `Casa F201 ${RUN}`)).toMatchObject({
      personName: `Pessoa F201 ${RUN}`,
      actorName: `Pessoa F201 ${RUN}`,
    });
  });
});
