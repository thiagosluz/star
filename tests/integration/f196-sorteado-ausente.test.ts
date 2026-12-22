/**
 * FASE 196 — o sorteado não está presente, contra o banco real.
 *
 * Prova o que a regra pura não alcança: a trava entre balcões, o hash que não muda, a
 * rodada de reposição e a recompensa que acompanha o prêmio.
 */
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { adminPrisma } from '../../src/lib/db/admin-client';
import { withTenant } from '../../src/lib/db/tenant-client';
import { syncRaffleRewards } from '../../src/lib/gamification/raffle-reward-sync';
import { drawReplacement, markWinnerAbsent, undoWinnerAbsence } from '../../src/lib/raffles/raffle-absence-service';
import { createRaffle, drawRound, markPrizeDelivered } from '../../src/lib/raffles/raffle-service';
import { listRaffles, loadPriorWinnerIds } from '../../src/lib/raffles/raffle-read-service';
import {
  getPublicRaffleResult,
  getRaffleAudit,
  getRaffleLiveState,
} from '../../src/lib/raffles/raffle-public-view-service';
import { lerTelaoLigado } from './telao';

const RUN = randomUUID().slice(0, 8);
const PRESENTES = 5;

let tenantId: string;
let actorId: string;
let templateId: string;

async function createUser(name: string): Promise<string> {
  const id = randomUUID();
  await adminPrisma.user.create({ data: { id, name, email: `f196.${RUN}.${id.slice(0, 8)}@exemplo.test` } });
  await adminPrisma.userTenantProfile.create({
    data: { id: randomUUID(), tenantId, userId: id, status: 'ACTIVE', joinedAt: new Date() },
  });
  return id;
}

/** Um evento próprio por cenário: os ganhadores de um não interferem no outro. */
async function createEvent(present: number): Promise<string> {
  const eventId = randomUUID();
  await adminPrisma.event.create({
    data: {
      id: eventId,
      tenantId,
      slug: `f196-${eventId.slice(0, 8)}`,
      title: 'Congresso F196',
      status: 'IN_PROGRESS',
      modality: 'IN_PERSON',
      startsAt: new Date('2026-09-21T12:00:00.000Z'),
      endsAt: new Date('2026-09-22T23:00:00.000Z'),
      timezone: 'America/Bahia',
      confirmedCount: 0,
    },
  });

  for (let index = 0; index < present; index += 1) {
    const userId = await createUser(`Presente ${index}`);
    await adminPrisma.attendance.create({
      data: {
        id: randomUUID(),
        tenantId,
        eventId,
        userId,
        status: 'PRESENT',
        source: 'MANUAL_STAFF',
        checkedInAt: new Date('2026-09-21T13:00:00.000Z'),
        checkedOutAt: new Date('2026-09-21T14:00:00.000Z'),
        minutesAttended: 60,
      },
    });
  }

  return eventId;
}

async function drawn(input: { eventId: string; winners?: number; alternates: number; title?: string }) {
  const created = await createRaffle({
    tenantId,
    eventId: input.eventId,
    actorId,
    title: input.title ?? 'Brinde F196',
    scope: 'EVENT',
    minAttendanceMinutes: 0,
    winnersCount: input.winners ?? 1,
    alternatesCount: input.alternates,
    weightByMinutes: false,
    isPublic: true,
    allowPriorEventWinners: false,
    prizeTitle: 'Fone bluetooth',
    prizeDescription: 'Preto, com estojo',
  });
  if (!created.ok) throw new Error(created.message);

  const result = await drawRound({ tenantId, raffleId: created.raffleId, actorId });
  if (!result.ok) throw new Error(result.message);

  return { raffleId: created.raffleId, roundId: result.roundId, resultHash: result.resultHash };
}

async function summary(eventId: string, raffleId: string) {
  const list = await listRaffles(tenantId, eventId, { pageSize: 50 });
  if (!list.ok) throw new Error(list.message);
  const found = list.raffles.find((item) => item.id === raffleId);
  if (!found) throw new Error('sorteio não listado');
  return found;
}

const cardsOf = (userId: string) =>
  adminPrisma.userCard.aggregate({
    where: { tenantId, userId, cardTemplateId: templateId },
    _sum: { quantity: true },
  }).then((row) => row._sum.quantity ?? 0);

beforeAll(async () => {
  tenantId = randomUUID();
  await adminPrisma.tenant.create({
    data: {
      id: tenantId,
      slug: `f196-${RUN}`,
      name: `Instituição Ausência ${RUN}`,
      status: 'ACTIVE',
      plan: 'PROFESSIONAL',
      timezone: 'America/Bahia',
    },
  });
  actorId = await createUser('Organizadora F196');

  const template = await adminPrisma.cardTemplate.create({
    data: { tenantId, slug: `sorteado-${RUN}`, name: 'Sorteado', rarity: 'RARE', trigger: 'RAFFLE_WON' },
    select: { id: true },
  });
  templateId = template.id;
});

