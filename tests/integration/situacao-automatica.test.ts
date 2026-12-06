import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { adminPrisma } from '../../src/lib/db/admin-client';
import { withTenant } from '../../src/lib/db/tenant-client';
import { runEventStatusSweep } from '../../src/lib/events/event-status-sweep';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  A ROTINA `event-status` NO BANCO (FASE 181)
 *
 *  A passada é restrita às instituições deste arquivo (`tenantIds`): sem isso, o
 *  "agora" fixo abaixo encerraria os eventos do seed e de outros testes.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
const RUN = randomUUID().slice(0, 8);
const NOW = new Date('2026-12-16T00:00:00.000Z');

let tenantId: string;
let suspendedTenantId: string;
const ids: Record<string, string> = {};

const window = {
  registrationOpensAt: new Date('2026-12-01T12:00:00.000Z'),
  registrationClosesAt: new Date('2026-12-10T12:00:00.000Z'),
};

async function createEvent(tenant: string, key: string, status: string, dates: { startsAt: Date; endsAt: Date }) {
  const id = randomUUID();
  ids[key] = id;
  await withTenant(tenant, (tx) =>
    tx.event.create({
      data: {
        id,
        tenantId: tenant,
        slug: `f181-${key}`,
        title: `Evento ${key}`,
        status: status as never,
        modality: 'IN_PERSON',
        timezone: 'America/Bahia',
        ...window,
        ...dates,
      },
    }),
  );
}

async function statusOf(tenant: string, key: string) {
  const row = await withTenant(tenant, (tx) =>
    tx.event.findUniqueOrThrow({ where: { id: ids[key] }, select: { status: true } }),
  );
  return row.status;
}

const running = { startsAt: new Date('2026-12-15T12:00:00.000Z'), endsAt: new Date('2026-12-17T21:00:00.000Z') };
const past = { startsAt: new Date('2026-12-12T12:00:00.000Z'), endsAt: new Date('2026-12-13T21:00:00.000Z') };
const future = { startsAt: new Date('2027-02-01T12:00:00.000Z'), endsAt: new Date('2027-02-02T21:00:00.000Z') };

beforeAll(async () => {
  tenantId = randomUUID();
  suspendedTenantId = randomUUID();

  await adminPrisma.tenant.createMany({
    data: [
      { id: tenantId, slug: `f181-${RUN}`, name: `Situação ${RUN}`, status: 'ACTIVE', plan: 'PROFESSIONAL' },
      { id: suspendedTenantId, slug: `f181-susp-${RUN}`, name: `Suspensa ${RUN}`, status: 'SUSPENDED', plan: 'FREE' },
    ],
  });

  await createEvent(tenantId, 'esquecido', 'PUBLISHED', past);
  await createEvent(tenantId, 'abertas', 'REGISTRATION_OPEN', running);
  await createEvent(tenantId, 'encerrado-cedo', 'FINISHED', future);
  await createEvent(tenantId, 'fechadas-cedo', 'REGISTRATION_CLOSED', future);
  await createEvent(tenantId, 'rascunho', 'DRAFT', past);
  await createEvent(tenantId, 'cancelado', 'CANCELED', past);
  await createEvent(tenantId, 'arquivado', 'ARCHIVED', past);
  await createEvent(suspendedTenantId, 'suspensa', 'PUBLISHED', past);
});

afterAll(async () => {
  await adminPrisma.auditLog.deleteMany({ where: { tenantId: { in: [tenantId, suspendedTenantId] } } });
  await adminPrisma.tenant.deleteMany({ where: { id: { in: [tenantId, suspendedTenantId] } } });
  await adminPrisma.$disconnect();
});

describe('runEventStatusSweep', () => {
  it('avança o que o relógio manda, e só isso', async () => {
    const sweep = await runEventStatusSweep({ now: NOW, tenantIds: [tenantId, suspendedTenantId] });

    /** A instituição suspensa nem entra na passada. */
    expect(sweep).toMatchObject({ tenants: 1, changed: 2, failures: 0 });
    expect(sweep.byStatus).toEqual({ FINISHED: 1, IN_PROGRESS: 1 });

    expect(await statusOf(tenantId, 'esquecido')).toBe('FINISHED');
    expect(await statusOf(tenantId, 'abertas')).toBe('IN_PROGRESS');

    /** Decisões da organização não recuam. */
    expect(await statusOf(tenantId, 'encerrado-cedo')).toBe('FINISHED');
    expect(await statusOf(tenantId, 'fechadas-cedo')).toBe('REGISTRATION_CLOSED');

    /** Rascunho, cancelado e arquivado: intocados. */
    expect(await statusOf(tenantId, 'rascunho')).toBe('DRAFT');
    expect(await statusOf(tenantId, 'cancelado')).toBe('CANCELED');
    expect(await statusOf(tenantId, 'arquivado')).toBe('ARCHIVED');
    expect(await statusOf(suspendedTenantId, 'suspensa')).toBe('PUBLISHED');
  });

  it('cada troca entra na trilha, sem autor e com a origem', async () => {
    const rows = await adminPrisma.auditLog.findMany({
      where: { tenantId, entityType: 'event', entityId: { in: [ids.esquecido!, ids.abertas!] } },
      select: { entityId: true, userId: true, action: true, changes: true },
    });

    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.userId).toBeNull();
      expect(row.action).toBe('UPDATE');
      expect(row.changes).toMatchObject({ origem: { to: 'rotina' } });
    }
    const esquecido = rows.find((row) => row.entityId === ids.esquecido);
    expect(esquecido?.changes).toMatchObject({ status: { from: 'PUBLISHED', to: 'FINISHED' } });
  });

  it('é idempotente: a segunda passada não muda nem audita nada', async () => {
    const sweep = await runEventStatusSweep({ now: NOW, tenantIds: [tenantId] });
    expect(sweep).toMatchObject({ tenants: 1, changed: 0, failures: 0 });

    const count = await adminPrisma.auditLog.count({ where: { tenantId, entityType: 'event' } });
    expect(count).toBe(2);
  });

  it('o evento excluído (lógico) fica de fora', async () => {
    await createEvent(tenantId, 'excluido', 'PUBLISHED', past);
    await withTenant(tenantId, (tx) => tx.event.update({ where: { id: ids.excluido }, data: { deletedAt: NOW } }));

    const sweep = await runEventStatusSweep({ now: NOW, tenantIds: [tenantId] });
    expect(sweep.changed).toBe(0);
    expect(await statusOf(tenantId, 'excluido')).toBe('PUBLISHED');
  });
});
