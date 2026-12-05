/**
 * FASE 179 — contra o banco de verdade, sob RLS:
 *  1. "pronta para resgatar" dá o MESMO número no painel, no sino e em Conquistas
 *     (antes: o painel contava a diária de ontem e a missão excluída);
 *  2. a missão de resgate automático se resgata sozinha, com o XP marcado no evento;
 *  3. o funil conta pessoas, não janelas, e acha quem está a um passo;
 *  4. o pacote cria cartas e missões ligadas, não duplica ao repetir nem com duas
 *     aplicações simultâneas;
 *  5. o ranking do evento soma o saldo do evento e só ele.
 */
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { adminPrisma } from '../../src/lib/db/admin-client';
import { withTenant } from '../../src/lib/db/tenant-client';
import { awardForEvent } from '../../src/lib/gamification/reward-engine';
import { listMissions } from '../../src/lib/gamification/task-service';
import { getEventLeaderboard, getXpProfile, listRankingEvents } from '../../src/lib/gamification/xp-service';
import { readNotificationFeed } from '../../src/lib/communication/notification-feed-service';
import { readGamificationEngagement } from '../../src/lib/gamification/engagement-service';
import { applyGamificationPack } from '../../src/lib/gamification/gamification-pack-service';
import { findGamificationPack } from '../../src/domain/gamification/gamification-packs';
import { ONCE_PERIOD_KEY, taskPeriodKey } from '../../src/domain/gamification/task-rules';

const RUN = randomUUID().slice(0, 8);
const TZ = 'America/Bahia';
let tenantId: string;
let actorId: string;

async function createUser(name: string): Promise<string> {
  const id = randomUUID();
  await adminPrisma.user.create({
    data: { id, name, email: `f179.${RUN}.${id.slice(0, 8)}@exemplo.test`, emailVerified: true },
  });
  await adminPrisma.userTenantProfile.create({
    data: { id: randomUUID(), tenantId, userId: id, status: 'ACTIVE', joinedAt: new Date() },
  });
  return id;
}

async function createEvent(title: string): Promise<string> {
  const id = randomUUID();
  await adminPrisma.event.create({
    data: {
      id,
      tenantId,
      slug: `f179-${RUN}-${id.slice(0, 6)}`,
      title,
      startsAt: new Date('2026-12-01T12:00:00Z'),
      endsAt: new Date('2026-12-20T12:00:00Z'),
    },
  });
  return id;
}

async function createMission(data: {
  slug: string;
  kind?: 'ONE_OFF' | 'DAILY';
  trigger?: 'CHECKIN' | 'ACTIVITY_ATTENDANCE';
  count?: number;
  metadata?: object;
  rewardCardTemplateId?: string;
  eventId?: string;
  deletedAt?: Date;
}): Promise<string> {
  const id = randomUUID();
  await withTenant(tenantId, (tx) =>
    tx.taskDefinition.create({
      data: {
        id,
        tenantId,
        slug: `${data.slug}-${RUN}`,
        name: `Missão ${data.slug}`,
        kind: data.kind ?? 'ONE_OFF',
        trigger: data.trigger ?? 'CHECKIN',
        target: { count: data.count ?? 1 },
        xpReward: 25,
        metadata: data.metadata ?? {},
        rewardCardTemplateId: data.rewardCardTemplateId ?? null,
        eventId: data.eventId ?? null,
        deletedAt: data.deletedAt ?? null,
      },
    }),
  );
  return id;
}

async function progress(data: {
  userId: string;
  taskDefinitionId: string;
  status: 'IN_PROGRESS' | 'COMPLETED' | 'CLAIMED';
  progress: number;
  target: number;
  periodKey: string;
  completedAt?: Date;
}): Promise<void> {
  await withTenant(tenantId, (tx) =>
    tx.userTaskProgress.create({
      data: { id: randomUUID(), tenantId, ...data, startedAt: new Date() },
    }),
  );
}

beforeAll(async () => {
  tenantId = randomUUID();
  await adminPrisma.tenant.create({
    data: { id: tenantId, slug: `f179-${RUN}`, name: `Instituição F179 ${RUN}`, status: 'ACTIVE', plan: 'FREE', timezone: TZ },
  });
  actorId = await createUser('Organização');
});

afterAll(async () => {
  await adminPrisma.tenant.deleteMany({ where: { id: tenantId } });
  await adminPrisma.user.deleteMany({ where: { email: { contains: RUN } } });
  await adminPrisma.$disconnect();
});

