/**
 * FASE 185 — P1 do público, palestrante, patrocinador e revisor, contra o banco real
 * (RLS + FORCE, role de runtime).
 *
 *  • o prazo digitado na atribuição vira o FIM daquele dia no fuso do evento, e a fila
 *    do revisor diz quanto falta (ADR-663);
 *  • "Meus pareceres" no painel só para quem tem atribuição ou o papel (ADR-665);
 *  • o patrocinador sem QR vê o evento que patrocina, e o atalho não promete QR (ADR-662).
 */
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { adminPrisma } from '../../src/lib/db/admin-client';
import { withTenant } from '../../src/lib/db/tenant-client';
import {
  assignReviewer,
  hasReviewAssignments,
  listReviewerTasks,
} from '../../src/lib/review/review-service';
import { getSponsorPortal, listSponsorAccess } from '../../src/lib/sponsors/sponsor-portal-service';

const RUN = randomUUID().slice(0, 8);
const TZ = 'America/Bahia';
let tenantId: string;
let ownerId: string;
let reviewerId: string;
let authorId: string;
let sponsorUserId: string;
let eventId: string;
let submissionId: string;
let sponsorId: string;

async function createUser(label: string) {
  const id = randomUUID();
  await adminPrisma.user.create({ data: { id, name: `F185 ${label}`, email: `f185.${label}.${RUN}@exemplo.test` } });
  return id;
}

beforeAll(async () => {
  tenantId = randomUUID();
  await adminPrisma.tenant.create({
    data: { id: tenantId, slug: `f185-${RUN}`, name: `Instituição F185 ${RUN}`, status: 'ACTIVE', plan: 'PROFESSIONAL', timezone: TZ, isPublic: false },
  });

  ownerId = await createUser('dona');
  reviewerId = await createUser('revisora');
  authorId = await createUser('autora');
  sponsorUserId = await createUser('patrocinadora');
  eventId = randomUUID();
  submissionId = randomUUID();
  sponsorId = randomUUID();

  await withTenant(tenantId, async (tx) => {
    await tx.userTenantProfile.createMany({
      data: [ownerId, reviewerId, authorId, sponsorUserId].map((userId) => ({
        tenantId,
        userId,
        status: 'ACTIVE' as const,
        kind: userId === ownerId || userId === reviewerId ? ('MEMBER' as const) : ('PARTICIPANT' as const),
      })),
    });
    await tx.roleAssignment.createMany({
      data: [
        { id: randomUUID(), tenantId, userId: ownerId, role: 'OWNER', scope: 'TENANT' },
        { id: randomUUID(), tenantId, userId: reviewerId, role: 'REVIEWER', scope: 'TENANT' },
        { id: randomUUID(), tenantId, userId: authorId, role: 'PARTICIPANT', scope: 'TENANT' },
      ],
    });
    await tx.event.create({
      data: {
        id: eventId,
        tenantId,
        slug: `congresso-${RUN}`,
        title: `Congresso F185 ${RUN}`,
        status: 'PUBLISHED',
        modality: 'IN_PERSON',
        timezone: TZ,
        startsAt: new Date(Date.now() + 30 * 86_400_000),
        endsAt: new Date(Date.now() + 31 * 86_400_000),
        confirmedCount: 0,
      },
    });
    await tx.submission.create({
      data: {
        id: submissionId,
        tenantId,
        eventId,
        protocol: `F185${RUN}`.slice(0, 16),
        title: 'Trabalho com prazo de parecer',
        abstract: 'Resumo suficiente para o teste do prazo do parecer na fila do revisor.',
        keywords: ['prazo'],
        status: 'SUBMITTED',
        submittedById: authorId,
        submittedAt: new Date(),
      },
    });
    // Patrocinador LIGADO ao evento e sem nenhum QR — o caso que a área escondia.
    await tx.sponsor.create({
      data: { id: sponsorId, tenantId, eventId, name: `Instituto Parceiro ${RUN}`, slug: `parceiro-${RUN}`, isActive: true },
    });
    await tx.sponsorUser.create({
      data: { id: randomUUID(), tenantId, sponsorId, userId: sponsorUserId, status: 'ACTIVE', acceptedAt: new Date() },
    });
  });
});

afterAll(async () => {
  await adminPrisma.tenant.deleteMany({ where: { id: tenantId } });
  await adminPrisma.user.deleteMany({ where: { id: { in: [ownerId, reviewerId, authorId, sponsorUserId] } } });
});

describe('prazo do parecer (ADR-663)', () => {
  it('o DIA digitado vira 23:59 daquele dia no fuso do evento — não a meia-noite UTC', async () => {
    const result = await assignReviewer({
      tenantId,
      submissionId,
      reviewerId,
      assignedById: ownerId,
      dueDay: '2099-12-18',
    });
    expect(result.ok).toBe(true);

    const row = await adminPrisma.reviewAssignment.findFirstOrThrow({
      where: { submissionId, reviewerId },
      select: { dueAt: true },
    });
    // 23:59 em Salvador (UTC−3) = 02:59 UTC do dia seguinte.
    expect(row.dueAt?.toISOString()).toBe('2099-12-19T02:59:00.000Z');
  });

  it('a fila do revisor traz a data no fuso do evento e quanto falta', async () => {
    const [task] = await listReviewerTasks(tenantId, reviewerId);
    expect(task?.due.dateLabel).toBe('18/12/2099');
    expect(task?.due.tone).toBe('later');
    expect(task?.due.countdown).toMatch(/^faltam \d+ dias$/);
    expect(task?.isOverdue).toBe(false);
  });

  it('dia que não é data é recusado, em vez de gravar um prazo qualquer', async () => {
    const outra = await createUser(`revisora2-${randomUUID().slice(0, 4)}`);
    await withTenant(tenantId, async (tx) => {
      await tx.userTenantProfile.create({ data: { tenantId, userId: outra, status: 'ACTIVE', kind: 'MEMBER' } });
      await tx.roleAssignment.create({ data: { id: randomUUID(), tenantId, userId: outra, role: 'REVIEWER', scope: 'TENANT' } });
    });
    try {
      const result = await assignReviewer({ tenantId, submissionId, reviewerId: outra, assignedById: ownerId, dueDay: '18/12/2099' });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.code).toBe('INVALID_INPUT');
    } finally {
      await adminPrisma.user.delete({ where: { id: outra } });
    }
  });
});

describe('"Meus pareceres" só para quem avalia (ADR-665)', () => {
  it('a revisora com atribuição tem pareceres; a dona sem atribuição, não', async () => {
    expect(await hasReviewAssignments(tenantId, reviewerId)).toBe(true);
    expect(await hasReviewAssignments(tenantId, ownerId)).toBe(false);
  });
});

describe('área do patrocinador sem QR (ADR-662)', () => {
  it('o vínculo mostra o evento do patrocínio e zero QR', async () => {
    const [acesso] = await listSponsorAccess(tenantId, sponsorUserId);
    expect(acesso?.eventTitles).toEqual([`Congresso F185 ${RUN}`]);
    expect(acesso?.qrCount).toBe(0);
  });

  it('o portal lista o mesmo evento na linha "Eventos"', async () => {
    const portal = await getSponsorPortal({ tenantId, userId: sponsorUserId, sponsorId: null });
    expect(portal.ok).toBe(true);
    if (portal.ok) expect(portal.portal.selected?.eventTitles).toEqual([`Congresso F185 ${RUN}`]);
  });
});
