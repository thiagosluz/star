/**
 * FASE 197 — o formulário único da demanda (cadastro e responsáveis, duas permissões), os
 * filtros novos do quadro e as colunas na ficha, contra o banco e com a ação REAL.
 */
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { adminPrisma } from '../../src/lib/db/admin-client';
import { withTenant } from '../../src/lib/db/tenant-client';
import {
  createDemand,
  createEventTeam,
  deleteDemandColumn,
  loadDemandBoard,
  loadDemandDetail,
  setDemandAssignees,
  updateDemandColumn,
} from '../../src/lib/events/demand-service';

const sessao = vi.hoisted(() => ({ userId: null as string | null }));

vi.mock('../../src/lib/auth/session', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/lib/auth/session')>();
  return {
    ...real,
    getAuthenticatedUser: async () =>
      sessao.userId === null
        ? null
        : { id: sessao.userId, name: 'Ator F197', email: `${sessao.userId}@exemplo.test`, image: null, publicHandle: null, emailVerified: true },
  };
});
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }));

const { updateDemandAction } = await import('../../src/app/actions/demand-actions');

const RUN = randomUUID().slice(0, 8);
const tenantId = randomUUID();
const tenantSlug = `f197-demandas-${RUN}`;
const eventId = randomUUID();
const [admin, lider, membro, fora] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()] as [string, string, string, string];
const pessoas = [admin, lider, membro, fora];
let teamId: string;
let demandId: string;

beforeAll(async () => {
  await adminPrisma.tenant.create({
    data: { id: tenantId, slug: tenantSlug, name: `Instituição F197 ${RUN}`, status: 'ACTIVE', plan: 'PROFESSIONAL', timezone: 'America/Bahia' },
  });
  await adminPrisma.user.createMany({
    data: pessoas.map((id, i) => ({ id, name: `Pessoa ${i} ${RUN}`, email: `f197.${i}.${RUN}@exemplo.test`, emailVerified: true })),
  });
  await adminPrisma.userTenantProfile.createMany({
    data: pessoas.map((userId) => ({ id: randomUUID(), tenantId, userId, kind: 'MEMBER' as const, status: 'ACTIVE' as const, joinedAt: new Date() })),
  });
  await adminPrisma.roleAssignment.createMany({
    data: [
      { id: randomUUID(), tenantId, userId: admin, role: 'ADMIN', scope: 'TENANT' },
      { id: randomUUID(), tenantId, userId: lider, role: 'STAFF', scope: 'TENANT' },
      { id: randomUUID(), tenantId, userId: fora, role: 'STAFF', scope: 'TENANT' },
    ],
  });
  await withTenant(tenantId, (tx) =>
    tx.event.create({
      data: {
        id: eventId, tenantId, slug: `ev-${RUN}`, title: 'Evento F197', status: 'IN_PROGRESS', modality: 'IN_PERSON',
        startsAt: new Date(Date.now() + 86_400_000), endsAt: new Date(Date.now() + 2 * 86_400_000), timezone: 'America/Bahia',
      },
    }),
  );
  const team = await createEventTeam({ tenantId, eventId, actorId: admin, name: 'Palco', memberIds: [lider, membro], leadId: lider });
  if (!team.ok) throw new Error(team.message);
  teamId = team.teamId;
});

beforeEach(async () => {
  const criada = await createDemand({ tenantId, eventId, actorId: admin, title: `Som ${randomUUID()}`, teamId, assigneeIds: [membro] });
  if (!criada.ok) throw new Error(criada.message);
  demandId = criada.demandId;
});

afterAll(async () => {
  await adminPrisma.tenant.delete({ where: { id: tenantId } });
  await adminPrisma.user.deleteMany({ where: { id: { in: pessoas } } });
});

const responsaveis = async () =>
  (await adminPrisma.demandAssignee.findMany({ where: { demandId }, select: { userId: true } })).map((row) => row.userId).sort();

function salvar(userId: string, titulo: string, pessoasDepois: string[], antes: string[] | null = [membro]) {
  sessao.userId = userId;
  const form = new FormData();
  form.set('tenantSlug', tenantSlug);
  form.set('eventId', eventId);
  form.set('demandId', demandId);
  form.set('title', titulo);
  form.set('priority', 'NORMAL');
  form.set('teamId', teamId);
  if (antes) form.set('assigneesBefore', antes.join(','));
  for (const id of pessoasDepois) form.append('assigneeIds', id);
  return updateDemandAction(null, form);
}

