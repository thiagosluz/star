/**
 * Testes de integração — Fatia 2 (eliminação dos 5 IDORs H2–H6).
 */
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { adminPrisma } from '../../src/lib/db/admin-client';
import { withTenant } from '../../src/lib/db/tenant-client';
import {
  addDemandComment,
  createDemand,
  createDemandColumn,
  createEventTeam,
  deleteDemand,
  deleteDemandColumn,
  deleteEventTeam,
  loadDemandBoard,
  moveDemand,
  setDemandAssignees,
  setEventTeamMembers,
  updateDemand,
  updateDemandColumn,
} from '../../src/lib/events/demand-service';
import {
  deleteSelfCheckinPoint,
  regenerateSelfCheckinPoint,
  upsertSelfCheckinPoint,
} from '../../src/lib/events/self-checkin-service';
import {
  issueCredentials,
  revokeCredential,
  setCredentialCategory,
} from '../../src/lib/events/credential-service';
import { resolveActivityViewer } from '../../src/lib/speakers/material-service';
import { createDataExport, getDataExport } from '../../src/lib/exports/export-service';
import { EXPORT_KINDS } from '../../src/domain/exports/export-rules';

const sessao = vi.hoisted(() => ({ userId: null as string | null }));

vi.mock('../../src/lib/auth/session', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/lib/auth/session')>();
  return {
    ...real,
    getAuthenticatedUser: async () =>
      sessao.userId === null
        ? null
        : {
            id: sessao.userId,
            name: 'Ator Teste F191',
            email: `${sessao.userId}@exemplo.test`,
            image: null,
            publicHandle: null,
            emailVerified: true,
          },
  };
});

vi.mock('next/cache', () => ({ revalidatePath: () => undefined }));
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

const { revokeExportAction } = await import('../../src/app/actions/export-actions');

const RUN = randomUUID().slice(0, 8);
const TIME_ZONE = 'America/Bahia';

let tenantId: string;
let tenantSlug: string;
let eventAId: string;
let eventBId: string;
let activityBId: string;
let adminId: string;
let memberId: string;
let participantAId: string;
let sponsorAUserId: string;
let sponsorAId: string;
let sponsorBId: string;

