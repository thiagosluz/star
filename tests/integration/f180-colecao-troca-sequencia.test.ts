/**
 * FASE 180 — contra o banco de verdade, sob RLS:
 *  1. a coleção do evento: quem completa o conjunto ganha a carta-bônus, uma vez;
 *     as DUAS últimas cartas chegando ao mesmo tempo dão exatamente um bônus; quem
 *     completou antes de o bônus existir o recebe na próxima carta do evento;
 *  2. a troca de repetidas: tira 3, paga XP (no mesmo livro-razão, sem evento e sem
 *     mexer na ofensiva) ou a holográfica (sem gastar tiragem), sobe o nível até 5,
 *     nunca leva a primeira cópia — nem com dois cliques simultâneos;
 *  3. a sequência: a próxima missão fica travada até a anterior terminar, o fato
 *     que conclui a anterior não conta para a próxima, a anterior excluída destrava,
 *     e o ciclo é recusado ao salvar.
 */
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { adminPrisma } from '../../src/lib/db/admin-client';
import { withTenant } from '../../src/lib/db/tenant-client';
import { awardForEvent, grantCardForTrigger } from '../../src/lib/gamification/reward-engine';
import { getAlbum } from '../../src/lib/gamification/card-service';
import { tradeDuplicates } from '../../src/lib/gamification/card-trade-service';
import { listMissions } from '../../src/lib/gamification/task-service';
import { saveMission } from '../../src/lib/admin/gamification-admin-service';

const RUN = randomUUID().slice(0, 8);
const TZ = 'America/Bahia';
/** Nunca holográfica: a sorte da variante não pode decidir o que o teste mede. */
const NO_FOIL = () => 0.999;
let tenantId: string;
let actorId: string;

async function createUser(name: string): Promise<string> {
  const id = randomUUID();
  await adminPrisma.user.create({
    data: { id, name, email: `f180.${RUN}.${id.slice(0, 8)}@exemplo.test`, emailVerified: true },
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
      slug: `f180-${RUN}-${id.slice(0, 6)}`,
      title,
      startsAt: new Date('2026-12-01T12:00:00Z'),
      endsAt: new Date('2026-12-20T12:00:00Z'),
    },
  });
  return id;
}

async function createCard(data: {
  name: string;
  eventId?: string | null;
  trigger?: 'MANUAL_GRANT' | 'COLLECTION_COMPLETE';
  rarity?: 'COMMON' | 'RARE' | 'EPIC';
  isSecret?: boolean;
  maxSupply?: number;
}): Promise<string> {
  const id = randomUUID();
  await withTenant(tenantId, (tx) =>
    tx.cardTemplate.create({
      data: {
        id,
        tenantId,
        slug: `c-${RUN}-${id.slice(0, 8)}`,
        name: data.name,
        rarity: data.rarity ?? 'COMMON',
        trigger: data.trigger ?? 'MANUAL_GRANT',
        eventId: data.eventId ?? null,
        isSecret: data.isSecret ?? false,
        maxSupply: data.maxSupply ?? 0,
        /** A regra gravada pede 5 por pessoa: a coleção tem de forçar 1 mesmo assim. */
        triggerCondition: data.trigger === 'COLLECTION_COMPLETE' ? { perUser: 5 } : {},
      },
    }),
  );
  return id;
}

/** Perfil de XP com um crédito real: a carta solta não cria perfil, o fato cria. */
async function ensureProfile(userId: string) {
  const result = await awardForEvent({ tenantId, userId, source: 'REFERRAL', idempotencyKey: `f180:perfil:${userId}` });
  expect(result.ok).toBe(true);
}

async function give(userId: string, templateId: string, eventId: string | null) {
  const result = await grantCardForTrigger({
    tenantId,
    userId,
    trigger: 'MANUAL_GRANT',
    templateId,
    eventId,
    random: NO_FOIL,
  });
  expect(result.ok).toBe(true);
  return result;
}

async function copies(userId: string, templateId: string) {
  return withTenant(tenantId, (tx) =>
    tx.userCard.findMany({
      where: { userId, cardTemplateId: templateId },
      select: { id: true, quantity: true, isFoil: true, level: true, source: true, sourceRef: true },
      orderBy: { isFoil: 'asc' },
    }),
  );
}

beforeAll(async () => {
  tenantId = randomUUID();
  await adminPrisma.tenant.create({
    data: { id: tenantId, slug: `f180-${RUN}`, name: `Instituição F180 ${RUN}`, status: 'ACTIVE', plan: 'FREE', timezone: TZ },
  });
  actorId = await createUser('Organização');
});

