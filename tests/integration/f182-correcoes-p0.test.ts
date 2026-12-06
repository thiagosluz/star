/**
 * FASE 182 — Correções P0 antes do piloto, contra o banco real (RLS + FORCE, role
 * de runtime) e com o processo em UTC, como o contêiner de produção.
 *
 * O que se prova aqui é o que a regra pura não vê: o serviço da chamada recusa
 * publicar sem trilha, o template cria a trilha pelo serviço de sempre, a
 * portaria recusa o check-in fora da janela do evento, e o arquivo do revisor
 * sai com nome neutro só para quem tem a atribuição.
 */
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { adminPrisma } from '../../src/lib/db/admin-client';
import { withTenant } from '../../src/lib/db/tenant-client';
import { setCallPublished } from '../../src/lib/proposals/call-service';
import { applyEventTemplate } from '../../src/lib/events/event-template-service';
import { checkIn } from '../../src/lib/events/attendance-service';
import { getEventTimeZone } from '../../src/lib/admin/catalog-service';
import { openReviewerFile } from '../../src/lib/review/submission-service';
import { formZonedDateTime } from '../../src/lib/http/form-data';

const RUN = randomUUID().slice(0, 8);
let tenantId: string;
let actorId: string;

const days = (n: number) => new Date(Date.now() + n * 86_400_000);

async function createUser(label: string): Promise<string> {
  const id = randomUUID();
  await adminPrisma.user.create({ data: { id, name: label, email: `f182.${label}.${RUN}@exemplo.test` } });
  await withTenant(tenantId, (tx) =>
    tx.userTenantProfile.create({ data: { tenantId, userId: id, status: 'ACTIVE', kind: 'MEMBER' } }),
  );
  return id;
}

async function createEvent(label: string, patch: { usesCall?: boolean; startsInDays?: number; timezone?: string } = {}) {
  const id = randomUUID();
  await withTenant(tenantId, (tx) =>
    tx.event.create({
      data: {
        id,
        tenantId,
        slug: `f182-${label}-${RUN}`,
        title: `Evento ${label} ${RUN}`,
        status: 'REGISTRATION_OPEN',
        modality: 'IN_PERSON',
        timezone: patch.timezone ?? 'America/Bahia',
        startsAt: days(patch.startsInDays ?? 12),
        endsAt: days((patch.startsInDays ?? 12) + 1),
        usesCall: patch.usesCall ?? false,
        confirmedCount: 0,
      },
    }),
  );
  return id;
}

beforeAll(async () => {
  tenantId = randomUUID();
  await adminPrisma.tenant.create({
    data: {
      id: tenantId,
      slug: `f182-${RUN}`,
      name: `Instituição F182 ${RUN}`,
      status: 'ACTIVE',
      plan: 'PROFESSIONAL',
      timezone: 'America/Manaus',
      isPublic: false,
    },
  });
  actorId = await createUser('organizadora');
});

afterAll(async () => {
  await adminPrisma.tenant.deleteMany({ where: { id: tenantId } });
  await adminPrisma.user.deleteMany({ where: { email: { contains: `.${RUN}@exemplo.test` } } });
  await adminPrisma.$disconnect();
});

describe('P0-11 · o fuso vem do evento, e a conversão não depende do processo', () => {
  it('o processo do teste está em UTC', () => {
    expect(process.env.TZ).toBe('UTC');
  });

  it('o evento diz o próprio fuso; sem evento vale o da instituição', async () => {
    const eventId = await createEvent('fuso', { timezone: 'America/Sao_Paulo' });
    expect(await getEventTimeZone(tenantId, eventId)).toBe('America/Sao_Paulo');
    expect(await getEventTimeZone(tenantId, null)).toBe('America/Manaus');
  });

  it('09:00 digitado num evento de Manaus grava 13:00 UTC', () => {
    const lido = formZonedDateTime('2026-12-18T09:00', 'America/Manaus');
    expect(lido.ok && lido.date?.toISOString()).toBe('2026-12-18T13:00:00.000Z');
  });
});

