/**
 * FASE 199 · ADR-714/715 — o papel em UM evento abre aquele evento, e só ele.
 *
 * Dois eventos vivos, com os mesmos tipos de item em cada um. As ações são chamadas de
 * verdade, com banco de verdade; só a sessão é dublada, e o papel muda por caso. O caso
 * que importa é o CRUZADO: o evento da pessoa no formulário e o item do outro evento.
 */
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const RUN = randomUUID().slice(0, 8);
const SLUG = `f199-${RUN}`;
const sessao = vi.hoisted(() => ({
  userId: '',
  assignments: [] as { role: string; scope: string; eventId?: string }[],
}));

vi.mock('../../src/lib/auth/session', () => ({
  getAuthenticatedUser: async () => ({
    id: sessao.userId,
    name: 'Pessoa da F199',
    email: 'pessoa.f199@example.test',
    image: null,
    publicHandle: null,
    emailVerified: true,
  }),
  loadPrincipal: async (userId: string, tenantId: string) => ({
    userId,
    tenantId,
    membershipStatus: 'ACTIVE' as const,
    assignments: sessao.assignments,
  }),
}));
vi.mock('next/cache', async (original) => ({
  ...(await original<object>()),
  revalidatePath: () => undefined,
  revalidateTag: () => undefined,
  updateTag: () => undefined,
}));
vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => undefined }),
}));

import { deleteRoomAction, saveRoomAction } from '../../src/app/actions/admin-actions';
import { confirmEventRegistrationsBulkAction } from '../../src/app/actions/event-participants-actions';
import { setRaffleVisibilityAction } from '../../src/app/actions/raffle-actions';
import { copySponsorAction, deleteTierAction, saveTierAction } from '../../src/app/actions/sponsor-actions';
import type { Principal } from '../../src/domain/rbac/authorization';
import { accessibleEvents, eventIdFilter } from '../../src/domain/rbac/event-access';
import { PERMISSIONS } from '../../src/domain/rbac/permissions';
import { listAdminEvents } from '../../src/lib/admin/catalog-service';
import { listSponsorCandidates } from '../../src/lib/admin/sponsor-service';
import { canOnEventItem, resolveEventTarget } from '../../src/lib/auth/event-target';
import { guardEventAction } from '../../src/lib/auth/guard-action';
import { adminPrisma } from '../../src/lib/db/admin-client';
import { authorizeDataExport } from '../../src/lib/exports/export-access';

let tenantId = '';
let meu: Fixture;
let alheio: Fixture;

interface Fixture {
  eventId: string;
  roomId: string;
  raffleId: string;
  tierId: string;
  sponsorId: string;
  registrationId: string;
}

async function criarEvento(nome: string): Promise<Fixture> {
  const event = await adminPrisma.event.create({
    data: {
      tenantId,
      slug: `${nome}-${RUN}`,
      title: `Evento ${nome}`,
      status: 'PUBLISHED',
      startsAt: new Date(Date.now() + 86_400_000),
      endsAt: new Date(Date.now() + 172_800_000),
      timezone: 'America/Bahia',
    },
  });
  const base = { tenantId, eventId: event.id };
  const room = await adminPrisma.room.create({ data: { ...base, name: `Sala ${nome}` } });
  const raffle = await adminPrisma.raffle.create({
    data: { ...base, title: `Sorteio ${nome}`, scope: 'EVENT', winnersCount: 1, createdById: sessao.userId },
  });
  const tier = await adminPrisma.sponsorTier.create({ data: { ...base, name: `Cota ${nome}` } });
  const sponsor = await adminPrisma.sponsor.create({
    data: { ...base, tierId: tier.id, name: `Patrocinador ${nome}`, slug: `patro-${nome}-${RUN}` },
  });
  /** Uma vaga retida de verdade: atividade que exige confirmação, com prazo aberto. */
  const activity = await adminPrisma.activity.create({
    data: {
      ...base,
      slug: `oficina-${nome}`,
      title: `Oficina ${nome}`,
      type: 'WORKSHOP',
      status: 'SCHEDULED',
      startsAt: new Date(Date.now() + 90_000_000),
      endsAt: new Date(Date.now() + 93_600_000),
      confirmationPolicy: 'REQUIRED',
      confirmationInstructions: 'Levar 1 kg de alimento',
      confirmationPlace: 'Secretaria',
      confirmationWindowDays: 3,
    },
  });
  const registration = await adminPrisma.registration.create({
    data: {
      ...base,
      activityId: activity.id,
      userId: sessao.userId,
      status: 'PENDING',
      confirmationDueAt: new Date(Date.now() + 80_000_000),
    },
  });
  return {
    eventId: event.id,
    roomId: room.id,
    raffleId: raffle.id,
    tierId: tier.id,
    sponsorId: sponsor.id,
    registrationId: registration.id,
  };
}

