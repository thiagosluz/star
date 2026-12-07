/**
 * FASE 187 — cidade e estado pela lista do IBGE, contra o banco real (RLS + FORCE).
 *
 *  • `saveEvent` grava a sigla, o nome oficial e o código, e recusa o que não é
 *    município daquele estado (ADR-669);
 *  • evento fora do Brasil continua com cidade aberta;
 *  • o perfil da instituição grava o código;
 *  • a vitrine filtra pelo código ("goiania" acha "Goiânia");
 *  • a correção dos dados antigos relata, aplica de forma condicional e não adivinha (ADR-672).
 */
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { adminPrisma } from '../../src/lib/db/admin-client';
import { withTenant } from '../../src/lib/db/tenant-client';
import { saveEvent } from '../../src/lib/admin/catalog-service';
import { updateTenantProfile } from '../../src/lib/platform/tenant-service';
import { searchPublicEvents } from '../../src/lib/platform/global-repository';
import { normalizeStoredLocations } from '../../src/lib/platform/location-normalization-service';

const RUN = randomUUID().slice(0, 8);
const TZ = 'America/Sao_Paulo';
let tenantId: string;
let actorId: string;

function baseEvent(slug: string) {
  return {
    tenantId,
    actorId,
    slug,
    title: `Evento F187 ${slug}`,
    status: 'PUBLISHED' as const,
    modality: 'IN_PERSON' as const,
    startsAt: new Date(Date.now() + 20 * 86_400_000),
    endsAt: new Date(Date.now() + 21 * 86_400_000),
    timezone: TZ,
  };
}

beforeAll(async () => {
  tenantId = randomUUID();
  actorId = randomUUID();
  await adminPrisma.user.create({ data: { id: actorId, name: 'F187 Dona', email: `f187.${RUN}@exemplo.test` } });
  await adminPrisma.tenant.create({
    data: {
      id: tenantId,
      slug: `f187-${RUN}`,
      name: `Instituição F187 ${RUN}`,
      status: 'ACTIVE',
      plan: 'PROFESSIONAL',
      timezone: TZ,
      isPublic: true,
    },
  });
});

afterAll(async () => {
  await adminPrisma.tenant.deleteMany({ where: { id: tenantId } });
  await adminPrisma.user.deleteMany({ where: { id: actorId } });
});

async function readEvent(eventId: string) {
  return adminPrisma.event.findUniqueOrThrow({
    where: { id: eventId },
    select: { city: true, state: true, cityIbgeCode: true },
  });
}

describe('o evento grava cidade conferida (ADR-669)', () => {
  it('"goias" + "goiania" vira GO, Goiânia e o código do IBGE', async () => {
    const result = await saveEvent({ ...baseEvent(`goiania-${RUN}`), state: 'goias', city: 'goiania' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(await readEvent(result.eventId)).toEqual({ city: 'Goiânia', state: 'GO', cityIbgeCode: 5208707 });
  });

  it('cidade de outro estado é recusada com o motivo, e nada é gravado', async () => {
    const slug = `errado-${RUN}`;
    const result = await saveEvent({ ...baseEvent(slug), state: 'GO', city: 'Salvador' });
    expect(result).toMatchObject({
      ok: false,
      code: 'INVALID_INPUT',
      message: 'Cidade "Salvador" não encontrada em Goiás (GO). Escolha uma cidade da lista.',
    });
    const count = await withTenant(tenantId, (tx) => tx.event.count({ where: { slug } }));
    expect(count).toBe(0);
  });

  it('editar recusa a cidade inventada e mantém a gravada', async () => {
    const created = await saveEvent({ ...baseEvent(`edicao-${RUN}`), state: 'BA', city: 'Salvador' });
    if (!created.ok) throw new Error(created.message);
    const edited = await saveEvent({
      ...baseEvent(`edicao-${RUN}`),
      eventId: created.eventId,
      state: 'GO',
      city: 'Gooaiss',
    });
    expect(edited.ok).toBe(false);
    expect(await readEvent(created.eventId)).toEqual({ city: 'Salvador', state: 'BA', cityIbgeCode: 2927408 });
  });

  it('evento fora do Brasil continua com cidade e estado abertos', async () => {
    const created = await saveEvent({ ...baseEvent(`lisboa-${RUN}`), state: null, city: null });
    if (!created.ok) throw new Error(created.message);
    await adminPrisma.event.update({ where: { id: created.eventId }, data: { country: 'PT' } });

    const edited = await saveEvent({
      ...baseEvent(`lisboa-${RUN}`),
      eventId: created.eventId,
      state: 'Lisboa',
      city: 'Lisboa',
    });
    expect(edited.ok).toBe(true);
    expect(await readEvent(created.eventId)).toEqual({ city: 'Lisboa', state: 'Lisboa', cityIbgeCode: null });
  });
});

describe('o perfil da instituição grava o código', () => {
  it('"GOIAS" + "jataí" vira GO, Jataí e o código; cidade inventada é recusada', async () => {
    const ok = await updateTenantProfile(actorId, { tenantId, state: 'GOIAS', city: 'jataí', isPublic: true });
    expect(ok.ok).toBe(true);
    const tenant = await adminPrisma.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      select: { city: true, state: true, cityIbgeCode: true },
    });
    expect(tenant).toEqual({ city: 'Jataí', state: 'GO', cityIbgeCode: 5211909 });

    const refused = await updateTenantProfile(actorId, { tenantId, state: 'GO', city: 'Gooaiss', isPublic: true });
    expect(refused).toMatchObject({ ok: false, code: 'INVALID_INPUT' });
  });
});