const titulo = async () => (await adminPrisma.demand.findUniqueOrThrow({ where: { id: demandId } })).title;

describe('F197 · um formulário só', () => {
  it('salva o cadastro e as pessoas juntos', async () => {
    const result = await salvar(admin, 'Som e luz', [membro, fora]);
    expect(result?.ok, result?.message).toBe(true);
    expect(await titulo()).toBe('Som e luz');
    expect(await responsaveis()).toEqual([membro, fora].sort());
  });

  it('lista intocada não desfaz a atribuição que outra pessoa fez enquanto isso', async () => {
    await setDemandAssignees({ tenantId, eventId, demandId, actorId: admin, userIds: [membro, fora] });
    expect((await salvar(admin, 'Só o título', [membro]))?.ok).toBe(true);
    expect(await responsaveis()).toEqual([membro, fora].sort());
  });

  it('a equipe do dia edita o cadastro, mas mudar as pessoas é recusado sem gravar nada', async () => {
    const antes = await titulo();
    expect((await salvar(fora, 'Tentativa', [fora]))?.ok).toBe(false);
    expect(await titulo()).toBe(antes);
    expect(await responsaveis()).toEqual([membro]);

    expect((await salvar(fora, 'Só o cadastro', [], null))?.ok).toBe(true);
    expect(await titulo()).toBe('Só o cadastro');
    expect(await responsaveis()).toEqual([membro]);
  });

  it('quem lidera distribui entre os membros da própria equipe, e só entre eles', async () => {
    expect((await salvar(lider, 'Da equipe', [lider]))?.ok).toBe(true);
    expect(await responsaveis()).toEqual([lider]);
    expect((await salvar(lider, 'De fora', [fora], [lider]))?.ok).toBe(false);
    expect(await responsaveis()).toEqual([lider]);
  });
});

describe('F197 · filtros e ficha', () => {
  it('"Em aberto" e "sem responsável" filtram o que contam', async () => {
    const livre = await createDemand({ tenantId, eventId, actorId: admin, title: 'Sem dono' });
    if (!livre.ok) throw new Error(livre.message);
    const ids = async (filters: { situation?: string; assigneeId?: string }) => {
      const result = await loadDemandBoard({ tenantId, eventId, filters });
      if (!result.ok) throw new Error(result.message);
      return { summary: result.board.summary, ids: result.board.columns.flatMap((c) => c.cards.map((card) => card.id)) };
    };
    const abertas = await ids({ situation: 'PENDING' });
    expect(abertas.ids).toHaveLength(abertas.summary.open);
    expect((await ids({ situation: 'PENDING', assigneeId: 'SEM_RESPONSAVEL' })).ids).toEqual([livre.demandId]);
  });

  it('a ficha traz as colunas do quadro na ordem, com a atual entre elas', async () => {
    const result = await loadDemandDetail({ tenantId, eventId, demandId });
    if (!result.ok) throw new Error(result.message);
    expect(result.detail.columns.map((c) => c.name)[0]).toBe('A fazer');
    expect(result.detail.columns.some((c) => c.id === result.detail.card.columnId)).toBe(true);
  });
});

describe('F197 · as colunas são de quem organiza', () => {
  const nomes = async () => {
    const result = await loadDemandBoard({ tenantId, eventId });
    if (!result.ok) throw new Error(result.message);
    return result.board.columns.map((column) => ({ id: column.id, name: column.name }));
  };

  it('a coluna padrão renomeada não ganha gêmea, e a excluída não volta ao abrir o quadro', async () => {
    const antes = await nomes();
    const alvo = (name: string) => antes.find((column) => column.name === name)!.id;

    const renomeada = await updateDemandColumn({ tenantId, eventId, columnId: alvo('Em andamento'), actorId: admin, name: 'Fazendo' });
    const excluida = await deleteDemandColumn({ tenantId, eventId, columnId: alvo('Bloqueado'), actorId: admin });
    expect([renomeada.ok, excluida.ok]).toEqual([true, true]);

    expect((await nomes()).map((column) => column.name)).toEqual(['A fazer', 'Fazendo', 'Em revisão', 'Concluído']);
  });
});