afterAll(async () => {
  await adminPrisma.tenant.deleteMany({ where: { id: tenantId } });
  await adminPrisma.user.deleteMany({ where: { email: { contains: `f196.${RUN}` } } });
  await adminPrisma.$disconnect();
});

describe('com suplente', () => {
  it('o suplente assume, a carta acompanha e o resultado assinado não muda', async () => {
    const eventId = await createEvent(PRESENTES);
    const { raffleId, resultHash } = await drawn({ eventId, alternates: 2 });
    const [titular, suplente, reserva] = (await summary(eventId, raffleId)).winners;

    expect(await cardsOf(titular!.userId)).toBe(1);
    expect(await cardsOf(suplente!.userId)).toBe(0);

    const cedo = await markWinnerAbsent({ tenantId, raffleId, positionId: suplente!.id, actorId });
    expect(cedo.ok ? 'ok' : cedo.code).toBe('NOT_CALLED');

    const marked = await markWinnerAbsent({ tenantId, raffleId, positionId: titular!.id, actorId });
    expect(marked).toMatchObject({ ok: true, promotedName: suplente!.userName, openPrizes: 0 });

    const depois = await summary(eventId, raffleId);
    expect(depois.winners.map((winner) => winner.situation)).toEqual(['ABSENT', 'CALLED', 'RESERVE']);
    expect(depois.winners[0]!.absentByName).toBe('Organizadora F196');
    expect(depois.rounds[0]!.openPrizes).toBe(0);
    expect(await cardsOf(titular!.userId)).toBe(0);
    expect(await cardsOf(suplente!.userId)).toBe(1);

    const minted = await adminPrisma.cardTemplate.findUniqueOrThrow({ where: { id: templateId } });
    const emMaos = await adminPrisma.userCard.aggregate({ where: { cardTemplateId: templateId }, _sum: { quantity: true } });
    expect(minted.mintedCount).toBe(emMaos._sum.quantity);

    const recusada = await markPrizeDelivered({ tenantId, raffleId, positionId: titular!.id, actorId });
    expect(recusada.ok ? 'ok' : recusada.code).toBe('ALREADY_ABSENT');

    // A prova pública continua a mesma, e a reprodução ainda bate.
    const audit = await getRaffleAudit({ tenantId, eventId, raffleId });
    expect(audit!.rounds[0]!.resultHash).toBe(resultHash);
    expect(audit!.rounds[0]!.winners.map((winner) => winner.situation)).toEqual(['ABSENT', 'CALLED', 'RESERVE']);

    const live = await getRaffleLiveState({ tenantId, eventId, raffleId });
    const stage = await lerTelaoLigado({ tenantId, eventId, raffleId });
    expect(live!.absenceKey).toBe('1');
    expect(stage!.absenceKey).toBe('1');
    expect(stage!.currentRound!.alternates[0]!.situation).toBe('CALLED');

    const publico = await getPublicRaffleResult(tenantId, eventId, raffleId);
    expect(JSON.stringify(publico)).toContain('"situation":"CALLED"');

    // Ausente volta a concorrer nos outros sorteios; quem assumiu, não.
    const fora = await withTenant(tenantId, (tx) => loadPriorWinnerIds(tx, { tenantId, eventId }));
    expect(fora).toEqual([suplente!.userId]);
    expect(fora).not.toContain(reserva!.userId);

    const trilha = await adminPrisma.auditLog.count({
      where: { tenantId, entityType: 'rafflePrize', entityId: titular!.id, userId: actorId },
    });
    expect(trilha).toBe(1);
  });

  it('a pessoa apareceu: prêmio e carta voltam, e repetir a conferência não duplica', async () => {
    const eventId = await createEvent(PRESENTES);
    const { raffleId, roundId } = await drawn({ eventId, alternates: 1 });
    const [titular, suplente] = (await summary(eventId, raffleId)).winners;
    const alvo = { tenantId, raffleId, positionId: titular!.id, actorId };

    for (let volta = 0; volta < 2; volta += 1) {
      expect((await markWinnerAbsent(alvo)).ok).toBe(true);
      expect([await cardsOf(titular!.userId), await cardsOf(suplente!.userId)]).toEqual([0, 1]);
      expect((await undoWinnerAbsence(alvo)).ok).toBe(true);
      expect([await cardsOf(titular!.userId), await cardsOf(suplente!.userId)]).toEqual([1, 0]);
    }

    await syncRaffleRewards({ tenantId, roundId });
    expect([await cardsOf(titular!.userId), await cardsOf(suplente!.userId)]).toEqual([1, 0]);
  });

  it('prêmio já entregue a quem assumiu impede desfazer', async () => {
    const eventId = await createEvent(PRESENTES);
    const { raffleId } = await drawn({ eventId, alternates: 1 });
    const [titular, suplente] = (await summary(eventId, raffleId)).winners;

    await markWinnerAbsent({ tenantId, raffleId, positionId: titular!.id, actorId });
    expect((await markPrizeDelivered({ tenantId, raffleId, positionId: suplente!.id, actorId })).ok).toBe(true);

    const desfeita = await undoWinnerAbsence({ tenantId, raffleId, positionId: titular!.id, actorId });
    expect(desfeita.ok ? 'ok' : desfeita.code).toBe('ALREADY_DELIVERED');
  });

  it('"entregue" e "ausente" no mesmo instante: um vale, e o outro ouve o porquê', async () => {
    const eventId = await createEvent(PRESENTES);

    for (let vez = 0; vez < 4; vez += 1) {
      const { raffleId } = await drawn({ eventId, alternates: 0 });
      const [titular] = (await summary(eventId, raffleId)).winners;
      const alvo = { tenantId, raffleId, positionId: titular!.id, actorId };

      const resultados = await Promise.all([markPrizeDelivered(alvo), markWinnerAbsent(alvo)]);
      const recusas = resultados.flatMap((resultado) => (resultado.ok ? [] : [resultado.code]));

      // Sem a trava, quem perde esbarra no CHECK e ouve só "não foi possível" (INTERNAL).
      expect(recusas).toHaveLength(1);
      expect(['ALREADY_ABSENT', 'ALREADY_DELIVERED']).toContain(recusas[0]);
    }
  });
});