describe('a vitrine filtra pelo código (ADR-669)', () => {
  it('estado e cidade digitados sem acento acham o evento de Goiânia, e só ele', async () => {
    const found = await searchPublicEvents({ tenantSlug: `f187-${RUN}`, state: 'go', city: 'goiania', period: 'all' });
    expect(found.items.map((item) => item.title)).toEqual([`Evento F187 goiania-${RUN}`]);

    const other = await searchPublicEvents({ tenantSlug: `f187-${RUN}`, state: 'BA', city: 'goiania', period: 'all' });
    expect(other.items).toEqual([]);
  });
});

describe('a correção dos dados antigos (ADR-672)', () => {
  it('relata sem gravar, aplica o que reconhece e deixa o resto com o motivo', async () => {
    const legacyId = randomUUID();
    const unknownId = randomUUID();
    await withTenant(tenantId, async (tx) => {
      for (const [id, slug, state, city] of [
        [legacyId, `legado-${RUN}`, 'Goiás', 'goiania'],
        [unknownId, `inventado-${RUN}`, 'GO', 'Gooaiss'],
      ] as const) {
        await tx.event.create({
          data: {
            id,
            tenantId,
            slug,
            title: `Legado ${slug}`,
            status: 'DRAFT',
            modality: 'IN_PERSON',
            timezone: TZ,
            startsAt: new Date(Date.now() + 40 * 86_400_000),
            endsAt: new Date(Date.now() + 41 * 86_400_000),
            state,
            city,
          },
        });
      }
    });

    const dryRun = await normalizeStoredLocations({ apply: false, onlyTenantIds: [tenantId] });
    expect(dryRun.fixed.map((item) => item.id)).toContain(legacyId);
    expect(await readEvent(legacyId)).toEqual({ city: 'goiania', state: 'Goiás', cityIbgeCode: null });

    const applied = await normalizeStoredLocations({ apply: true, onlyTenantIds: [tenantId] });
    expect(applied.fixed.find((item) => item.id === legacyId)?.to).toEqual({
      state: 'GO',
      city: 'Goiânia',
      cityIbgeCode: 5208707,
    });
    expect(await readEvent(legacyId)).toEqual({ city: 'Goiânia', state: 'GO', cityIbgeCode: 5208707 });

    expect(applied.unresolved.find((item) => item.id === unknownId)?.reason).toBe(
      'Cidade "Gooaiss" não encontrada em Goiás (GO). Escolha uma cidade da lista.',
    );
    expect(await readEvent(unknownId)).toEqual({ city: 'Gooaiss', state: 'GO', cityIbgeCode: null });

    // Rodar de novo não muda nada: o que foi corrigido agora é "manter".
    const again = await normalizeStoredLocations({ apply: true, onlyTenantIds: [tenantId] });
    expect(again.fixed).toEqual([]);
  });
});
