/**
 * A lista de missões diz de que evento cada uma é e encerra as do evento que acabou, contra o
 * banco de verdade: a concluída segue resgatável e a presença lançada com atraso ainda conta.
 */
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, expect, it } from 'vitest';

import { adminPrisma } from '../../src/lib/db/admin-client';
import { withTenant } from '../../src/lib/db/tenant-client';
import { awardForEvent } from '../../src/lib/gamification/reward-engine';
import { claimMission, listMissions } from '../../src/lib/gamification/task-service';

const RUN = randomUUID().slice(0, 8);
const DAY = 86_400_000;
const now = new Date();
const tenantId = randomUUID();
const userId = randomUUID();

async function createEvent(title: string, status: 'DRAFT' | 'PUBLISHED' | 'CANCELED', endsInDays: number) {
  const id = randomUUID();
  await adminPrisma.event.create({
    data: {
      id,
      tenantId,
      slug: `mpe-${RUN}-${id.slice(0, 6)}`,
      title,
      status,
      startsAt: new Date(now.getTime() + (endsInDays - 2) * DAY),
      endsAt: new Date(now.getTime() + endsInDays * DAY),
    },
  });
  return id;
}

async function createMission(
  name: string,
  eventId: string | null,
  trigger: 'CHECKIN' | 'CERTIFICATE_ISSUED' = 'CHECKIN',
) {
  const id = randomUUID();
  await withTenant(tenantId, (tx) =>
    tx.taskDefinition.create({
      data: { id, tenantId, eventId, slug: `${name}-${RUN}`, name, trigger, target: { count: 1 }, xpReward: 10 },
    }),
  );
  return id;
}

async function missions() {
  const result = await listMissions(tenantId, userId, { now });
  if (!result.ok) throw new Error(result.message);
  return new Map(result.missions.map((mission) => [mission.name, mission]));
}

beforeAll(async () => {
  await adminPrisma.tenant.create({
    data: {
      id: tenantId,
      slug: `mpe-${RUN}`,
      name: `Missões ${RUN}`,
      status: 'ACTIVE',
      plan: 'FREE',
      timezone: 'America/Bahia',
    },
  });
  await adminPrisma.user.create({
    data: { id: userId, name: 'Ana das missões', email: `mpe.${RUN}@exemplo.test`, emailVerified: true },
  });
  await adminPrisma.userTenantProfile.create({
    data: { id: randomUUID(), tenantId, userId, status: 'ACTIVE', joinedAt: now },
  });
});

afterAll(async () => {
  await adminPrisma.tenant.deleteMany({ where: { id: tenantId } });
  await adminPrisma.user.deleteMany({ where: { id: userId } });
  await adminPrisma.$disconnect();
});

it('diz o evento e encerra o que não dá mais para fazer', async () => {
  const past = await createEvent('Congresso passado', 'PUBLISHED', -10);
  const current = await createEvent('Congresso atual', 'PUBLISHED', 1);
  const draft = await createEvent('Segredo', 'DRAFT', 30);
  const canceled = await createEvent('Cancelado', 'CANCELED', 30);
  const late = await createMission('presenca-passada', past);
  await createMission('certificado-passado', past, 'CERTIFICATE_ISSUED');
  await createMission('presenca-atual', current);
  await createMission('da-instituicao', null);
  await createMission('do-rascunho', draft);
  await createMission('do-cancelado', canceled, 'CERTIFICATE_ISSUED');

  const before = await missions();
  expect(before.get('presenca-passada')).toMatchObject({
    status: 'EXPIRED',
    claimable: false,
    event: { id: past, title: 'Congresso passado', over: true },
  });
  expect(before.get('certificado-passado')).toMatchObject({ status: 'NOT_STARTED', event: { over: true } });
  expect(before.get('presenca-atual')).toMatchObject({ status: 'NOT_STARTED', event: { id: current, over: false } });
  expect(before.get('da-instituicao')).toMatchObject({ status: 'NOT_STARTED', event: null });
  expect(before.get('do-rascunho')?.event).toBeNull();
  expect(before.get('do-cancelado')).toMatchObject({ status: 'EXPIRED', event: { over: true } });

  /** A leitura do balcão sincronizada depois do evento. */
  const award = await awardForEvent({
    tenantId,
    userId,
    source: 'CHECKIN',
    eventId: past,
    idempotencyKey: `mpe:${tenantId}:atrasada`,
  });
  expect(award.ok).toBe(true);
  expect((await missions()).get('presenca-passada')).toMatchObject({ status: 'COMPLETED', claimable: true });

  const claimed = await claimMission({ tenantId, userId, taskDefinitionId: late });
  expect(claimed.ok).toBe(true);
  expect((await missions()).get('presenca-passada')).toMatchObject({ status: 'CLAIMED' });
});