beforeAll(async () => {
  tenantId = randomUUID();
  tenantSlug = `f191-idor-${RUN}`;
  eventAId = randomUUID();
  eventBId = randomUUID();
  activityBId = randomUUID();
  adminId = randomUUID();
  memberId = randomUUID();
  participantAId = randomUUID();
  sponsorAUserId = randomUUID();
  sponsorAId = randomUUID();
  sponsorBId = randomUUID();

  await adminPrisma.tenant.create({
    data: {
      id: tenantId,
      slug: tenantSlug,
      name: `Instituição IDOR ${RUN}`,
      status: 'ACTIVE',
      plan: 'PROFESSIONAL',
      timezone: TIME_ZONE,
    },
  });

  await adminPrisma.user.createMany({
    data: [
      { id: adminId, name: 'Admin', email: `f191.admin.${RUN}@exemplo.test`, emailVerified: true },
      { id: memberId, name: 'Membro', email: `f191.member.${RUN}@exemplo.test`, emailVerified: true },
      { id: participantAId, name: 'Inscrito A', email: `f191.parta.${RUN}@exemplo.test`, emailVerified: true },
      { id: sponsorAUserId, name: 'Patrocinador A', email: `f191.spona.${RUN}@exemplo.test`, emailVerified: true },
    ],
  });

  await adminPrisma.userTenantProfile.createMany({
    data: [
      { id: randomUUID(), tenantId, userId: adminId, kind: 'MEMBER', status: 'ACTIVE', joinedAt: new Date() },
      { id: randomUUID(), tenantId, userId: memberId, kind: 'MEMBER', status: 'ACTIVE', joinedAt: new Date() },
      { id: randomUUID(), tenantId, userId: participantAId, kind: 'PARTICIPANT', status: 'ACTIVE', joinedAt: new Date() },
      { id: randomUUID(), tenantId, userId: sponsorAUserId, kind: 'PARTICIPANT', status: 'ACTIVE', joinedAt: new Date() },
    ],
  });

  await adminPrisma.roleAssignment.create({
    data: { id: randomUUID(), tenantId, userId: adminId, role: 'ADMIN', scope: 'TENANT' },
  });

  await withTenant(tenantId, async (tx) => {
    await tx.event.createMany({
      data: [
        {
          id: eventAId,
          tenantId,
          slug: `ev-a-${RUN}`,
          title: 'Evento A',
          status: 'IN_PROGRESS',
          modality: 'IN_PERSON',
          timezone: TIME_ZONE,
          startsAt: new Date('2026-10-10T11:00:00Z'),
          endsAt: new Date('2026-10-10T22:00:00Z'),
        },
        {
          id: eventBId,
          tenantId,
          slug: `ev-b-${RUN}`,
          title: 'Evento B',
          status: 'IN_PROGRESS',
          modality: 'IN_PERSON',
          timezone: TIME_ZONE,
          startsAt: new Date('2026-11-10T11:00:00Z'),
          endsAt: new Date('2026-11-10T22:00:00Z'),
        },
      ],
    });

    await tx.activity.create({
      data: {
        id: activityBId,
        tenantId,
        eventId: eventBId,
        slug: `ativ-b-${RUN}`,
        title: 'Atividade do Evento B',
        type: 'WORKSHOP',
        status: 'SCHEDULED',
        startsAt: new Date('2026-11-10T14:00:00Z'),
        endsAt: new Date('2026-11-10T16:00:00Z'),
      },
    });

    // Inscrito apenas no Evento A (inscrição geral no evento, activityId = null)
    await tx.registration.create({
      data: {
        id: randomUUID(),
        tenantId,
        eventId: eventAId,
        activityId: null,
        userId: participantAId,
        status: 'CONFIRMED',
      },
    });
    await tx.registration.create({
      data: {
        id: randomUUID(),
        tenantId,
        eventId: eventBId,
        activityId: null,
        userId: memberId,
        status: 'CONFIRMED',
      },
    });

    const tierA = await tx.sponsorTier.create({
      data: { id: randomUUID(), tenantId, eventId: eventAId, name: 'Ouro', rank: 1 },
    });
    const tierB = await tx.sponsorTier.create({
      data: { id: randomUUID(), tenantId, eventId: eventBId, name: 'Prata', rank: 1 },
    });

    await tx.sponsor.createMany({
      data: [
        { id: sponsorAId, tenantId, eventId: eventAId, tierId: tierA.id, name: 'Empresa A', slug: `emp-a-${RUN}` },
        { id: sponsorBId, tenantId, eventId: eventBId, tierId: tierB.id, name: 'Empresa B', slug: `emp-b-${RUN}` },
      ],
    });

    await tx.sponsorUser.create({
      data: {
        id: randomUUID(),
        tenantId,
        sponsorId: sponsorAId,
        userId: sponsorAUserId,
        invitedEmail: `f191.spona.${RUN}@exemplo.test`,
        status: 'ACTIVE',
        acceptedAt: new Date(),
      },
    });
  });
});

afterAll(async () => {
  await adminPrisma.tenant.deleteMany({ where: { id: tenantId } });
  await adminPrisma.user.deleteMany({
    where: { id: { in: [adminId, memberId, participantAId, sponsorAUserId] } },
  });
});

