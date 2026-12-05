/**
 * FASE 178 — missões e cartas contra o banco de verdade, sob RLS:
 *  1. a missão sem progresso mostra a meta da definição (0/3, não 0/1);
 *  2. completa, ela aparece no sino; resgatada, sai — e a carta-prêmio diz no verso
 *     de qual missão veio;
 *  3. "uma por pessoa" não duplica nem com cinco concessões ao mesmo tempo, e "as N
 *     primeiras pessoas" para em N com gente disputando;
 *  4. a chance de cair é decidida pela sorte recebida.
 */
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { adminPrisma } from '../../src/lib/db/admin-client';
import { withTenant } from '../../src/lib/db/tenant-client';
import { awardForEvent, grantCardForTrigger } from '../../src/lib/gamification/reward-engine';
import { claimMission, listMissions } from '../../src/lib/gamification/task-service';
import { getAlbum } from '../../src/lib/gamification/card-service';
import { readNotificationFeed } from '../../src/lib/communication/notification-feed-service';

const RUN = randomUUID().slice(0, 8);
let tenantId: string;

async function createUser(name: string): Promise<string> {
  const id = randomUUID();
  await adminPrisma.user.create({
    data: { id, name, email: `f178.${RUN}.${id.slice(0, 8)}@exemplo.test`, emailVerified: true },
  });
  await adminPrisma.userTenantProfile.create({
    data: { id: randomUUID(), tenantId, userId: id, status: 'ACTIVE', joinedAt: new Date() },
  });
  return id;
}

async function createCard(data: {
  slug: string;
  trigger: 'MANUAL_GRANT' | 'SPONSOR_QR' | 'RAFFLE_WON';
  triggerCondition?: object;
  maxSupply?: number;
}): Promise<string> {
  const id = randomUUID();
  await withTenant(tenantId, (tx) =>
    tx.cardTemplate.create({
      data: {
        id,
        tenantId,
        slug: data.slug,
        name: `Carta ${data.slug}`,
        rarity: 'RARE',
        trigger: data.trigger,
        triggerCondition: data.triggerCondition ?? {},
        maxSupply: data.maxSupply ?? 0,
      },
    }),
  );
  return id;
}

async function copiesOf(templateId: string, userId?: string): Promise<number> {
  const rows = await withTenant(tenantId, (tx) =>
    tx.userCard.findMany({ where: { cardTemplateId: templateId, ...(userId ? { userId } : {}) } }),
  );
  return rows.reduce((total, row) => total + row.quantity, 0);
}

beforeAll(async () => {
  tenantId = randomUUID();
  await adminPrisma.tenant.create({
    data: {
      id: tenantId,
      slug: `f178-${RUN}`,
      name: `Instituição F178 ${RUN}`,
      status: 'ACTIVE',
      plan: 'FREE',
      timezone: 'America/Bahia',
    },
  });
});

afterAll(async () => {
  await adminPrisma.tenant.deleteMany({ where: { id: tenantId } });
  await adminPrisma.user.deleteMany({ where: { email: { contains: RUN } } });
  await adminPrisma.$disconnect();
});

describe('F178 · missão: meta, sino e carta-prêmio', () => {
  it('mostra 0/3, avisa no sino ao completar e a carta diz de qual missão veio', async () => {
    const userId = await createUser('Participante da missão');
    const rewardCardId = await createCard({ slug: `premio-${RUN}`, trigger: 'MANUAL_GRANT' });
    const missionId = randomUUID();
    await withTenant(tenantId, (tx) =>
      tx.taskDefinition.create({
        data: {
          id: missionId,
          tenantId,
          slug: `tres-checkins-${RUN}`,
          name: 'Três chegadas',
          kind: 'ONE_OFF',
          trigger: 'CHECKIN',
          target: { count: 3 },
          xpReward: 30,
          rewardCardTemplateId: rewardCardId,
        },
      }),
    );

    /** 1. Sem progresso gravado, a meta é a da definição. */
    const antes = await listMissions(tenantId, userId);
    expect(antes.ok).toBe(true);
    if (!antes.ok) return;
    const vista = antes.missions.find((mission) => mission.taskDefinitionId === missionId);
    expect(vista).toMatchObject({ progress: 0, target: 3 });
    expect(vista?.triggerLabel).toMatch(/3/);
    expect(vista?.rewardCard?.name).toBe(`Carta premio-${RUN}`);

    for (let vez = 0; vez < 3; vez += 1) {
      const result = await awardForEvent({
        tenantId,
        userId,
        source: 'CHECKIN',
        idempotencyKey: `f178:${tenantId}:${userId}:checkin:${vez}`,
      });
      expect(result.ok).toBe(true);
    }

    /** 2. Completa e não resgatada: o sino chama para o resgate. */
    const sino = await readNotificationFeed({ tenantId, userId });
    expect(sino.ok).toBe(true);
    if (!sino.ok) return;
    const aviso = sino.items.find((item) => item.kind === 'MISSION');
    expect(aviso?.title).toBe('Missão concluída: resgate “Três chegadas”');
    expect(aviso?.path).toBe('/conquistas#missoes');

    const resgate = await claimMission({ tenantId, userId, taskDefinitionId: missionId });
    expect(resgate.ok, resgate.ok ? '' : resgate.message).toBe(true);

    const depois = await readNotificationFeed({ tenantId, userId });
    expect(depois.ok && depois.items.some((item) => item.kind === 'MISSION')).toBe(false);

    /** 3. O verso da carta-prêmio cita a missão. */
    const album = await getAlbum(tenantId, userId);
    expect(album.ok).toBe(true);
    if (!album.ok) return;
    const carta = album.cards.find((card) => card.templateId === rewardCardId);
    expect(carta?.earnedFrom).toBe('Prêmio da missão “Três chegadas”');
  });

  it('a carta-prêmio ainda não ganha diz, no álbum, qual missão completar', async () => {
    const userId = await createUser('Quem ainda não tem');
    const album = await getAlbum(tenantId, userId);
    expect(album.ok).toBe(true);
    if (!album.ok) return;
    const vazia = album.cards.find((card) => card.slug === `premio-${RUN}`);
    expect(vazia?.howToEarn).toBe('Complete a missão “Três chegadas”');
  });
});

