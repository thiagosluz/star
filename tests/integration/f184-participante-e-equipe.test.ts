/**
 * FASE 184 — P1 do participante, da equipe e do convidado, contra o banco real
 * (RLS + FORCE, role de runtime).
 *
 *  • o convidado pede o convite de novo: só o do PRÓPRIO endereço, com intervalo de
 *    dez minutos e o link anterior deixando de valer (ADR-652);
 *  • quem foi suspenso aparece pelo nome da instituição, não como "sem vínculo";
 *  • o formulário de certificado só oferece eventos com vínculo da pessoa (ADR-656);
 *  • o consentimento da inscrição do evento é reaproveitado só no MESMO termo (ADR-658).
 */
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { adminPrisma } from '../../src/lib/db/admin-client';
import { withTenant } from '../../src/lib/db/tenant-client';
import { loadSuspendedTenantNames } from '../../src/lib/auth/session';
import { resendOwnInvitation } from '../../src/lib/communication/invitation-service';
import { listRequestableCertificates } from '../../src/lib/certificates/certificate-requestable-service';
import { findEventConsent } from '../../src/lib/events/registration-read-service';
import { REGISTRATION_CONSENT_VERSION } from '../../src/domain/events/registration-consent-rules';

const RUN = randomUUID().slice(0, 8);
let tenantId: string;
let suspendedTenantId: string;
let inviterId: string;
let participantId: string;
let strangerId: string;
let eventId: string;
let eventSlug: string;
let otherEventId: string;

const days = (n: number) => new Date(Date.now() + n * 86_400_000);

async function createUser(label: string) {
  const id = randomUUID();
  await adminPrisma.user.create({ data: { id, name: label, email: `f184.${label}.${RUN}@exemplo.test` } });
  return id;
}

/** `ALL_REGISTERED`: a inscrição basta, sem presença medida — o caso em que há o que emitir. */
async function createEvent(slug: string, start: number) {
  const id = randomUUID();
  await withTenant(tenantId, (tx) =>
    tx.event.create({
      data: {
        id,
        tenantId,
        slug: `${slug}-${RUN}`,
        title: `Evento ${slug} ${RUN}`,
        status: 'PUBLISHED',
        modality: 'IN_PERSON',
        timezone: 'America/Bahia',
        startsAt: days(start),
        endsAt: days(start + 1),
        confirmedCount: 0,
        settings: { certificatePolicy: { mode: 'ALL_REGISTERED', defaultWorkloadMinutes: 240 } },
      },
    }),
  );
  return id;
}

beforeAll(async () => {
  tenantId = randomUUID();
  suspendedTenantId = randomUUID();
  for (const [id, slug, name] of [
    [tenantId, `f184-${RUN}`, `Instituição F184 ${RUN}`],
    [suspendedTenantId, `f184s-${RUN}`, `Instituição Suspensa F184 ${RUN}`],
  ] as const) {
    await adminPrisma.tenant.create({
      data: { id, slug, name, status: 'ACTIVE', plan: 'PROFESSIONAL', timezone: 'America/Bahia', isPublic: false },
    });
  }

  inviterId = await createUser('convidante');
  participantId = await createUser('participante');
  strangerId = await createUser('estranho');

  await withTenant(tenantId, (tx) =>
    tx.userTenantProfile.createMany({
      data: [
        { tenantId, userId: inviterId, status: 'ACTIVE', kind: 'MEMBER' },
        { tenantId, userId: participantId, status: 'ACTIVE', kind: 'PARTICIPANT' },
        { tenantId, userId: strangerId, status: 'ACTIVE', kind: 'PARTICIPANT' },
      ],
    }),
  );
  await withTenant(suspendedTenantId, (tx) =>
    tx.userTenantProfile.create({
      data: { tenantId: suspendedTenantId, userId: participantId, status: 'SUSPENDED', kind: 'PARTICIPANT' },
    }),
  );

  eventId = await createEvent('inscrito', -3);
  eventSlug = `inscrito-${RUN}`;
  otherEventId = await createEvent('alheio', -3);

  await withTenant(tenantId, (tx) =>
    tx.registration.create({
      data: {
        tenantId,
        eventId,
        userId: participantId,
        status: 'CONFIRMED',
        confirmedAt: days(-5),
        consentData: true,
        consentImage: true,
        consentAt: days(-5),
        consentVersion: REGISTRATION_CONSENT_VERSION,
      },
    }),
  );
});

afterAll(async () => {
  await adminPrisma.tenant.deleteMany({ where: { id: { in: [tenantId, suspendedTenantId] } } });
  await adminPrisma.user.deleteMany({ where: { id: { in: [inviterId, participantId, strangerId] } } });
  await adminPrisma.$disconnect();
});