describe('P0-12 · chamada científica não vai ao ar sem trilha', () => {
  it('recusa publicar o artigo sem trilha e aceita depois de criar uma', async () => {
    const eventId = await createEvent('chamada', { usesCall: true });
    const callId = randomUUID();
    await withTenant(tenantId, (tx) =>
      tx.callForProposals.create({
        data: { id: callId, tenantId, eventId, kind: 'PAPER', slug: `artigos-${RUN}`, title: 'Chamada de artigos' },
      }),
    );

    const recusa = await setCallPublished({ tenantId, eventId, callId, actorId, isPublished: true });
    expect(recusa.ok).toBe(false);
    if (!recusa.ok) {
      expect(recusa.code).toBe('TRACK_REQUIRED');
      expect(recusa.message).toMatch(/Crie ao menos uma trilha/);
    }

    await withTenant(tenantId, (tx) =>
      tx.track.create({ data: { id: randomUUID(), tenantId, eventId, slug: `t-${RUN}`, name: 'Trilha' } }),
    );
    const aceita = await setCallPublished({ tenantId, eventId, callId, actorId, isPublished: true });
    expect(aceita.ok).toBe(true);
  });

  it('a chamada de palestrantes não precisa de trilha', async () => {
    const eventId = await createEvent('palestrantes', { usesCall: true });
    const callId = randomUUID();
    await withTenant(tenantId, (tx) =>
      tx.callForProposals.create({
        data: { id: callId, tenantId, eventId, kind: 'SPEAKER', slug: `fala-${RUN}`, title: 'Chamada de palestrantes' },
      }),
    );
    expect((await setCallPublished({ tenantId, eventId, callId, actorId, isPublished: true })).ok).toBe(true);
  });

  it('o Simpósio Acadêmico com "recebe trabalhos" cria a Trilha geral; sem permissão, não', async () => {
    const comTrilha = await createEvent('simposio', { usesCall: true });
    const result = await applyEventTemplate({
      tenantId,
      actorId,
      eventId: comTrilha,
      templateId: 'SIMPOSIO_ACADEMICO',
      canManagePage: true,
      canManageCertificates: true,
      canManageTracks: true,
    });
    expect(result.ok && result.outcome.trackCreated).toBe(true);
    const trilhas = await withTenant(tenantId, (tx) =>
      tx.track.findMany({ where: { eventId: comTrilha }, select: { name: true } }),
    );
    expect(trilhas).toEqual([{ name: 'Trilha geral' }]);

    const semPermissao = await createEvent('simposio-sem', { usesCall: true });
    const pulado = await applyEventTemplate({
      tenantId,
      actorId,
      eventId: semPermissao,
      templateId: 'SIMPOSIO_ACADEMICO',
      canManagePage: true,
      canManageCertificates: true,
      canManageTracks: false,
    });
    expect(pulado.ok && pulado.outcome.plan.track).toBe('SKIP_NO_PERMISSION');
  }, 60_000);
});

describe('P0-13 · a portaria recusa o check-in antes da véspera do evento', () => {
  it('doze dias antes: WINDOW_NOT_OPEN, sem presença gravada', async () => {
    const eventId = await createEvent('portaria', { startsInDays: 12 });
    const participante = await createUser('participante');
    const registrationId = randomUUID();
    await withTenant(tenantId, (tx) =>
      tx.registration.create({
        data: { id: registrationId, tenantId, eventId, userId: participante, status: 'CONFIRMED', confirmedAt: new Date() },
      }),
    );

    const recusa = await checkIn({ tenantId, registrationId, staffUserId: actorId });
    expect(recusa.ok).toBe(false);
    if (!recusa.ok) expect(recusa.code).toBe('WINDOW_NOT_OPEN');

    const presencas = await withTenant(tenantId, (tx) => tx.attendance.count({ where: { registrationId } }));
    expect(presencas).toBe(0);

    /** No dia do evento, a mesma leitura passa. */
    const evento = await withTenant(tenantId, (tx) => tx.event.findUniqueOrThrow({ where: { id: eventId } }));
    const aceita = await checkIn({ tenantId, registrationId, staffUserId: actorId, now: new Date(evento.startsAt.getTime() + 3_600_000) });
    expect(aceita.ok).toBe(true);
  }, 60_000);
});

describe('P0-7 · o arquivo do revisor cego sai com nome neutro', () => {
  it('quem tem a atribuição recebe "Trabalho <protocolo>.pdf"; os demais, NOT_FOUND', async () => {
    const eventId = await createEvent('revisao', { usesCall: true });
    const autora = await createUser('autora');
    const revisor = await createUser('revisor');
    const estranho = await createUser('estranho');
    const submissionId = randomUUID();
    const fileId = randomUUID();
    const protocol = `F182${RUN.slice(0, 4).toUpperCase()}`;

    await withTenant(tenantId, async (tx) => {
      await tx.submission.create({
        data: {
          id: submissionId,
          tenantId,
          eventId,
          protocol,
          title: 'Relato de oficina',
          abstract: 'Resumo suficientemente longo para o teste do nome neutro do arquivo do revisor.',
          keywords: ['oficina'],
          status: 'UNDER_REVIEW',
          submittedById: autora,
          submittedAt: new Date(),
        },
      });
      await tx.submissionFile.create({
        data: {
          id: fileId,
          tenantId,
          submissionId,
          kind: 'BLIND_PDF',
          bucket: 'submissions',
          storageKey: `tenants/${tenantId}/eventos/${eventId}/submissoes/${submissionId}/blind_pdf/v1/Relato-Silva-e-Souza.pdf`,
          fileName: 'Relato oficina Silva e Souza 2026.pdf',
          mimeType: 'application/pdf',
          sizeBytes: BigInt(1024),
          checksum: 'a'.repeat(64),
          scanStatus: 'SKIPPED',
        },
      });
      await tx.reviewAssignment.create({
        data: { id: randomUUID(), tenantId, submissionId, reviewerId: revisor, status: 'INVITED', isBlind: true },
      });
    });

    const aberto = await openReviewerFile(tenantId, { submissionId, fileId, reviewerId: revisor });
    expect(aberto.ok).toBe(true);
    if (aberto.ok) {
      expect(aberto.downloadName).toBe(`Trabalho ${protocol}.pdf`);
      expect(aberto.downloadName).not.toMatch(/Silva/);
    }

    const negado = await openReviewerFile(tenantId, { submissionId, fileId, reviewerId: estranho });
    expect(negado.ok).toBe(false);
    if (!negado.ok) expect(negado.code).toBe('NOT_FOUND');
  }, 60_000);
});