describe('F179 · "pronta para resgatar" tem um número só (ADR-629)', () => {
  it('painel, sino e Conquistas contam 1 — a diária de ontem e a missão excluída ficam de fora', async () => {
    const userId = await createUser('Quem concluiu');
    const now = new Date();
    const yesterday = new Date(now.getTime() - 24 * 3_600_000);

    const once = await createMission({ slug: 'unica' });
    const daily = await createMission({ slug: 'diaria', kind: 'DAILY' });
    const deleted = await createMission({ slug: 'excluida', deletedAt: now });

    await progress({ userId, taskDefinitionId: once, status: 'COMPLETED', progress: 1, target: 1, periodKey: ONCE_PERIOD_KEY, completedAt: now });
    await progress({
      userId,
      taskDefinitionId: daily,
      status: 'COMPLETED',
      progress: 1,
      target: 1,
      periodKey: taskPeriodKey({ kind: 'DAILY', repeatEveryHours: 0, startsAt: null, endsAt: null }, yesterday, TZ),
      completedAt: yesterday,
    });
    await progress({ userId, taskDefinitionId: deleted, status: 'COMPLETED', progress: 1, target: 1, periodKey: ONCE_PERIOD_KEY, completedAt: now });

    const profile = await getXpProfile(tenantId, userId);
    expect(profile.ok && profile.profile.claimableTasks).toBe(1);

    const feed = await readNotificationFeed({ tenantId, userId });
    const missionItems = feed.ok ? feed.items.filter((item) => item.kind === 'MISSION') : [];
    expect(missionItems.map((item) => item.title)).toEqual(['Missão concluída: resgate “Missão unica”']);

    const conquistas = await listMissions(tenantId, userId);
    expect(conquistas.ok && conquistas.missions.filter((mission) => mission.claimable).length).toBe(1);
  });
});

describe('F179 · resgate automático (ADR-630)', () => {
  it('a missão marcada se resgata sozinha, com a carta e o XP do resgate marcados no evento', async () => {
    const userId = await createUser('Quem chegou');
    const eventId = await createEvent('Evento do resgate automático');
    const cardId = randomUUID();
    await withTenant(tenantId, (tx) =>
      tx.cardTemplate.create({
        data: { id: cardId, tenantId, slug: `premio-auto-${RUN}`, name: 'Prêmio automático', rarity: 'RARE', trigger: 'MANUAL_GRANT' },
      }),
    );
    const auto = await createMission({ slug: 'auto', metadata: { autoClaim: true }, rewardCardTemplateId: cardId, eventId });
    const manual = await createMission({ slug: 'manual', eventId });

    const result = await awardForEvent({
      tenantId,
      userId,
      source: 'CHECKIN',
      eventId,
      idempotencyKey: `f179:auto:${tenantId}:${userId}`,
    });
    expect(result.ok).toBe(true);

    const rows = await withTenant(tenantId, (tx) =>
      tx.userTaskProgress.findMany({ where: { userId }, select: { taskDefinitionId: true, status: true } }),
    );
    expect(rows.find((row) => row.taskDefinitionId === auto)?.status).toBe('CLAIMED');
    expect(rows.find((row) => row.taskDefinitionId === manual)?.status).toBe('COMPLETED');

    const claimXp = await withTenant(tenantId, (tx) =>
      tx.xpTransaction.findMany({ where: { userId, source: 'TASK_COMPLETED' }, select: { eventId: true, amount: true } }),
    );
    /** Só o resgate automático creditou: o manual espera o botão. */
    expect(claimXp).toEqual([{ eventId, amount: 25 }]);

    const card = await withTenant(tenantId, (tx) => tx.userCard.findFirst({ where: { userId, cardTemplateId: cardId } }));
    expect(card?.sourceRef?.startsWith('task:')).toBe(true);

    /** O mesmo fato de novo não resgata de novo. */
    await awardForEvent({ tenantId, userId, source: 'CHECKIN', eventId, idempotencyKey: `f179:auto:${tenantId}:${userId}` });
    const again = await withTenant(tenantId, (tx) => tx.xpTransaction.count({ where: { userId, source: 'TASK_COMPLETED' } }));
    expect(again).toBe(1);
  });
});

describe('F179 · funil de engajamento (ADR-631)', () => {
  it('conta pessoas, não janelas, e acha quem está a um passo', async () => {
    const missionId = await createMission({ slug: 'funil', trigger: 'ACTIVITY_ATTENDANCE', count: 3 });
    const [ana, bia, caio, davi] = await Promise.all(['Ana', 'Bia', 'Caio', 'Davi'].map((name) => createUser(`${name} ${RUN}`)));

    /** Ana resgatou em DUAS janelas: continua sendo uma pessoa. */
    await progress({ userId: ana!, taskDefinitionId: missionId, status: 'CLAIMED', progress: 3, target: 3, periodKey: 'antiga' });
    await progress({ userId: ana!, taskDefinitionId: missionId, status: 'CLAIMED', progress: 3, target: 3, periodKey: ONCE_PERIOD_KEY });
    /** …e voltou a jogar noutra janela (a diária de hoje): ainda é UMA pessoa que começou. */
    await progress({ userId: ana!, taskDefinitionId: missionId, status: 'IN_PROGRESS', progress: 1, target: 3, periodKey: 'nova' });
    await progress({ userId: bia!, taskDefinitionId: missionId, status: 'COMPLETED', progress: 3, target: 3, periodKey: ONCE_PERIOD_KEY });
    await progress({ userId: caio!, taskDefinitionId: missionId, status: 'IN_PROGRESS', progress: 2, target: 3, periodKey: ONCE_PERIOD_KEY });
    await progress({ userId: davi!, taskDefinitionId: missionId, status: 'IN_PROGRESS', progress: 1, target: 3, periodKey: ONCE_PERIOD_KEY });

    const engagement = await withTenant(tenantId, (tx) => readGamificationEngagement(tx, { tenantId }));
    const row = engagement.missions.find((mission) => mission.id === missionId)!;
    expect({ started: row.started, completed: row.completed, claimed: row.claimed }).toEqual({ started: 4, completed: 2, claimed: 1 });
    expect(row.oneActionAway.map((person) => person.name)).toEqual([`Caio ${RUN}`]);
    expect(row.oneActionAwayTotal).toBe(1);
  });
});