afterAll(async () => {
  await adminPrisma.tenant.deleteMany({ where: { id: tenantId } });
  await adminPrisma.user.deleteMany({ where: { email: { contains: RUN } } });
  await adminPrisma.$disconnect();
});

// ───────────────────────────────────────────────────────────────────────────────
describe('F180 · coleção do evento e carta-bônus (ADR-634)', () => {
  it('a última carta do conjunto entrega o bônus — uma vez, com origem na coleção — e o álbum mostra o progresso', async () => {
    const eventId = await createEvent('Congresso da Coleção');
    const a = await createCard({ name: 'Abertura', eventId });
    const b = await createCard({ name: 'Plenária', eventId });
    const secret = await createCard({ name: 'Bastidores', eventId, isSecret: true });
    const other = await createCard({ name: 'Da instituição', eventId: null });
    const bonus = await createCard({ name: 'Colecionador', eventId, trigger: 'COLLECTION_COMPLETE', rarity: 'EPIC' });
    const userId = await createUser('Colecionadora');
    await ensureProfile(userId);

    await give(userId, a, eventId);
    await give(userId, other, null);

    const midway = await getAlbum(tenantId, userId);
    expect(midway.ok).toBe(true);
    if (!midway.ok) return;
    const collection = midway.collections.find((entry) => entry.eventId === eventId);
    expect(collection?.progress).toMatchObject({ owned: 1, total: 3, complete: false, missingSecret: 1 });
    expect(collection?.missingLabel).toBe('Faltam 2: Plenária e 1 carta secreta');
    expect(collection?.bonusNames).toEqual(['Colecionador']);

    await give(userId, b, eventId);
    expect(await copies(userId, bonus)).toHaveLength(0);

    const last = await give(userId, secret, eventId);
    expect(last.ok && last.cards.map((card) => card.templateId)).toContain(bonus);
    const [bonusRow] = await copies(userId, bonus);
    expect(bonusRow).toMatchObject({ quantity: 1, source: 'COLLECTION_COMPLETE', sourceRef: `colecao:${eventId}` });

    /** Repetir uma carta do conjunto não dá um segundo bônus (perUser gravado = 5). */
    await give(userId, a, eventId);
    expect((await copies(userId, bonus))[0]?.quantity).toBe(1);

    const done = await getAlbum(tenantId, userId);
    expect(done.ok && done.collections.find((entry) => entry.eventId === eventId)?.bonusOwned).toBe(true);
    const profile = await withTenant(tenantId, (tx) =>
      tx.userXpProfile.findFirst({ where: { userId }, select: { cardsCollected: true } }),
    );
    /** a, outra, b, secreta e o bônus. */
    expect(profile?.cardsCollected).toBe(5);
  });

  it('as DUAS últimas cartas chegando ao mesmo tempo entregam exatamente um bônus', async () => {
    const eventId = await createEvent('Congresso Simultâneo');
    const a = await createCard({ name: 'A', eventId });
    const b = await createCard({ name: 'B', eventId });
    const c = await createCard({ name: 'C', eventId });
    const bonus = await createCard({ name: 'Bônus simultâneo', eventId, trigger: 'COLLECTION_COMPLETE' });

    /** Várias rodadas: a corrida aparece só às vezes; sem a trava, alguma rodada daria 0. */
    for (let round = 0; round < 4; round += 1) {
      const userId = await createUser(`Simultânea ${round}`);
      await give(userId, a, eventId);
      await Promise.all([give(userId, b, eventId), give(userId, c, eventId)]);
      const rows = await copies(userId, bonus);
      expect(rows.reduce((sum, row) => sum + row.quantity, 0)).toBe(1);
    }
  });

  it('quem completou ANTES de o bônus existir o recebe na próxima carta do evento, mesmo repetida', async () => {
    const eventId = await createEvent('Congresso Retroativo');
    const a = await createCard({ name: 'Única do evento', eventId });
    const userId = await createUser('Pioneira');
    await give(userId, a, eventId);

    const bonus = await createCard({ name: 'Bônus tardio', eventId, trigger: 'COLLECTION_COMPLETE' });
    expect(await copies(userId, bonus)).toHaveLength(0);

    await give(userId, a, eventId);
    expect((await copies(userId, bonus))[0]?.quantity).toBe(1);
  });

  it('evento sem carta-bônus não vira coleção no álbum', async () => {
    const eventId = await createEvent('Sem bônus');
    const a = await createCard({ name: 'Solta', eventId });
    const userId = await createUser('Sem objetivo');
    await give(userId, a, eventId);
    const album = await getAlbum(tenantId, userId);
    expect(album.ok && album.collections.some((entry) => entry.eventId === eventId)).toBe(false);
  });
});

