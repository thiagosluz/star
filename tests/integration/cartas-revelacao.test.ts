/**
 * Cartas · Fase 3 — contra o banco de verdade, sob RLS:
 *  • cada concessão (nova ou repetida) entra na fila de revelação;
 *  • o álbum diz quantas cópias faltam ver e se a carta é nova;
 *  • revelar zera só as cartas pedidas, só da própria pessoa, e é idempotente.
 */
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { adminPrisma } from '../../src/lib/db/admin-client';
import { withTenant } from '../../src/lib/db/tenant-client';
import { grantCardForTrigger } from '../../src/lib/gamification/reward-engine';
import { getAlbum, markCardsRevealed } from '../../src/lib/gamification/card-service';
import { readNotificationFeed } from '../../src/lib/communication/notification-feed-service';

const RUN = randomUUID().slice(0, 8);
const NO_FOIL = () => 0.999;
let tenantId: string;

async function createUser(name: string): Promise<string> {
  const id = randomUUID();
  await adminPrisma.user.create({
    data: { id, name, email: `revela.${RUN}.${id.slice(0, 8)}@exemplo.test`, emailVerified: true },
  });
  await adminPrisma.userTenantProfile.create({
    data: { id: randomUUID(), tenantId, userId: id, status: 'ACTIVE', joinedAt: new Date() },
  });
  return id;
}

async function createCard(name: string, rarity: 'COMMON' | 'EPIC' = 'COMMON'): Promise<string> {
  const id = randomUUID();
  await withTenant(tenantId, (tx) =>
    tx.cardTemplate.create({
      data: { id, tenantId, slug: `r-${RUN}-${id.slice(0, 8)}`, name, rarity, trigger: 'MANUAL_GRANT', triggerCondition: {} },
    }),
  );
  return id;
}

async function give(userId: string, templateId: string) {
  const result = await grantCardForTrigger({ tenantId, userId, trigger: 'MANUAL_GRANT', templateId, random: NO_FOIL });
  expect(result.ok).toBe(true);
}

async function revealOf(userId: string, templateId: string) {
  const album = await getAlbum(tenantId, userId);
  if (!album.ok) throw new Error(album.message);
  return album.cards.find((card) => card.templateId === templateId)?.reveal ?? null;
}

beforeAll(async () => {
  tenantId = randomUUID();
  await adminPrisma.tenant.create({
    data: { id: tenantId, slug: `revela-${RUN}`, name: `Revelação ${RUN}`, status: 'ACTIVE', plan: 'FREE', timezone: 'UTC' },
  });
});

afterAll(async () => {
  await adminPrisma.tenant.deleteMany({ where: { id: tenantId } });
  await adminPrisma.user.deleteMany({ where: { email: { contains: RUN } } });
  await adminPrisma.$disconnect();
});

describe('Cartas · Fase 3 — fila de revelação', () => {
  it('nova e repetida entram na fila; revelar zera só o pedido, só o da pessoa', async () => {
    const plain = await createCard('Credenciada');
    const epic = await createCard('Palestrante', 'EPIC');
    const ana = await createUser('Ana');
    const bia = await createUser('Bia');

    await give(ana, plain);
    expect(await revealOf(ana, plain)).toEqual({ copies: 1, foil: false, isNew: true });

    await give(ana, plain);
    expect(await revealOf(ana, plain)).toEqual({ copies: 2, foil: false, isNew: true });

    await give(ana, epic);
    await give(bia, plain);

    // Revelar só a comum: a épica continua na fila.
    const first = await markCardsRevealed({ tenantId, userId: ana, templateIds: [plain] });
    expect(first).toEqual({ ok: true, revealed: 1 });
    expect(await revealOf(ana, plain)).toBeNull();
    expect(await revealOf(ana, epic)).toEqual({ copies: 1, foil: false, isNew: true });

    // A repetida depois de vista: uma cópia a ver, e não é mais nova.
    await give(ana, plain);
    expect(await revealOf(ana, plain)).toEqual({ copies: 1, foil: false, isNew: false });

    // Sem lista, revela tudo dela; de novo, nada a fazer.
    expect(await markCardsRevealed({ tenantId, userId: ana })).toEqual({ ok: true, revealed: 2 });
    expect(await markCardsRevealed({ tenantId, userId: ana })).toEqual({ ok: true, revealed: 0 });

    // A carta da Bia não foi tocada pela Ana.
    expect(await revealOf(bia, plain)).toEqual({ copies: 1, foil: false, isNew: true });
  });

  it('lista vazia ou só com lixo não revela nada', async () => {
    const card = await createCard('Visitante');
    const caio = await createUser('Caio');
    await give(caio, card);
    expect(await markCardsRevealed({ tenantId, userId: caio, templateIds: [] })).toEqual({ ok: true, revealed: 0 });
    expect(await markCardsRevealed({ tenantId, userId: caio, templateIds: ['nao-e-uuid'] })).toEqual({
      ok: true,
      revealed: 0,
    });
    expect(await revealOf(caio, card)).not.toBeNull();
  });

  it('o aviso da carta ainda não vista leva ao álbum, que revela; depois, à página da carta', async () => {
    const card = await createCard('Anunciada');
    const duda = await createUser('Duda');
    await give(duda, card);

    const before = await readNotificationFeed({ tenantId, userId: duda });
    if (!before.ok) throw new Error('feed');
    expect(before.items.find((item) => item.kind === 'CARD')).toMatchObject({
      path: '/cartas',
      detail: 'Abra o álbum para revelar',
    });

    await markCardsRevealed({ tenantId, userId: duda });
    const after = await readNotificationFeed({ tenantId, userId: duda });
    if (!after.ok) throw new Error('feed');
    expect(after.items.find((item) => item.kind === 'CARD')).toMatchObject({
      path: `/cartas/r-${RUN}-${card.slice(0, 8)}`,
      detail: null,
    });
  });
});