describe('o convidado pede o convite de novo (ADR-652)', () => {
  const email = () => `f184.convidada.${RUN}@exemplo.test`;

  async function createInvitation(lastSentAt: Date) {
    return withTenant(tenantId, (tx) =>
      tx.tenantInvitation.create({
        data: {
          tenantId,
          email: email(),
          role: 'REVIEWER',
          status: 'PENDING',
          tokenHash: 'a'.repeat(64),
          expiresAt: days(7),
          invitedById: inviterId,
          sendCount: 1,
          lastSentAt,
        },
        select: { id: true },
      }),
    );
  }

  it('sem convite em aberto para o endereço, a resposta diz isso', async () => {
    const result = await resendOwnInvitation({ tenantId, userId: strangerId, email: `ninguem.${RUN}@exemplo.test` });
    expect(result).toMatchObject({ ok: false, code: 'NOT_FOUND' });
  });

  it('logo depois do envio, recusa e diz quantos minutos faltam', async () => {
    const convite = await createInvitation(new Date(Date.now() - 60_000));
    const result = await resendOwnInvitation({ tenantId, userId: strangerId, email: email() });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe('REFUSED');
      expect(result.message).toMatch(/9 min/);
    }
    await withTenant(tenantId, (tx) => tx.tenantInvitation.delete({ where: { id: convite.id } }));
  });

  it('passado o intervalo, reemite: o convite anterior deixa de valer e quem convidou continua o mesmo', async () => {
    const convite = await createInvitation(new Date(Date.now() - 20 * 60_000));
    const result = await resendOwnInvitation({ tenantId, userId: strangerId, email: email().toUpperCase() });
    expect(result).toEqual({ ok: true, email: email() });

    const linhas = await withTenant(tenantId, (tx) =>
      tx.tenantInvitation.findMany({
        where: { email: email() },
        select: { id: true, status: true, invitedById: true, tokenHash: true },
      }),
    );
    const pendentes = linhas.filter((linha) => linha.status === 'PENDING');
    expect(pendentes).toHaveLength(1);
    expect(pendentes[0]?.tokenHash).not.toBe('a'.repeat(64));
    expect(pendentes[0]?.invitedById).toBe(inviterId);
    expect(linhas.find((linha) => linha.id === convite.id)?.status ?? 'removido').not.toBe('PENDING');
  });
});

describe('quem foi suspenso aparece pelo nome (ADR-652)', () => {
  it('devolve a instituição suspensa e não a ativa', async () => {
    const nomes = await loadSuspendedTenantNames(participantId);
    expect(nomes).toContain(`Instituição Suspensa F184 ${RUN}`);
    expect(nomes).not.toContain(`Instituição F184 ${RUN}`);
    expect(await loadSuspendedTenantNames(strangerId)).toEqual([]);
  });
});

describe('o formulário de certificado só oferece o que a pessoa tem (ADR-656)', () => {
  it('sem vínculo com evento algum, nada a emitir', async () => {
    expect(await listRequestableCertificates({ tenantId, userId: strangerId })).toEqual([]);
  });

  it('com inscrição, só o evento dela aparece — o evento alheio, nunca', async () => {
    const itens = await listRequestableCertificates({ tenantId, userId: participantId });
    expect(itens.length).toBeGreaterThan(0);
    expect(itens.every((item) => item.eventId === eventId)).toBe(true);
    expect(itens.some((item) => item.eventId === otherEventId)).toBe(false);
    expect(itens.map((item) => item.kind)).not.toContain('MERIT');
    expect(itens.map((item) => item.kind)).not.toContain('ORGANIZER');
  });
});

describe('o consentimento é pedido uma vez (ADR-658)', () => {
  it('a inscrição no evento, no mesmo termo, vale para a atividade — com a escolha de imagem', async () => {
    const consent = await findEventConsent({
      tenantId,
      userId: participantId,
      eventSlug,
      consentVersion: REGISTRATION_CONSENT_VERSION,
    });
    expect(consent).toEqual({ consentImage: true });
  });

  it('termo novo pergunta de novo; quem não se inscreveu no evento também', async () => {
    expect(
      await findEventConsent({ tenantId, userId: participantId, eventSlug, consentVersion: '2099.01-v9' }),
    ).toBeNull();
    expect(
      await findEventConsent({ tenantId, userId: strangerId, eventSlug, consentVersion: REGISTRATION_CONSENT_VERSION }),
    ).toBeNull();
  });
});