const papel = (role: string, eventId?: string) => {
  sessao.assignments = [eventId ? { role, scope: 'EVENT', eventId } : { role, scope: 'TENANT' }];
};
const principal = () =>
  ({ userId: sessao.userId, tenantId, membershipStatus: 'ACTIVE', assignments: sessao.assignments }) as Principal;

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries({ tenantSlug: SLUG, ...fields })) data.set(key, value);
  return data;
};
const codigo = (state: unknown) => {
  const s = state as { ok: boolean; code?: string };
  return s.ok ? 'OK' : s.code;
};

beforeAll(async () => {
  const tenant = await adminPrisma.tenant.create({
    data: { slug: SLUG, name: 'Instituição F199', status: 'ACTIVE' },
  });
  tenantId = tenant.id;
  const user = await adminPrisma.user.create({
    data: { email: `pessoa.f199-${RUN}@example.test`, name: 'Pessoa da F199', emailVerified: true },
  });
  sessao.userId = user.id;
  await adminPrisma.userTenantProfile.create({ data: { tenantId, userId: user.id, status: 'ACTIVE' } });
  meu = await criarEvento('meu');
  alheio = await criarEvento('alheio');
});

beforeEach(() => papel('ORGANIZER', meu.eventId));

afterAll(async () => {
  await adminPrisma.tenant.delete({ where: { id: tenantId } });
  await adminPrisma.user.delete({ where: { id: sessao.userId } });
});

describe('a lista', () => {
  it('mostra só o evento da pessoa; quem é da instituição vê os dois', async () => {
    const listar = async () =>
      (
        await listAdminEvents(
          tenantId,
          undefined,
          eventIdFilter(accessibleEvents(principal(), PERMISSIONS.EVENT_UPDATE)),
        )
      ).map((event) => event.id);

    expect(await listar()).toEqual([meu.eventId]);
    papel('ORGANIZER');
    expect((await listar()).sort()).toEqual([meu.eventId, alheio.eventId].sort());
    papel('PARTICIPANT');
    expect(await listar()).toEqual([]);
  });
});

describe('organizador de um evento', () => {
  it('opera o próprio evento', async () => {
    const criada = await saveRoomAction(null, form({ eventId: meu.eventId, name: `Nova ${RUN}` }));
    expect(codigo(criada)).toBe('OK');
    expect(
      codigo(
        await setRaffleVisibilityAction(
          null,
          form({ eventId: meu.eventId, raffleId: meu.raffleId, isPublic: 'true' }),
        ),
      ),
    ).not.toBe('FORBIDDEN');
  });

  it('não opera o outro evento, nem dizendo o id dele', async () => {
    expect(codigo(await saveRoomAction(null, form({ eventId: alheio.eventId, name: 'Invasora' })))).toBe('FORBIDDEN');
    expect(await adminPrisma.room.count({ where: { eventId: alheio.eventId } })).toBe(1);
  });

  /** O próprio evento no formulário e o item alheio: era o que passava. */
  it.each([
    ['sala (editar)', () => saveRoomAction(null, form({ eventId: meu.eventId, roomId: alheio.roomId, name: 'X' }))],
    ['sala (excluir)', () => deleteRoomAction(null, form({ eventId: meu.eventId, roomId: alheio.roomId }))],
    [
      'sorteio',
      () =>
        setRaffleVisibilityAction(
          null,
          form({ eventId: meu.eventId, raffleId: alheio.raffleId, isPublic: 'true' }),
        ),
    ],
    ['cota', () => deleteTierAction(null, form({ eventId: meu.eventId, tierId: alheio.tierId }))],
    [
      'vagas em massa',
      () =>
        confirmEventRegistrationsBulkAction({
          tenantSlug: SLUG,
          eventId: meu.eventId,
          registrationIds: [meu.registrationId, alheio.registrationId],
        }),
    ],
  ])('id cruzado é recusado: %s', async (_nome, acao) => {
    expect(codigo(await acao())).toBe('FORBIDDEN');
  });

  it('nada do outro evento mudou depois das tentativas', async () => {
    expect(await adminPrisma.room.findUnique({ where: { id: alheio.roomId } })).toMatchObject({ name: 'Sala alheio' });
    expect(await adminPrisma.raffle.findUnique({ where: { id: alheio.raffleId } })).toMatchObject({ isPublic: false });
    expect(await adminPrisma.sponsorTier.count({ where: { id: alheio.tierId } })).toBe(1);
    const vagas = await adminPrisma.registration.findMany({
      where: { id: { in: [meu.registrationId, alheio.registrationId] } },
      select: { status: true },
    });
    /** O lote é recusado INTEIRO: nem a vaga do próprio evento é confirmada pela metade. */
    expect(vagas.map((vaga) => vaga.status)).toEqual(['PENDING', 'PENDING']);
  });

  it('confirma em massa as vagas do próprio evento', async () => {
    const r = await confirmEventRegistrationsBulkAction({
      tenantSlug: SLUG,
      eventId: meu.eventId,
      registrationIds: [meu.registrationId],
    });
    expect(codigo(r)).toBe('OK');
  });

  it('não copia patrocinador de evento que não gerencia, e nem o vê na lista', async () => {
    expect(
      codigo(
        await copySponsorAction(null, form({ eventId: meu.eventId, sourceSponsorId: alheio.sponsorId })),
      ),
    ).toBe('NOT_FOUND');

    const recorte = eventIdFilter(accessibleEvents(principal(), PERMISSIONS.SPONSOR_MANAGE));
    const nomes = async (filtro?: { in: string[] }) =>
      (await listSponsorCandidates(tenantId, meu.eventId, filtro)).map((s) => s.name).sort();
    expect(await nomes(recorte)).toEqual(['Patrocinador meu']);
    expect(await nomes()).toEqual(['Patrocinador alheio', 'Patrocinador meu']);
  });

  it('exporta os inscritos do próprio evento, e não os da instituição nem os do outro', async () => {
    const pedir = (eventId?: string) =>
      authorizeDataExport({ tenantSlug: SLUG, kind: 'PARTICIPANTS_CSV', eventId }).then((r) => r.ok);

    expect(await pedir(meu.eventId)).toBe(true);
    expect(await pedir(alheio.eventId)).toBe(false);
    expect(await pedir()).toBe(false);
  });
});

