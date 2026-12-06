/**
 * FASE 176 — templates, o atalho de abrir inscrições e o sino, contra o banco real
 * (RLS + FORCE, role de runtime). O que se prova aqui é o que a regra pura não vê:
 * as peças nascem pelos serviços de sempre, o atalho relê os fatos, e o sino lê as
 * fontes certas, só da própria pessoa.
 */
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { adminPrisma } from '../../src/lib/db/admin-client';
import { withTenant } from '../../src/lib/db/tenant-client';
import { applyEventTemplate } from '../../src/lib/events/event-template-service';
import { openEventRegistrationFromGuide } from '../../src/lib/events/event-launch-service';
import { markNotificationsSeen, readNotificationFeed } from '../../src/lib/communication/notification-feed-service';
import { findEventTemplate } from '../../src/domain/events/event-templates';

const RUN = randomUUID().slice(0, 8);
let tenantId: string;
let actorId: string;

const days = (n: number) => new Date(Date.now() + n * 86_400_000);

async function createUser(label: string, profile = true): Promise<string> {
  const id = randomUUID();
  await adminPrisma.user.create({ data: { id, name: label, email: `f176.${label}.${RUN}@exemplo.test` } });
  if (profile) {
    await withTenant(tenantId, (tx) =>
      tx.userTenantProfile.create({ data: { tenantId, userId: id, status: 'ACTIVE', kind: 'PARTICIPANT' } }),
    );
  }
  return id;
}

async function createEvent(label: string, patch: { status?: 'DRAFT' | 'REGISTRATION_OPEN'; deadline?: boolean } = {}) {
  const id = randomUUID();
  await withTenant(tenantId, (tx) =>
    tx.event.create({
      data: {
        id,
        tenantId,
        slug: `f176-${label}-${RUN}`,
        title: `Evento ${label} ${RUN}`,
        status: patch.status ?? 'DRAFT',
        modality: 'IN_PERSON',
        timezone: 'America/Bahia',
        startsAt: days(30),
        endsAt: days(31),
        registrationClosesAt: patch.deadline === false ? null : days(25),
        confirmedCount: 0,
      },
    }),
  );
  return id;
}

beforeAll(async () => {
  tenantId = randomUUID();
  await adminPrisma.tenant.create({
    data: { id: tenantId, slug: `f176-${RUN}`, name: `Instituição F176 ${RUN}`, status: 'ACTIVE', plan: 'PROFESSIONAL' },
  });
  actorId = await createUser('organizadora');
});

afterAll(async () => {
  await adminPrisma.tenant.deleteMany({ where: { id: tenantId } });
  await adminPrisma.user.deleteMany({ where: { email: { contains: `.${RUN}@exemplo.test` } } });
  await adminPrisma.$disconnect();
});