describe('F178 · uma por pessoa e as N primeiras (ADR-627)', () => {
  it('oito concessões simultâneas à mesma pessoa deixam UMA cópia (três pessoas)', async () => {
    const templateId = await createCard({
      slug: `uma-${RUN}`,
      trigger: 'SPONSOR_QR',
      triggerCondition: { perUser: 1 },
    });
    const pessoas = await Promise.all([1, 2, 3].map((n) => createUser(`Visitante do estande ${n}`)));

    /**
     * Oito ao mesmo tempo, por pessoa: todas leem "0 cópias" antes de travar a carta
     * (é o que o pré-filtro vê) — só a contagem DEPOIS da trava segura o limite.
     */
    for (const userId of pessoas) {
      const resultados = await Promise.all(
        Array.from({ length: 8 }, () =>
          grantCardForTrigger({ tenantId, userId, trigger: 'SPONSOR_QR', random: () => 0.1 }),
        ),
      );
      expect(resultados.every((result) => result.ok)).toBe(true);
      expect(await copiesOf(templateId, userId)).toBe(1);
    }

    /** Mais tarde, outra leitura: continua uma. */
    await grantCardForTrigger({ tenantId, userId: pessoas[0]!, trigger: 'SPONSOR_QR', random: () => 0.1 });
    expect(await copiesOf(templateId, pessoas[0])).toBe(1);

    /** A tiragem conta as cartas entregues: as reservas recusadas foram devolvidas. */
    const template = await withTenant(tenantId, (tx) =>
      tx.cardTemplate.findUniqueOrThrow({ where: { id: templateId }, select: { mintedCount: true } }),
    );
    expect(template.mintedCount).toBe(3);
  });

  it('"só as 2 primeiras pessoas": quatro disputando, duas levam, a tiragem fecha em 2', async () => {
    await withTenant(tenantId, (tx) => tx.cardTemplate.updateMany({ where: { trigger: 'SPONSOR_QR' }, data: { isActive: false } }));
    const templateId = await createCard({
      slug: `primeiras-${RUN}`,
      trigger: 'SPONSOR_QR',
      triggerCondition: { perUser: 1 },
      maxSupply: 2,
    });
    const pessoas = await Promise.all([1, 2, 3, 4].map((n) => createUser(`Disputa ${n}`)));

    await Promise.all(
      pessoas.flatMap((userId) =>
        [0, 1].map(() => grantCardForTrigger({ tenantId, userId, trigger: 'SPONSOR_QR', random: () => 0.1 })),
      ),
    );

    expect(await copiesOf(templateId)).toBe(2);
    for (const userId of pessoas) expect(await copiesOf(templateId, userId)).toBeLessThanOrEqual(1);
    const template = await withTenant(tenantId, (tx) =>
      tx.cardTemplate.findUniqueOrThrow({ where: { id: templateId }, select: { mintedCount: true } }),
    );
    expect(template.mintedCount).toBe(2);
  });
});

describe('F178 · chance de cair', () => {
  it('com 25%, a sorte 0,9 não dá carta e a 0,1 dá', async () => {
    const templateId = await createCard({ slug: `chance-${RUN}`, trigger: 'RAFFLE_WON', triggerCondition: { chance: 25 } });
    const userId = await createUser('Sorteada');

    await grantCardForTrigger({ tenantId, userId, trigger: 'RAFFLE_WON', random: () => 0.9 });
    expect(await copiesOf(templateId, userId)).toBe(0);

    await grantCardForTrigger({ tenantId, userId, trigger: 'RAFFLE_WON', random: () => 0.1 });
    expect(await copiesOf(templateId, userId)).toBe(1);
  });
});