describe('cada papel só com o que é dele', () => {
  it('financeiro mexe em cota e não em sala', async () => {
    papel('FINANCE', meu.eventId);
    expect(
      codigo(await saveTierAction(null, form({ eventId: meu.eventId, name: `Ouro ${RUN}`, displayOrder: '1' }))),
    ).not.toBe('FORBIDDEN');
    expect(codigo(await saveRoomAction(null, form({ eventId: meu.eventId, name: 'Não' })))).toBe('FORBIDDEN');
  });

  it.each(['REVIEWER', 'SPEAKER', 'PARTICIPANT', 'STAFF'])('%s do evento não cria sala', async (role) => {
    papel(role, meu.eventId);
    expect(codigo(await saveRoomAction(null, form({ eventId: meu.eventId, name: 'Não' })))).toBe('FORBIDDEN');
  });

  it('o papel da instituição continua valendo em todos', async () => {
    papel('ORGANIZER');
    expect(
      codigo(await saveRoomAction(null, form({ eventId: alheio.eventId, name: `Da casa ${RUN}` }))),
    ).toBe('OK');
  });
});

describe('de qual evento é o item', () => {
  it('id inexistente, malformado ou de dois eventos não resolve', async () => {
    const alvo = (refs: object, eventId?: string) => resolveEventTarget({ tenantId, eventId, refs });

    expect(await alvo({ room: meu.roomId })).toBe(meu.eventId);
    expect(await alvo({ room: randomUUID() })).toBeNull();
    expect(await alvo({ room: "x' OR 1=1" })).toBeNull();
    expect(await alvo({ room: meu.roomId, raffle: alheio.raffleId })).toBeNull();
    expect(await alvo({ room: '' }, meu.eventId)).toBe(meu.eventId);
    expect(await alvo({})).toBeNull();
  });

  it('operação da instituição (evento nulo) é recusada a quem é de um evento', async () => {
    const guard = await guardEventAction({
      tenantSlug: SLUG,
      permission: PERMISSIONS.CERTIFICATE_ISSUE,
      eventId: null,
    });
    expect(guard.ok).toBe(false);
  });

  it('as rotas de arquivo perguntam pelo item', async () => {
    const pode = (sponsor: string) =>
      canOnEventItem(principal(), PERMISSIONS.SPONSOR_MANAGE, { sponsor });
    expect(await pode(meu.sponsorId)).toBe(true);
    expect(await pode(alheio.sponsorId)).toBe(false);
  });

  it('palestrante novo não é de ninguém; o que está em outro evento é da instituição', async () => {
    const perfil = await adminPrisma.speakerProfile.create({ data: { tenantId, name: 'Palestrante F199' } });
    const alvo = () =>
      resolveEventTarget({ tenantId, eventId: meu.eventId, refs: { speakerProfile: perfil.id } });
    expect(await alvo()).toBe(meu.eventId);

    for (const evento of [meu, alheio]) {
      const activity = await adminPrisma.activity.create({
        data: {
          tenantId,
          eventId: evento.eventId,
          slug: `palestra-${evento.eventId.slice(-6)}`,
          title: 'Palestra',
          type: 'LECTURE',
          startsAt: new Date(Date.now() + 90_000_000),
          endsAt: new Date(Date.now() + 93_600_000),
        },
      });
      await adminPrisma.activitySpeaker.create({
        data: { tenantId, activityId: activity.id, speakerProfileId: perfil.id },
      });
    }
    expect(await alvo()).toBeNull();
    /** Vincular a mais uma atividade do próprio evento continua possível. */
    expect(
      await resolveEventTarget({ tenantId, eventId: meu.eventId, refs: { speakerVisible: perfil.id } }),
    ).toBe(meu.eventId);
  });
});