describe('aplicar um template ao evento recém-criado', () => {
  it('monta a página em rascunho com os blocos do template e cria o modelo de certificado do evento', async () => {
    const eventId = await createEvent('simposio');
    const template = findEventTemplate('SIMPOSIO_ACADEMICO')!;

    const result = await applyEventTemplate({
      tenantId,
      actorId,
      eventId,
      templateId: template.id,
      canManagePage: true,
      canManageCertificates: true,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.outcome).toMatchObject({ pageBlocks: template.pageBlocks.length, certificateCreated: true, failed: [] });

    const [page, modelos] = await withTenant(tenantId, (tx) =>
      Promise.all([
        tx.eventPage.findFirst({
          where: { eventId },
          select: { isPublished: true, blocks: { orderBy: { displayOrder: 'asc' }, select: { type: true } }, _count: { select: { versions: true } } },
        }),
        tx.certificateTemplate.findMany({ where: { eventId }, select: { name: true, kind: true } }),
      ]),
    );

    /** Nada vai ao ar sozinho: a página nasce em rascunho, com a versão no histórico. */
    expect(page?.isPublished).toBe(false);
    expect(page?.blocks.map((block) => block.type)).toEqual([...template.pageBlocks]);
    expect(page?._count.versions).toBeGreaterThan(0);
    expect(modelos).toEqual([{ name: `Simpósio Acadêmico — Evento simposio ${RUN}`, kind: null }]);
  }, 60_000);

  it('rodar de novo não empilha: a página montada e o modelo existente ficam como estão', async () => {
    const eventId = await createEvent('repetido');
    const input = { tenantId, actorId, eventId, templateId: 'WORKSHOP_RAPIDO' as const, canManagePage: true, canManageCertificates: true };

    await applyEventTemplate(input);
    const segunda = await applyEventTemplate({ ...input, templateId: 'SEMANA_ACADEMICA' });

    expect(segunda.ok && segunda.outcome.plan).toEqual({ page: 'SKIP_NOT_EMPTY', certificate: 'SKIP_EXISTS', track: 'SKIP_NOT_APPLICABLE' });
    const [blocos, modelos] = await withTenant(tenantId, (tx) =>
      Promise.all([
        tx.pageBlock.count({ where: { page: { eventId } } }),
        tx.certificateTemplate.count({ where: { eventId } }),
      ]),
    );
    expect(blocos).toBe(findEventTemplate('WORKSHOP_RAPIDO')!.pageBlocks.length);
    expect(modelos).toBe(1);
  }, 60_000);

  it('sem permissão, a peça não é criada — o template não é atalho para o que a pessoa não faria à mão', async () => {
    const eventId = await createEvent('sem-permissao');
    const result = await applyEventTemplate({
      tenantId,
      actorId,
      eventId,
      templateId: 'SEMANA_ACADEMICA',
      canManagePage: false,
      canManageCertificates: false,
    });

    expect(result.ok && result.outcome).toMatchObject({ pageBlocks: 0, certificateCreated: false });
    const [paginas, modelos] = await withTenant(tenantId, (tx) =>
      Promise.all([tx.eventPage.count({ where: { eventId } }), tx.certificateTemplate.count({ where: { eventId } })]),
    );
    expect([paginas, modelos]).toEqual([0, 0]);
  }, 60_000);
});

describe('"Abrir inscrições agora" — o último passo do guia', () => {
  it('recusa enquanto falta passo, dizendo qual; com os três feitos, abre — uma vez só', async () => {
    const eventId = await createEvent('abrir');

    const cedo = await openEventRegistrationFromGuide({ tenantId, actorId, eventId });
    expect(cedo).toMatchObject({ ok: false, code: 'STEPS_PENDING' });
    expect(cedo.ok ? '' : cedo.message).toContain('Programação');
    expect(cedo.ok ? '' : cedo.message).toContain('Publicar página');

    await withTenant(tenantId, async (tx) => {
      await tx.activity.create({
        data: { tenantId, eventId, slug: `abertura-${RUN}`, title: 'Abertura', startsAt: days(30), endsAt: new Date(days(30).getTime() + 3_600_000) },
      });
      await tx.eventPage.create({ data: { tenantId, eventId, slug: 'inicial', title: 'Página', isHome: true, isPublished: true } });
    });

    /** Dois cliques ao mesmo tempo: um abre, o outro ouve que já estava aberto. */
    const [a, b] = await Promise.all([
      openEventRegistrationFromGuide({ tenantId, actorId, eventId }),
      openEventRegistrationFromGuide({ tenantId, actorId, eventId }),
    ]);
    expect([a.ok, b.ok].sort()).toEqual([false, true]);
    expect((a.ok ? b : a)).toMatchObject({ ok: false, code: 'ALREADY_CHANGED' });

    const [evento, auditoria] = await withTenant(tenantId, (tx) =>
      Promise.all([
        tx.event.findUnique({ where: { id: eventId }, select: { status: true } }),
        tx.auditLog.count({ where: { entityType: 'event', entityId: eventId, action: 'UPDATE' } }),
      ]),
    );
    expect(evento?.status).toBe('REGISTRATION_OPEN');
    expect(auditoria).toBe(1);
  }, 60_000);
});

describe('o sino lê os fatos que já existem, só da própria pessoa', () => {
  let pessoa: string;
  let outra: string;
  let eventId: string;

  beforeAll(async () => {
    pessoa = await createUser('participante');
    outra = await createUser('vizinha');
    eventId = await createEvent('sino', { status: 'REGISTRATION_OPEN' });

    await withTenant(tenantId, async (tx) => {
      const carta = await tx.cardTemplate.create({
        data: { tenantId, slug: `pioneira-${RUN}`, name: 'Pioneira', rarity: 'RARE', trigger: 'CHECKIN' },
      });
      await tx.userCard.create({ data: { tenantId, userId: pessoa, cardTemplateId: carta.id, source: 'CHECKIN', eventId } });
      await tx.userCard.create({ data: { tenantId, userId: outra, cardTemplateId: carta.id, source: 'CHECKIN', eventId } });

      await tx.certificate.create({
        data: {
          tenantId, eventId, userId: pessoa, kind: 'ATTENDANCE', validationCode: `F176-${RUN}`,
          title: 'Certificado de participação', recipientName: 'Participante', bodyText: '…',
          status: 'ISSUED', issuedAt: new Date(),
        },
      });
      /** Revogado não é notícia: a tela de certificados não o mostraria. */
      await tx.certificate.create({
        data: {
          tenantId, eventId, userId: pessoa, kind: 'SPEAKER', validationCode: `F176R-${RUN}`,
          title: 'Revogado', recipientName: 'Participante', bodyText: '…',
          status: 'REVOKED', issuedAt: new Date(), revokedAt: new Date(),
        },
      });

      await tx.submission.create({
        data: {
          tenantId, eventId, protocol: `F176-${RUN}`, title: 'Meu artigo', abstract: '…', submittedById: pessoa,
          status: 'ACCEPTED', decisionAt: new Date(),
        },
      });

      await tx.participantMessage.createMany({
        data: [
          { tenantId, userId: pessoa, eventId, subject: 'Você saiu da lista de espera', body: '…', dedupeKey: `waitlist-promoted-${RUN}` },
          { tenantId, userId: outra, eventId, subject: 'Recado da vizinha', body: '…', dedupeKey: `recado-vizinha-${RUN}` },
        ],
      });
      /** A resposta da própria pessoa não toca o sino dela. */
      const raiz = await tx.participantMessage.findFirstOrThrow({ where: { dedupeKey: `waitlist-promoted-${RUN}` } });
      await tx.participantMessage.create({
        data: { tenantId, userId: pessoa, subject: 'Re', body: 'obrigada', dedupeKey: `reply-${RUN}`, direction: 'INBOUND', parentId: raiz.id },
      });
    });
  });

  it('quatro fontes, cada uma com o seu destino — e nada da vizinha, da resposta ou do revogado', async () => {
    const feed = await readNotificationFeed({ tenantId, userId: pessoa });
    expect(feed.ok).toBe(true);
    if (!feed.ok) return;

    const porTipo = Object.fromEntries(feed.items.map((item) => [item.kind, item]));
    expect(Object.keys(porTipo).sort()).toEqual(['CARD', 'CERTIFICATE', 'DECISION', 'WAITLIST']);
    expect(feed.items).toHaveLength(4);
    expect(porTipo.CARD).toMatchObject({ title: 'Você ganhou a carta Pioneira', path: `/cartas/pioneira-${RUN}` });
    expect(porTipo.CERTIFICATE).toMatchObject({ path: '/certificados' });
    expect(porTipo.DECISION).toMatchObject({ title: 'Trabalho aceito', detail: 'Meu artigo' });
    expect(porTipo.WAITLIST).toMatchObject({ path: '/minhas-mensagens' });
    expect(feed.newCount).toBe(4);
  }, 60_000);

  it('abrir o sino zera as novas; o fato seguinte volta a contar; o relógio nunca volta', async () => {
    const marcado = await markNotificationsSeen({ tenantId, userId: pessoa });
    expect(marcado).toEqual({ ok: true, marked: true });

    const depois = await readNotificationFeed({ tenantId, userId: pessoa });
    expect(depois.ok && depois.newCount).toBe(0);
    expect(depois.ok && depois.items.every((item) => !item.isNew)).toBe(true);

    /** Uma aba atrasada, com um relógio anterior, não faz as notícias velhas voltarem. */
    const atrasada = await markNotificationsSeen({ tenantId, userId: pessoa, now: new Date(Date.now() - 3_600_000) });
    expect(atrasada).toEqual({ ok: true, marked: false });

    await new Promise((resolve) => setTimeout(resolve, 20));
    await withTenant(tenantId, (tx) =>
      tx.participantMessage.create({
        data: { tenantId, userId: pessoa, eventId, subject: 'Recado novo', body: '…', dedupeKey: `recado-novo-${RUN}` },
      }),
    );

    const novo = await readNotificationFeed({ tenantId, userId: pessoa });
    expect(novo.ok && novo.newCount).toBe(1);
    expect(novo.ok && novo.items[0]).toMatchObject({ kind: 'MESSAGE', title: 'Recado novo', isNew: true });
  }, 60_000);

  it('quem não tem vínculo não tem o que marcar — e nada quebra', async () => {
    const semVinculo = await createUser('sem-vinculo', false);
    expect(await markNotificationsSeen({ tenantId, userId: semVinculo })).toEqual({ ok: true, marked: false });
    const feed = await readNotificationFeed({ tenantId, userId: semVinculo });
    expect(feed).toMatchObject({ ok: true, newCount: 0, items: [] });
  }, 60_000);
});