describe('H2 — Isolamento por evento no quadro de demandas, colunas e equipes', () => {
  it('recusa todas as 9 mutações quando eventId de Evento A aponta para recursos de Evento B', async () => {
    const boardA = await loadDemandBoard({ tenantId, eventId: eventAId });
    const boardB = await loadDemandBoard({ tenantId, eventId: eventBId });
    expect(boardA.ok && boardB.ok).toBe(true);
    if (!boardA.ok || !boardB.ok) return;

    const colA = boardA.board.columns[0]!;
    const colB1 = boardB.board.columns[0]!;
    const colB2 = await createDemandColumn({
      tenantId,
      eventId: eventBId,
      actorId: adminId,
      name: `Extra B ${RUN}`,
    });
    expect(colB2.ok).toBe(true);
    if (!colB2.ok) return;

    const teamB = await createEventTeam({
      tenantId,
      eventId: eventBId,
      actorId: adminId,
      name: `Equipe B ${RUN}`,
      memberIds: [memberId],
      leadId: memberId,
    });
    expect(teamB.ok).toBe(true);
    if (!teamB.ok) return;

    const demandB = await createDemand({
      tenantId,
      eventId: eventBId,
      actorId: adminId,
      title: 'Demanda exclusiva do Evento B',
      columnId: colB1.id,
    });
    expect(demandB.ok).toBe(true);
    if (!demandB.ok) return;

    // Demanda do Evento A tentando mover para coluna do Evento B (cross-board)
    const demandA = await createDemand({
      tenantId,
      eventId: eventAId,
      actorId: adminId,
      title: 'Demanda do Evento A',
      columnId: colA.id,
    });
    expect(demandA.ok).toBe(true);
    if (!demandA.ok) return;

    expect((await updateDemand({ tenantId, eventId: eventAId, demandId: demandB.demandId, actorId: adminId, title: 'Sequestrada' })).ok).toBe(false);
    expect((await moveDemand({ tenantId, eventId: eventAId, demandId: demandB.demandId, actorId: adminId, fromColumnId: colB1.id, toColumnId: colB2.columnId })).ok).toBe(false);
    expect((await moveDemand({ tenantId, eventId: eventAId, demandId: demandA.demandId, actorId: adminId, fromColumnId: colA.id, toColumnId: colB1.id })).ok).toBe(false);
    expect((await setDemandAssignees({ tenantId, eventId: eventAId, demandId: demandB.demandId, actorId: adminId, userIds: [memberId] })).ok).toBe(false);
    expect((await addDemandComment({ tenantId, eventId: eventAId, demandId: demandB.demandId, actorId: adminId, body: 'Intrusão' })).ok).toBe(false);
    expect((await deleteDemand({ tenantId, eventId: eventAId, demandId: demandB.demandId, actorId: adminId })).ok).toBe(false);
    expect((await updateDemandColumn({ tenantId, eventId: eventAId, columnId: colB2.columnId, actorId: adminId, name: 'Alterada' })).ok).toBe(false);
    expect((await deleteDemandColumn({ tenantId, eventId: eventAId, columnId: colB2.columnId, actorId: adminId })).ok).toBe(false);
    expect((await setEventTeamMembers({ tenantId, eventId: eventAId, teamId: teamB.teamId, actorId: adminId, memberIds: [] })).ok).toBe(false);
    expect((await deleteEventTeam({ tenantId, eventId: eventAId, teamId: teamB.teamId, actorId: adminId })).ok).toBe(false);

    // Garante que a demanda B continua intacta
    const checkB = await withTenant(tenantId, (tx) =>
      tx.demand.findUnique({ where: { id: demandB.demandId }, select: { title: true, columnId: true } }),
    );
    expect(checkB).toEqual({ title: 'Demanda exclusiva do Evento B', columnId: colB1.id });
  });
});

