/** FASE 172 — a contagem do evento e o período conferido no banco. */
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { getAdminEvent, listAdminEvents, saveActivity, saveEvent } from '../../src/lib/admin/catalog-service';
import { adminPrisma } from '../../src/lib/db/admin-client';
import { withTenant } from '../../src/lib/db/tenant-client';

const RUN = randomUUID().slice(0, 8);
const DAY = 86_400_000;
const startsAt = new Date(Math.floor((Date.now() + 30 * DAY) / 60_000) * 60_000);
const endsAt = new Date(startsAt.getTime() + 3 * DAY);
const tenantId = randomUUID();
const users: string[] = [];
let eventId: string;
let activityId: string;

const event = (extra: { startsAt?: Date; endsAt?: Date; title?: string } = {}) => ({
  tenantId,
  actorId: users[0]!,
  eventId,
  slug: 'evento-f172',
  title: 'Evento F172',
  status: 'REGISTRATION_OPEN' as const,
  modality: 'IN_PERSON' as const,
  timezone: 'America/Bahia',
  startsAt,
  endsAt,
  ...extra,
});
const activity = (slug: string, start: number, hours = 1) => ({
  tenantId,
  actorId: users[0]!,
  eventId,
  slug,
  title: `Atividade ${slug}`,
  type: 'LECTURE' as const,
  modality: 'IN_PERSON' as const,
  status: 'SCHEDULED' as const,
  workloadMinutes: hours * 60,
  waitlistEnabled: false,
  startsAt: new Date(startsAt.getTime() + start),
  endsAt: new Date(startsAt.getTime() + start + hours * 3_600_000),
});

beforeAll(async () => {
  await adminPrisma.tenant.create({
    data: { id: tenantId, slug: `f172-${RUN}`, name: 'F172', status: 'ACTIVE', plan: 'PROFESSIONAL', timezone: 'America/Bahia' },
  });
  for (let n = 0; n < 5; n += 1) {
    const id = randomUUID();
    await adminPrisma.user.create({ data: { id, email: `f172.${RUN}.${n}@example.test`, name: `Pessoa ${n}` } });
    users.push(id);
  }
  const created = await saveEvent({ ...event(), eventId: undefined });
  if (!created.ok) throw new Error(created.message);
  eventId = created.eventId;

  const saved = await saveActivity(activity('ultima', 2 * DAY));
  if (!saved.ok) throw new Error(saved.message);
  activityId = saved.activityId;
});

afterAll(async () => {
  await adminPrisma.tenant.deleteMany({ where: { id: tenantId } });
  await adminPrisma.user.deleteMany({ where: { id: { in: users } } });
});

describe('contagem de inscrições', () => {
  it('conta quem ocupa lugar no evento: nem cancelada, nem fila, nem a linha da atividade', async () => {
    await withTenant(tenantId, (tx) =>
      tx.registration.createMany({
        data: [
          { userId: users[0]!, status: 'CONFIRMED' as const, activityId: null },
          { userId: users[0]!, status: 'CONFIRMED' as const, activityId },
          { userId: users[1]!, status: 'PENDING' as const, activityId: null },
          { userId: users[2]!, status: 'ATTENDED' as const, activityId: null },
          { userId: users[3]!, status: 'CANCELED' as const, activityId: null },
          { userId: users[4]!, status: 'WAITLISTED' as const, activityId: null, waitlistPosition: 1 },
        ].map((row) => ({ id: randomUUID(), tenantId, eventId, ...row })),
      }),
    );

    expect((await getAdminEvent(tenantId, eventId))?.registrationCount).toBe(3);
    expect((await listAdminEvents(tenantId)).find((row) => row.id === eventId)?.registrationCount).toBe(3);
  });
});

describe('período do evento', () => {
  it('recusa a mudança que deixa atividade de fora, e diz qual', async () => {
    const result = await saveEvent(event({ endsAt: new Date(startsAt.getTime() + DAY) }));
    expect(result).toMatchObject({ ok: false, code: 'INVALID_INPUT' });
    if (!result.ok) expect(result.message).toContain('"Atividade ultima"');

    const row = await getAdminEvent(tenantId, eventId);
    expect(row?.endsAt.getTime()).toBe(endsAt.getTime());
  });

  it('aceita ampliar, editar sem mudar a data e encolher até caber', async () => {
    expect((await saveEvent(event({ title: 'Novo título' }))).ok).toBe(true);
    expect((await saveEvent(event({ endsAt: new Date(startsAt.getTime() + 2 * DAY + 3_600_000) }))).ok).toBe(true);
    expect((await saveEvent(event())).ok).toBe(true);
  });

  it('atividade cancelada ou excluída não segura o período', async () => {
    const short = event({ endsAt: new Date(startsAt.getTime() + DAY) });
    const set = (data: { status?: 'CANCELED' | 'SCHEDULED'; deletedAt?: Date | null }) =>
      withTenant(tenantId, (tx) => tx.activity.update({ where: { id: activityId }, data }));

    await set({ status: 'CANCELED' });
    expect((await saveEvent(short)).ok).toBe(true);
    expect((await saveEvent(event())).ok).toBe(true);
    await set({ status: 'SCHEDULED', deletedAt: new Date() });
    expect((await saveEvent(short)).ok).toBe(true);
    expect((await saveEvent(event())).ok).toBe(true);
    await set({ deletedAt: null });
  });

  it('dado que já estava fora vira pendência e não trava a edição', async () => {
    const move = (offset: number) =>
      withTenant(tenantId, (tx) =>
        tx.activity.update({
          where: { id: activityId },
          data: { startsAt: new Date(startsAt.getTime() + offset), endsAt: new Date(startsAt.getTime() + offset + 3_600_000) },
        }),
      );
    await move(-10 * DAY);
    expect((await getAdminEvent(tenantId, eventId))?.activitiesOutsidePeriod).toBe(1);
    expect((await saveEvent(event({ title: 'Ainda dá para editar' }))).ok).toBe(true);
    await move(2 * DAY);
    expect((await getAdminEvent(tenantId, eventId))?.activitiesOutsidePeriod).toBe(0);
  });

  it('encolher o evento e criar atividade no fim, ao mesmo tempo, nunca deixa uma fora', async () => {
    await withTenant(tenantId, (tx) => tx.activity.update({ where: { id: activityId }, data: { deletedAt: new Date() } }));

    for (let round = 0; round < 8; round += 1) {
      await saveEvent(event());
      const [shrink, create] = await Promise.all([
        saveEvent(event({ endsAt: new Date(startsAt.getTime() + DAY) })),
        saveActivity(activity(`corrida-${round}`, 2 * DAY)),
      ]);
      expect(shrink.ok && create.ok, `rodada ${round}`).toBe(false);
      expect(shrink.ok || create.ok, `rodada ${round}`).toBe(true);
      expect((await getAdminEvent(tenantId, eventId))?.activitiesOutsidePeriod).toBe(0);
      await withTenant(tenantId, (tx) =>
        tx.activity.updateMany({ where: { eventId, deletedAt: null }, data: { deletedAt: new Date() } }),
      );
    }
  });
});