describe('sem suplente', () => {
  it('sortear outra pessoa repete o prêmio, não repete ninguém e só acontece uma vez', async () => {
    const eventId = await createEvent(PRESENTES);
    const { raffleId, roundId } = await drawn({ eventId, alternates: 0 });
    const [titular] = (await summary(eventId, raffleId)).winners;
    const pedido = { tenantId, raffleId, roundId, actorId };

    const cedo = await drawReplacement(pedido);
    expect(cedo.ok ? 'ok' : cedo.code).toBe('NO_OPEN_PRIZE');

    const marked = await markWinnerAbsent({ tenantId, raffleId, positionId: titular!.id, actorId });
    expect(marked).toMatchObject({ ok: true, promotedName: null, openPrizes: 1 });

    // Dois cliques: uma rodada só.
    const cliques = await Promise.all([drawReplacement(pedido), drawReplacement(pedido)]);
    expect(cliques.filter((clique) => clique.ok)).toHaveLength(1);

    const depois = await summary(eventId, raffleId);
    expect(depois.rounds).toHaveLength(2);
    expect(depois.rounds[0]!.openPrizes).toBe(0);
    expect(depois.rounds[1]).toMatchObject({
      prizeTitle: 'Fone bluetooth',
      prizeDescription: 'Preto, com estojo',
      winnersCount: 1,
      alternatesCount: 0,
      replacesRoundNumber: 1,
    });

    const novo = depois.winners.find((winner) => winner.roundNumber === 2)!;
    expect(novo.userId).not.toBe(titular!.userId);
    expect([await cardsOf(titular!.userId), await cardsOf(novo.userId)]).toEqual([0, 1]);

    const desfeita = await undoWinnerAbsence({ tenantId, raffleId, positionId: titular!.id, actorId });
    expect(desfeita.ok ? 'ok' : desfeita.code).toBe('ALREADY_REPLACED');

    // A nova pessoa também não está: o caminho se repete.
    await markWinnerAbsent({ tenantId, raffleId, positionId: novo.id, actorId });
    const terceira = await drawReplacement({ ...pedido, roundId: depois.rounds[1]!.id });
    expect(terceira).toMatchObject({ ok: true, roundNumber: 3 });
  });

  it('sem ninguém para sortear, recusa sem deixar rodada presa', async () => {
    const eventId = await createEvent(1);
    const { raffleId, roundId } = await drawn({ eventId, alternates: 0 });
    const [titular] = (await summary(eventId, raffleId)).winners;

    await markWinnerAbsent({ tenantId, raffleId, positionId: titular!.id, actorId });
    const outra = await drawReplacement({ tenantId, raffleId, roundId, actorId });

    expect(outra.ok ? 'ok' : outra.code).toBe('NO_ELIGIBLE');
    expect((await summary(eventId, raffleId)).rounds).toHaveLength(1);
  });
});

describe('o banco garante', () => {
  it('ausente com prêmio entregue é recusado mesmo por fora da aplicação', async () => {
    const eventId = await createEvent(PRESENTES);
    const { raffleId } = await drawn({ eventId, alternates: 0 });

    await expect(
      adminPrisma.raffleWinner.updateMany({
        where: { raffleId },
        data: { absentAt: new Date(), deliveredAt: new Date() },
      }),
    ).rejects.toThrow(/raffle_winners_absent_not_delivered/);
  });
});