describe('H3 & H4 — Isolamento por evento em pontos de autocredenciamento e crachás', () => {
  it('recusa regenerar/excluir ponto QR e revogar/mudar categoria de crachá de outro evento', async () => {
    const pointB = await upsertSelfCheckinPoint({
      tenantId,
      eventId: eventBId,
      activityId: null,
      actorId: adminId,
      pinRequired: false,
      totpEnabled: false,
    });
    expect(pointB.ok).toBe(true);
    if (!pointB.ok) return;

    const regenCross = await regenerateSelfCheckinPoint({
      tenantId,
      eventId: eventAId,
      pointId: pointB.point.id,
      actorId: adminId,
    });
    expect(regenCross.ok).toBe(false);
    if (!regenCross.ok) expect(regenCross.code).toBe('NOT_FOUND');

    const delCross = await deleteSelfCheckinPoint({
      tenantId,
      eventId: eventAId,
      pointId: pointB.point.id,
      actorId: adminId,
    });
    expect(delCross.ok).toBe(false);
    if (!delCross.ok) expect(delCross.code).toBe('NOT_FOUND');

    const stillActive = await withTenant(tenantId, (tx) =>
      tx.selfCheckinPoint.findUnique({ where: { id: pointB.point.id }, select: { revokedAt: true } }),
    );
    expect(stillActive?.revokedAt).toBeNull();

    const issued = await issueCredentials({ tenantId, eventId: eventBId, actorId: adminId, userIds: [memberId] });
    expect(issued.ok).toBe(true);
    if (!issued.ok || !issued.issued[0]) return;
    const credBId = issued.issued[0].credentialId;

    const catCross = await setCredentialCategory({
      tenantId,
      eventId: eventAId,
      credentialId: credBId,
      actorId: adminId,
      category: 'VIP',
    });
    expect(catCross.ok).toBe(false);
    if (!catCross.ok) expect(catCross.code).toBe('NOT_FOUND');

    const revCross = await revokeCredential({
      tenantId,
      eventId: eventAId,
      credentialId: credBId,
      actorId: adminId,
      reason: 'Tentativa cross-event',
    });
    expect(revCross.ok).toBe(false);
    if (!revCross.ok) expect(revCross.code).toBe('NOT_FOUND');

    const credRow = await withTenant(tenantId, (tx) =>
      tx.eventCredential.findUnique({ where: { id: credBId }, select: { status: true, category: true } }),
    );
    expect(credRow).toEqual({ status: 'ACTIVE', category: 'PARTICIPANT' });
  });
});

describe('H5 — Materiais de palestrante exigem inscrição no mesmo evento', () => {
  it('inscrito apenas no Evento A NÃO é tratado como confirmado em atividade do Evento B', async () => {
    const viewer = await resolveActivityViewer({
      tenantId,
      eventId: eventBId,
      activityId: activityBId,
      userId: participantAId,
      isOrganizer: false,
    });
    expect(viewer).toEqual({ kind: 'ATTENDEE', userId: participantAId, confirmed: false });
  });
});

describe('H6 — revokeExportAction autoriza pelo kind/sponsorId reais do banco', () => {
  it('impede Patrocinador A de revogar exportação do Admin ou do Patrocinador B', async () => {
    const adminExport = await createDataExport({
      tenantId,
      actorId: adminId,
      kind: EXPORT_KINDS[0],
      filters: {},
    });
    const sponsorBExport = await createDataExport({
      tenantId,
      actorId: adminId,
      kind: EXPORT_KINDS[1],
      filters: { sponsorId: sponsorBId },
    });
    expect(adminExport.ok && sponsorBExport.ok).toBe(true);
    if (!adminExport.ok || !sponsorBExport.ok) return;

    sessao.userId = sponsorAUserId;

    for (const targetId of [adminExport.exportId, sponsorBExport.exportId]) {
      const fd = new FormData();
      fd.set('tenantSlug', tenantSlug);
      fd.set('exportId', targetId);
      // Patrocinador A mente dizendo que a exportação é SPONSOR_CONTACTS_CSV da Empresa A:
      fd.set('kind', EXPORT_KINDS[1]);
      fd.set('sponsorId', sponsorAId);
      fd.set('returnTo', `/t/${tenantSlug}/patrocinador`);

      await expect(revokeExportAction(fd)).rejects.toThrow(/NEXT_REDIRECT:.*erro=/);
      const stillAlive = await getDataExport({ tenantId, exportId: targetId });
      expect(stillAlive?.revokedAt).toBeNull();
    }
  });
});