// ───────────────────────────────────────────────────────────────────────────────
describe('F180 · troca de repetidas e nível da carta (ADR-635)', () => {
  async function withCopies(name: string, quantity: number, rarity: 'COMMON' | 'RARE' | 'EPIC' = 'RARE') {
    const templateId = await createCard({ name, rarity, maxSupply: 100 });
    const userId = await createUser(`Dono de ${name}`);
    await ensureProfile(userId);
    for (let i = 0; i < quantity; i += 1) await give(userId, templateId, null);
    const [plain] = await copies(userId, templateId);
    return { templateId, userId, userCardId: plain!.id };
  }

  it('XP: tira 3, credita pela raridade no livro-razão sem evento, sobe o nível e não mexe na ofensiva', async () => {
    const { templateId, userId, userCardId } = await withCopies('Rara repetida', 4, 'RARE');
    const before = await withTenant(tenantId, (tx) =>
      tx.userXpProfile.findFirstOrThrow({ where: { userId }, select: { totalXp: true, currentStreak: true, lastActivityAt: true } }),
    );

    const result = await tradeDuplicates({ tenantId, userId, userCardId, mode: 'XP' });
    expect(result).toMatchObject({ ok: true, xp: 30, levelBefore: 1, levelAfter: 2, quantityAfter: 1 });

    const [plain] = await copies(userId, templateId);
    expect(plain).toMatchObject({ quantity: 1, level: 2 });

    const ledger = await withTenant(tenantId, (tx) =>
      tx.xpTransaction.findMany({ where: { userId, source: 'CARD_TRADE' }, select: { amount: true, eventId: true } }),
    );
    expect(ledger).toEqual([{ amount: 30, eventId: null }]);

    const after = await withTenant(tenantId, (tx) =>
      tx.userXpProfile.findFirstOrThrow({ where: { userId }, select: { totalXp: true, currentStreak: true, lastActivityAt: true } }),
    );
    expect(after.totalXp).toBe(before.totalXp + 30);
    expect(after.currentStreak).toBe(before.currentStreak);
    expect(after.lastActivityAt?.getTime() ?? null).toBe(before.lastActivityAt?.getTime() ?? null);

    const audit = await adminPrisma.auditLog.findFirst({
      where: { tenantId, entityType: 'user_card_trade', entityId: userCardId },
      select: { action: true },
    });
    expect(audit?.action).toBe('UPDATE');
  });

  it('holográfica: cria a cópia foil sem gastar tiragem, com o verso dizendo de onde veio', async () => {
    const { templateId, userId, userCardId } = await withCopies('Comum para foil', 4, 'COMMON');
    const minted = await withTenant(tenantId, (tx) =>
      tx.cardTemplate.findUniqueOrThrow({ where: { id: templateId }, select: { mintedCount: true } }),
    );

    const result = await tradeDuplicates({ tenantId, userId, userCardId, mode: 'FOIL' });
    expect(result).toMatchObject({ ok: true, xp: 0, levelAfter: 2 });

    const rows = await copies(userId, templateId);
    expect(rows.map((row) => [row.isFoil, row.quantity])).toEqual([
      [false, 1],
      [true, 1],
    ]);
    expect(rows[1]?.sourceRef).toMatch(/^troca:/);
    const mintedAfter = await withTenant(tenantId, (tx) =>
      tx.cardTemplate.findUniqueOrThrow({ where: { id: templateId }, select: { mintedCount: true } }),
    );
    expect(mintedAfter.mintedCount).toBe(minted.mintedCount);

    const album = await getAlbum(tenantId, userId);
    const card = album.ok ? album.cards.find((entry) => entry.templateId === templateId) : null;
    expect(card).toMatchObject({ isFoil: true, level: 2, plainQuantity: 1 });
  });

  it('com 3 cópias recusa — a primeira nunca entra — e dois cliques simultâneos fazem UMA troca', async () => {
    const three = await withCopies('Só três', 3);
    const refused = await tradeDuplicates({ tenantId, userId: three.userId, userCardId: three.userCardId, mode: 'XP' });
    expect(refused).toMatchObject({ ok: false, code: 'NOT_ENOUGH' });
    expect((await copies(three.userId, three.templateId))[0]?.quantity).toBe(3);

    const four = await withCopies('Quatro disputadas', 4);
    const results = await Promise.all([
      tradeDuplicates({ tenantId, userId: four.userId, userCardId: four.userCardId, mode: 'XP' }),
      tradeDuplicates({ tenantId, userId: four.userId, userCardId: four.userCardId, mode: 'XP' }),
    ]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.filter((result) => !result.ok && result.code === 'NOT_ENOUGH')).toHaveLength(1);
    expect((await copies(four.userId, four.templateId))[0]?.quantity).toBe(1);
    const ledger = await withTenant(tenantId, (tx) =>
      tx.xpTransaction.count({ where: { userId: four.userId, source: 'CARD_TRADE' } }),
    );
    expect(ledger).toBe(1);
  });

  it('o nível para em 5 e a troca continua pagando; carta de outra pessoa não é encontrada', async () => {
    const { templateId, userId, userCardId } = await withCopies('Muitas', 19, 'COMMON');
    for (let i = 0; i < 6; i += 1) {
      const result = await tradeDuplicates({ tenantId, userId, userCardId, mode: 'XP' });
      expect(result.ok).toBe(true);
    }
    expect((await copies(userId, templateId))[0]).toMatchObject({ quantity: 1, level: 5 });

    const stranger = await createUser('Outra pessoa');
    const foreign = await tradeDuplicates({ tenantId, userId: stranger, userCardId, mode: 'XP' });
    expect(foreign).toMatchObject({ ok: false, code: 'NOT_FOUND' });
  });
});