describe('F179 · pacote pronto (ADR-632)', () => {
  it('cria cartas e missões ligadas; repetir não duplica e diz o que pulou', async () => {
    const pack = findGamificationPack('SIMPOSIO')!;
    const eventId = await createEvent('Simpósio do pacote');

    const first = await applyGamificationPack({ tenantId, actorId, packId: 'SIMPOSIO', eventId });
    expect(first.ok && [first.cardsCreated, first.missionsCreated]).toEqual([pack.cards.length, pack.missions.length]);

    const missions = await withTenant(tenantId, (tx) =>
      tx.taskDefinition.findMany({
        where: { eventId },
        select: { slug: true, rewardCardTemplateId: true, rewardCard: { select: { slug: true } } },
      }),
    );
    expect(missions).toHaveLength(pack.missions.length);
    const presenca = missions.find((mission) => mission.slug.startsWith('presenca-tripla-'))!;
    expect(presenca.rewardCard?.slug.startsWith('veterano-do-simposio-')).toBe(true);

    const second = await applyGamificationPack({ tenantId, actorId, packId: 'SIMPOSIO', eventId });
    expect(second.ok && [second.cardsCreated, second.missionsCreated, second.skipped.length]).toEqual([
      0,
      0,
      pack.cards.length + pack.missions.length,
    ]);
  });

  it('duas aplicações ao mesmo tempo terminam com UM conjunto — nada pela metade', async () => {
    const pack = findGamificationPack('WORKSHOP')!;
    const eventId = await createEvent('Workshop concorrente');
    const results = await Promise.all([
      applyGamificationPack({ tenantId, actorId, packId: 'WORKSHOP', eventId }),
      applyGamificationPack({ tenantId, actorId, packId: 'WORKSHOP', eventId }),
    ]);
    for (const result of results) {
      if (!result.ok) expect(result.code).toBe('CONFLICT');
    }
    const [missions, cards] = await withTenant(tenantId, (tx) =>
      Promise.all([tx.taskDefinition.count({ where: { eventId } }), tx.cardTemplate.count({ where: { eventId } })]),
    );
    expect([missions, cards]).toEqual([pack.missions.length, pack.cards.length]);
  });

  it('evento de outra instituição é recusado', async () => {
    const result = await applyGamificationPack({ tenantId, actorId, packId: 'WORKSHOP', eventId: randomUUID() });
    expect(result.ok ? null : result.code).toBe('NOT_FOUND');
  });
});

describe('F179 · ranking por evento (ADR-633)', () => {
  it('soma o saldo DO evento, desconta o estorno e só oferece o evento em que a pessoa pontuou', async () => {
    const e1 = await createEvent('Congresso 1');
    const e2 = await createEvent('Congresso 2');
    const ana = await createUser('Ana do ranking');
    const bia = await createUser('Bia do ranking');

    const award = (userId: string, eventId: string, amount: number, key: string, source: 'BONUS' | 'ADMIN_ADJUSTMENT' = 'BONUS') =>
      awardForEvent({ tenantId, userId, source, amount, eventId, reason: 'teste', idempotencyKey: `f179:rank:${tenantId}:${key}` });

    await award(ana, e1, 50, 'a1');
    await award(ana, e1, -40, 'a1-estorno', 'ADMIN_ADJUSTMENT');
    await award(bia, e1, 30, 'b1');
    await award(bia, e2, 100, 'b2');

    const r1 = await getEventLeaderboard(tenantId, e1, { currentUserId: ana });
    expect(r1.ok && r1.entries.map((entry) => [entry.name, entry.totalXp, entry.isCurrentUser])).toEqual([
      ['Bia do ranking', 30, false],
      ['Ana do ranking', 10, true],
    ]);

    const r2 = await getEventLeaderboard(tenantId, e2);
    expect(r2.ok && r2.entries.map((entry) => entry.totalXp)).toEqual([100]);

    const offered = await listRankingEvents(tenantId, ana);
    expect(offered.map((event) => event.id)).toEqual([e1]);
  });
});
