/**
 * FASE 195 — o telão mora no cartão do sorteio, e o endereço projetado nunca some.
 *
 * A garantia é da FASE 29: filtrar ou paginar o histórico não pode esconder o link que vai
 * ser projetado. Com o telão dentro do cartão, quem a cumpre é a lista à parte
 * (`stageLinksOutsideHistory`) — provada aqui contra o banco, com a paginação de verdade.
 */
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { adminPrisma } from '../../src/lib/db/admin-client';
import { withTenant } from '../../src/lib/db/tenant-client';
import { cancelRaffle, createRaffle } from '../../src/lib/raffles/raffle-service';
import { listRaffles, listStageRaffles } from '../../src/lib/raffles/raffle-read-service';
import { stageLinksOutsideHistory } from '../../src/domain/raffles/raffle-screen-rules';

const RUN = randomUUID().slice(0, 8);
const TIME_ZONE = 'America/Bahia';

let tenantId: string;
let eventId: string;
let actorId: string;
const ids: string[] = [];

async function criar(title: string): Promise<string> {
  const created = await createRaffle({
    tenantId,
    eventId,
    actorId,
    title,
    scope: 'EVENT',
    minAttendanceMinutes: 0,
    winnersCount: 1,
    alternatesCount: 0,
    weightByMinutes: false,
    isPublic: false,
    allowPriorEventWinners: true,
    prizeTitle: null,
    sponsorId: null,
  });
  if (!created.ok) throw new Error(`criação falhou: ${created.message}`);
  return created.raffleId;
}

beforeAll(async () => {
  tenantId = randomUUID();
  eventId = randomUUID();
  actorId = randomUUID();

  await adminPrisma.tenant.create({
    data: { id: tenantId, slug: `f195-${RUN}`, name: `Instituição F195 ${RUN}`, status: 'ACTIVE', plan: 'PROFESSIONAL', timezone: TIME_ZONE },
  });
  await adminPrisma.user.create({ data: { id: actorId, name: 'Organizadora F195', email: `f195.${RUN}@exemplo.test` } });
  await adminPrisma.userTenantProfile.create({
    data: { id: randomUUID(), tenantId, userId: actorId, status: 'ACTIVE', joinedAt: new Date() },
  });

  await withTenant(tenantId, (tx) =>
    tx.event.create({
      data: {
        id: eventId,
        tenantId,
        slug: 'evento-f195',
        title: 'Congresso F195',
        status: 'IN_PROGRESS',
        modality: 'IN_PERSON',
        startsAt: new Date('2026-09-21T12:00:00.000Z'),
        endsAt: new Date('2026-09-22T23:00:00.000Z'),
        timezone: TIME_ZONE,
        capacity: null,
        confirmedCount: 0,
      },
    }),
  );

  // Três sorteios, criados em ordem: o histórico mostra os mais novos primeiro.
  for (const title of ['Primeiro', 'Segundo', 'Terceiro']) ids.push(await criar(`${title} ${RUN}`));
});

afterAll(async () => {
  await adminPrisma.tenant.deleteMany({ where: { id: tenantId } });
  await adminPrisma.user.deleteMany({ where: { email: { contains: RUN } } });
  await adminPrisma.$disconnect();
});

describe('F195 · o telão que o histórico esconde continua à vista', () => {
  it('a página 1 do histórico esconde o mais antigo, e ele aparece à parte — uma vez só', async () => {
    const pagina = await listRaffles(tenantId, eventId, { page: 1, pageSize: 2 });
    if (!pagina.ok) throw new Error(pagina.message);

    const telas = await listStageRaffles(tenantId, eventId);
    const fora = stageLinksOutsideHistory(
      telas.map((row) => ({ raffleId: row.id, title: row.title })),
      pagina.raffles.map((raffle) => raffle.id),
    );

    expect(pagina.raffles.map((raffle) => raffle.id)).not.toContain(ids[0]);
    expect(telas.map((row) => row.id)).toEqual([...ids].reverse());
    expect(fora.map((link) => link.raffleId)).toEqual([ids[0]]);
  });

  it('com tudo na mesma página, nada se repete fora do histórico', async () => {
    const pagina = await listRaffles(tenantId, eventId, { page: 1, pageSize: 20 });
    if (!pagina.ok) throw new Error(pagina.message);

    const telas = await listStageRaffles(tenantId, eventId);
    const fora = stageLinksOutsideHistory(
      telas.map((row) => ({ raffleId: row.id })),
      pagina.raffles.map((raffle) => raffle.id),
    );

    expect(fora).toEqual([]);
  });

  it('cancelado não tem telão: sai da lista de telões, mas continua no histórico', async () => {
    const cancelado = await cancelRaffle({
      tenantId,
      actorId,
      raffleId: ids[1]!,
      reason: 'Prêmio não chegou a tempo',
    });
    expect(cancelado.ok).toBe(true);

    const telas = await listStageRaffles(tenantId, eventId);
    const pagina = await listRaffles(tenantId, eventId, { page: 1, pageSize: 20 });
    if (!pagina.ok) throw new Error(pagina.message);

    expect(telas.map((row) => row.id)).not.toContain(ids[1]);
    expect(pagina.raffles.map((raffle) => raffle.id)).toContain(ids[1]);
  });
});