// ───────────────────────────────────────────────────────────────────────────────
describe('F180 · missões em sequência (ADR-636)', () => {
  async function mission(slug: string, prerequisiteTaskId: string | null = null, count = 1) {
    const result = await saveMission({
      tenantId,
      actorId,
      slug: `${slug}-${RUN}`,
      name: `Missão ${slug}`,
      kind: 'ONE_OFF',
      trigger: 'CHECKIN',
      target: { count },
      xpReward: 10,
      repeatEveryHours: 0,
      isActive: true,
      isVisible: true,
      displayOrder: 0,
      prerequisiteTaskId,
    });
    expect(result.ok).toBe(true);
    return result.ok ? result.taskDefinitionId : '';
  }

  async function checkin(userId: string, key: string) {
    const result = await awardForEvent({ tenantId, userId, source: 'CHECKIN', idempotencyKey: `f180:${key}:${userId}` });
    expect(result.ok).toBe(true);
  }

  async function status(userId: string, taskDefinitionId: string) {
    const row = await withTenant(tenantId, (tx) =>
      tx.userTaskProgress.findFirst({ where: { userId, taskDefinitionId }, select: { status: true, progress: true } }),
    );
    return row ?? null;
  }

  it('a próxima fica travada, começa do zero no fato SEGUINTE ao que concluiu a anterior', async () => {
    const first = await mission('primeira');
    const second = await mission('segunda', first, 2);
    const userId = await createUser('Em sequência');

    const listed = await listMissions(tenantId, userId);
    const locked = listed.ok ? listed.missions.find((entry) => entry.taskDefinitionId === second) : null;
    expect(locked?.lockedBy).toBe('Missão primeira');

    await checkin(userId, 'um');
    expect((await status(userId, first))?.status).toBe('COMPLETED');
    /** O fato que concluiu a anterior não conta para a próxima. */
    expect(await status(userId, second)).toBeNull();

    const unlocked = await listMissions(tenantId, userId);
    expect(unlocked.ok && unlocked.missions.find((entry) => entry.taskDefinitionId === second)?.lockedBy).toBeNull();

    await checkin(userId, 'dois');
    expect(await status(userId, second)).toMatchObject({ status: 'IN_PROGRESS', progress: 1 });
  });

  it('anterior excluída destrava; ciclo e a missão depois de si mesma são recusados ao salvar', async () => {
    const a = await mission('ciclo-a');
    const b = await mission('ciclo-b', a);

    const cycle = await saveMission({
      tenantId,
      actorId,
      taskDefinitionId: a,
      slug: `ciclo-a-${RUN}`,
      name: 'Missão ciclo-a',
      kind: 'ONE_OFF',
      trigger: 'CHECKIN',
      target: { count: 1 },
      xpReward: 10,
      repeatEveryHours: 0,
      isActive: true,
      isVisible: true,
      displayOrder: 0,
      prerequisiteTaskId: b,
    });
    expect(cycle).toMatchObject({ ok: false, code: 'INVALID_INPUT' });
    expect(cycle.ok ? '' : cycle.message).toContain('para sempre');

    await withTenant(tenantId, (tx) => tx.taskDefinition.update({ where: { id: a }, data: { deletedAt: new Date() } }));
    const userId = await createUser('Depois da exclusão');
    const listed = await listMissions(tenantId, userId);
    expect(listed.ok && listed.missions.find((entry) => entry.taskDefinitionId === b)?.lockedBy).toBeNull();
    await checkin(userId, 'excluida');
    expect((await status(userId, b))?.status).toBe('COMPLETED');
  });
});
