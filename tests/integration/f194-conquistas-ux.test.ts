/**
 * FASE 194 — o que a tela de conquistas passou a pedir ao banco.
 *
 * - O extrato completo pagina pelo banco (`skip`), com desempate estável, e a contagem
 *   diz quantos lançamentos há — a tela anuncia o que esconde.
 * - O ranking do evento devolve a posição de quem ficou FORA do topo, com o mesmo
 *   desempate da lista.
 * - A visão da missão carrega o gatilho cru: é por ele que a tela decide o público.
 */
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { adminPrisma } from '../../src/lib/db/admin-client';
import { withTenant } from '../../src/lib/db/tenant-client';
import { awardForEvent } from '../../src/lib/gamification/reward-engine';
import { listMissions } from '../../src/lib/gamification/task-service';
import { countXpHistory, getEventLeaderboard, listXpHistory } from '../../src/lib/gamification/xp-service';
import { missionAudience } from '../../src/domain/gamification/gamification-facts';

const RUN = randomUUID().slice(0, 8);
let tenantId: string;
let eventId: string;

async function createUser(name: string): Promise<string> {
  const id = randomUUID();
  await adminPrisma.user.create({
    data: { id, name, email: `f194.${RUN}.${id.slice(0, 8)}@exemplo.test`, emailVerified: true },
  });
  await adminPrisma.userTenantProfile.create({
    data: { id: randomUUID(), tenantId, userId: id, status: 'ACTIVE', joinedAt: new Date() },
  });
  return id;
}

const award = (userId: string, amount: number, key: string) =>
  awardForEvent({
    tenantId,
    userId,
    source: 'BONUS',
    amount,
    eventId,
    reason: `lançamento ${key}`,
    idempotencyKey: `f194:${tenantId}:${key}`,
  });

beforeAll(async () => {
  tenantId = randomUUID();
  await adminPrisma.tenant.create({
    data: { id: tenantId, slug: `f194-${RUN}`, name: `Instituição F194 ${RUN}`, status: 'ACTIVE', plan: 'FREE', timezone: 'America/Bahia' },
  });
  eventId = randomUUID();
  await adminPrisma.event.create({
    data: {
      id: eventId,
      tenantId,
      slug: `f194-${RUN}`,
      title: 'Congresso F194',
      startsAt: new Date('2026-12-01T12:00:00Z'),
      endsAt: new Date('2027-01-20T12:00:00Z'),
    },
  });
});

afterAll(async () => {
  await adminPrisma.tenant.deleteMany({ where: { id: tenantId } });
  await adminPrisma.user.deleteMany({ where: { email: { contains: RUN } } });
  await adminPrisma.$disconnect();
});

describe('F194 · extrato completo por página (ADR-695)', () => {
  it('conta todos e pagina sem repetir nem pular lançamento', async () => {
    const userId = await createUser('Quem tem extrato');
    for (let index = 0; index < 7; index += 1) await award(userId, 10 + index, `extrato-${index}`);

    expect(await countXpHistory(tenantId, userId)).toBe(7);

    const first = await listXpHistory(tenantId, userId, 3, 0);
    const second = await listXpHistory(tenantId, userId, 3, 3);
    const third = await listXpHistory(tenantId, userId, 3, 6);
    const ids = [first, second, third].flatMap((page) => (page.ok ? page.entries.map((entry) => entry.id) : []));

    expect(ids).toHaveLength(7);
    expect(new Set(ids).size).toBe(7);
    expect(first.ok && first.entries[0]!.amount).toBe(16);
  });
});

describe('F194 · a sua posição no ranking do evento', () => {
  it('quem ficou fora do topo recebe a posição; quem está na lista também', async () => {
    const people = await Promise.all(['A', 'B', 'C', 'D'].map((name) => createUser(`Pessoa ${name}`)));
    await Promise.all(people.map((userId, index) => award(userId, (4 - index) * 100, `rank-${index}`)));

    const outside = await getEventLeaderboard(tenantId, eventId, { limit: 2, currentUserId: people[3]! });
    expect(outside.ok && outside.entries.map((entry) => entry.totalXp)).toEqual([400, 300]);
    expect(outside.ok && outside.self).toEqual({ position: 4, xp: 100 });

    const inside = await getEventLeaderboard(tenantId, eventId, { limit: 2, currentUserId: people[0]! });
    expect(inside.ok && inside.self).toEqual({ position: 1, xp: 400 });

    const nobody = await getEventLeaderboard(tenantId, eventId, { limit: 2, currentUserId: randomUUID() });
    expect(nobody.ok && nobody.self).toBeNull();
  });
});

describe('F194 · a missão carrega o gatilho cru (ADR-694)', () => {
  it('a missão de parecer chega com o gatilho, e o catálogo diz que é de revisor', async () => {
    const userId = await createUser('Quem vê missões');
    await withTenant(tenantId, (tx) =>
      tx.taskDefinition.create({
        data: {
          id: randomUUID(),
          tenantId,
          slug: `pareceres-${RUN}`,
          name: 'Revisor dedicado',
          kind: 'ACHIEVEMENT',
          trigger: 'REVIEW_COMPLETED',
          target: { count: 2 },
          xpReward: 250,
          metadata: {},
        },
      }),
    );

    const result = await listMissions(tenantId, userId);
    const mission = result.ok ? result.missions.find((item) => item.name === 'Revisor dedicado') : undefined;
    expect(mission?.trigger).toBe('REVIEW_COMPLETED');
    expect(missionAudience(mission!.trigger)).toBe('REVIEWER');
  });
});
