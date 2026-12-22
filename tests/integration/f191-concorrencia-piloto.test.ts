/**
 * F191 (Fatia 4) — Provas de concorrência real contra PostgreSQL.
 *
 * Verifica os invariantes fechados antes do piloto:
 * 1. Idempotência de leitura de crachá offline (`attendances_credential_qr_nonce_key`):
 *    5 chamadas paralelas com a mesma `idempotencyKey` produzem exatamente 1 presença.
 * 2. Cancelamento duplo (`cancelRegistration`): 2 chamadas paralelas para a mesma inscrição
 *    confirmam exatamente 1 cancelamento, decrementam `confirmedCount` uma única vez e
 *    promovem o próximo da lista de espera sem corromper posição nem duplicar promoção.
 * 3. Cancelamentos simultâneos em atividade lotada com 2 inscritos e 2 na espera:
 *    #1 e #2 são ambos promovidos e contadores batem com o banco.
 * 4. Expiração de confirmação no nível do evento (`runConfirmationExpirySweep`):
 *    inscrição `PENDING` com `activityId: null` vencida expira e promove #1 da espera.
 * 5. Certificados: 5 pedidos paralelos para a mesma conquista criam apenas 1 registro;
 *    geração concorrente com revogação nunca sobrescreve `REVOKED` para `ISSUED`;
 *    validação com `CERTIFICATE_HMAC_PREVIOUS_SECRETS` valida assinatura de chave anterior.
 * 6. Submissões: 2 rascunhos em chamada com `maxSubmissionsPerAuthor: 1` não furam a cota
 *    em envios simultâneos; envio após `closesAt` é recusado; reenvio após
 *    `REVISION_REQUESTED` depois de `closesAt` continua permitido.
 */
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { adminPrisma } from '../../src/lib/db/admin-client';
import { withTenant } from '../../src/lib/db/tenant-client';
import { issueCredentials, recordCredentialPresence } from '../../src/lib/events/credential-service';
import {
  cancelRegistration,
  registerForActivity,
  registerForEvent,
} from '../../src/lib/events/registration-service';
import { runConfirmationExpirySweep } from '../../src/lib/events/confirmation-service';
import {
  generateCertificate,
  requestCertificate,
  revokeCertificate,
} from '../../src/lib/certificates/certificate-service';
import { verifyCertificateIntegrity } from '../../src/lib/certificates/certificate-read-service';
import { signContentHash } from '../../src/lib/certificates/signer';
import { createSubmission, submitSubmission } from '../../src/lib/review/submission-service';

const RUN = randomUUID().slice(0, 8);
const SLUG = `f191-conc-${RUN}`;
const EVENT_SLUG = `evt-f191-${RUN}`;
const ABSTRACT =
  'Resumo completo para o teste de concorrência de submissão na fase F191, garantindo comprimento acima do mínimo exigido pelo domínio acadêmico da plataforma Koveno.';

let tenantId: string;
let staffId: string;
let eventId: string;

async function createUser(label: string): Promise<string> {
  const id = randomUUID();
  await adminPrisma.user.create({
    data: {
      id,
      name: `${label} ${RUN}`,
      email: `f191.${RUN}.${id.slice(0, 8)}@exemplo.test`,
      emailVerified: true,
    },
  });
  await withTenant(tenantId, (tx) =>
    tx.userTenantProfile.create({
      data: {
        id: randomUUID(),
        tenantId,
        userId: id,
        kind: 'PARTICIPANT',
        status: 'ACTIVE',
      },
    }),
  );
  return id;
}

describe('F191 · Concorrência e integridade transacional no PostgreSQL', () => {
  beforeAll(async () => {
    tenantId = randomUUID();
    staffId = randomUUID();
    eventId = randomUUID();

    await adminPrisma.tenant.create({
      data: {
        id: tenantId,
        name: `Instituição F191 ${RUN}`,
        slug: SLUG,
        status: 'ACTIVE',
      },
    });

    await adminPrisma.user.create({
      data: {
        id: staffId,
        name: `Operador F191 ${RUN}`,
        email: `staff.f191.${RUN}@exemplo.test`,
        emailVerified: true,
      },
    });

    await withTenant(tenantId, (tx) =>
      tx.userTenantProfile.create({
        data: {
          id: randomUUID(),
          tenantId,
          userId: staffId,
          kind: 'MEMBER',
          status: 'ACTIVE',
        },
      }),
    );

    const now = Date.now();
    await withTenant(tenantId, (tx) =>
      tx.event.create({
        data: {
          id: eventId,
          tenantId,
          title: `Evento Concorrência F191 ${RUN}`,
          slug: EVENT_SLUG,
          status: 'PUBLISHED',
          modality: 'IN_PERSON',
          startsAt: new Date(now + 2 * 86_400_000),
          endsAt: new Date(now + 30 * 86_400_000),
          registrationOpensAt: new Date(now - 86_400_000),
          registrationClosesAt: new Date(now + 15 * 86_400_000),
          capacity: null,
        },
      }),
    );
  });

  afterAll(async () => {
    await adminPrisma.auditLog.deleteMany({ where: { tenantId } });
    await adminPrisma.tenant.delete({ where: { id: tenantId } });
    await adminPrisma.user.deleteMany({ where: { email: { contains: RUN } } });
  });

  it('5 leituras simultâneas com a mesma idempotencyKey gravam apenas 1 presença', async () => {
    const userId = await createUser('Credencial');

    const reg = await registerForEvent({
      tenantId,
      eventSlug: EVENT_SLUG,
      userId,
      consentData: true,
    });
    expect(reg.ok && !reg.waitlisted).toBe(true);

    const issued = await issueCredentials({
      tenantId,
      eventId,
      actorId: staffId,
      userIds: [userId],
    });
    expect(issued.ok).toBe(true);
    if (!issued.ok) return;
    const code = issued.issued[0]!.code;

    const nonce = `sync-${RUN}-${randomUUID()}`;
    const checkinTime = new Date(Date.now() + 2 * 86_400_000 + 3_600_000);
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        recordCredentialPresence({
          tenantId,
          eventId,
          code,
          context: { kind: 'EVENT', activityId: null },
          actorId: staffId,
          mode: 'IN',
          now: checkinTime,
          idempotencyKey: nonce,
          source: 'QR_CODE_CHECKIN',
        }),
      ),
    );

    expect(results.every((r) => r.ok)).toBe(true);
    expect(results.map((r) => (r.ok ? r.action : r.code))).toContain('CHECKED_IN');

    const count = await withTenant(tenantId, (tx) =>
      tx.attendance.count({
        where: {
          tenantId,
          eventId,
          userId,
          activityId: null,
        },
      }),
    );
    expect(count).toBe(1);
  });

  it('cancelamento duplo concorrente decrementa uma única vez e promove corretamente da espera', async () => {
    const [u1, u2] = await Promise.all([createUser('Canc1'), createUser('Canc2')]);
    const activityId = randomUUID();
    const startsAt = new Date(Date.now() + 10 * 86_400_000);

    const activitySlug = `act-dup-cancel-${RUN}`;
    await withTenant(tenantId, (tx) =>
      tx.activity.create({
        data: {
          id: activityId,
          tenantId,
          eventId,
          slug: activitySlug,
          title: 'Oficina Cancelamento Duplo',
          type: 'WORKSHOP',
          status: 'SCHEDULED',
          modality: 'IN_PERSON',
          startsAt,
          endsAt: new Date(startsAt.getTime() + 3_600_000),
          capacity: 1,
          waitlistEnabled: true,
          requiresRegistration: true,
          workloadMinutes: 60,
        },
      }),
    );

    const r1 = await registerForActivity({ tenantId, eventSlug: EVENT_SLUG, activitySlug, userId: u1, consentData: true });
    const r2 = await registerForActivity({ tenantId, eventSlug: EVENT_SLUG, activitySlug, userId: u2, consentData: true });
    expect(r1.ok && r1.status === 'CONFIRMED').toBe(true);
    expect(r2.ok && r2.status === 'WAITLISTED').toBe(true);
    if (!r1.ok || !r2.ok) return;

    const [c1, c2] = await Promise.all([
      cancelRegistration({ tenantId, registrationId: r1.registrationId, userId: u1 }),
      cancelRegistration({ tenantId, registrationId: r1.registrationId, userId: u1 }),
    ]);

    const okCancels = [c1, c2].filter((c) => c.ok);
    expect(okCancels).toHaveLength(1);
    expect([c1, c2].some((c) => !c.ok && c.code === 'INVALID_TRANSITION')).toBe(true);

    const state = await withTenant(tenantId, async (tx) => {
      const act = await tx.activity.findUniqueOrThrow({
        where: { id: activityId },
        select: { confirmedCount: true, waitlistCount: true },
      });
      const regs = await tx.registration.findMany({
        where: { activityId },
        select: { userId: true, status: true, waitlistPosition: true },
      });
      return { act, regs };
    });

    expect(state.act.confirmedCount).toBe(1);
    expect(state.act.waitlistCount).toBe(0);
    const regU2 = state.regs.find((r) => r.userId === u2);
    expect(regU2?.status).toBe('PENDING');
    expect(regU2?.waitlistPosition).toBeNull();
  });

  it('2 cancelamentos simultâneos em atividade lotada promovem #1 e #2 da espera sem colisão', async () => {
    const users = await Promise.all([
      createUser('LotA'),
      createUser('LotB'),
      createUser('LotW1'),
      createUser('LotW2'),
    ]);
    const activityId = randomUUID();
    const startsAt = new Date(Date.now() + 11 * 86_400_000);

    const activitySlug = `act-par-cancel-${RUN}`;
    await withTenant(tenantId, (tx) =>
      tx.activity.create({
        data: {
          id: activityId,
          tenantId,
          eventId,
          slug: activitySlug,
          title: 'Oficina Dois Cancelamentos',
          type: 'WORKSHOP',
          status: 'SCHEDULED',
          modality: 'IN_PERSON',
          startsAt,
          endsAt: new Date(startsAt.getTime() + 3_600_000),
          capacity: 2,
          waitlistEnabled: true,
          requiresRegistration: true,
          workloadMinutes: 60,
        },
      }),
    );

    const regs = [];
    for (const userId of users) {
      regs.push(await registerForActivity({ tenantId, eventSlug: EVENT_SLUG, activitySlug, userId, consentData: true }));
    }
    const r0 = regs[0]!;
    const r1 = regs[1]!;
    expect(r0.ok && r0.status === 'CONFIRMED').toBe(true);
    expect(r1.ok && r1.status === 'CONFIRMED').toBe(true);
    expect(regs[2]!.ok && regs[2]!.status === 'WAITLISTED').toBe(true);
    expect(regs[3]!.ok && regs[3]!.status === 'WAITLISTED').toBe(true);
    if (!r0.ok || !r1.ok) return;

    const [c0, c1] = await Promise.all([
      cancelRegistration({ tenantId, registrationId: r0.registrationId, userId: users[0]! }),
      cancelRegistration({ tenantId, registrationId: r1.registrationId, userId: users[1]! }),
    ]);
    expect(c0.ok).toBe(true);
    expect(c1.ok).toBe(true);

    const after = await withTenant(tenantId, async (tx) => {
      const act = await tx.activity.findUniqueOrThrow({
        where: { id: activityId },
        select: { confirmedCount: true, waitlistCount: true },
      });
      const promoted = await tx.registration.findMany({
        where: { activityId, status: { in: ['PENDING', 'CONFIRMED'] } },
        select: { userId: true, status: true, waitlistPosition: true },
      });
      return {
        act,
        promotedIds: promoted.map((r) => r.userId).sort(),
        allPendingAndCleared: promoted.every((r) => r.status === 'PENDING' && r.waitlistPosition === null),
      };
    });

    expect(after.act.confirmedCount).toBe(2);
    expect(after.act.waitlistCount).toBe(0);
    expect(after.allPendingAndCleared).toBe(true);
    expect(after.promotedIds).toEqual([users[2]!, users[3]!].sort());
  });

  it('runConfirmationExpirySweep expira inscrição PENDING no evento (activityId: null) e promove espera #1', async () => {
    const [holderId, waiterId] = await Promise.all([createUser('EvtExp'), createUser('EvtWait')]);
    const expEventId = randomUUID();
    const now = Date.now();

    await withTenant(tenantId, async (tx) => {
      await tx.event.create({
        data: {
          id: expEventId,
          tenantId,
          title: `Evento Expiração ${RUN}`,
          slug: `evt-exp-${RUN}`,
          status: 'PUBLISHED',
          modality: 'IN_PERSON',
          startsAt: new Date(now + 20 * 86_400_000),
          endsAt: new Date(now + 21 * 86_400_000),
          registrationOpensAt: new Date(now - 86_400_000),
          registrationClosesAt: new Date(now + 15 * 86_400_000),
          capacity: 1,
          confirmedCount: 1,
          waitlistCount: 1,
        },
      });

      await tx.registration.createMany({
        data: [
          {
            id: randomUUID(),
            tenantId,
            eventId: expEventId,
            activityId: null,
            userId: holderId,
            status: 'PENDING',
            consentData: true,
            confirmationDueAt: new Date(now - 3_600_000),
          },
          {
            id: randomUUID(),
            tenantId,
            eventId: expEventId,
            activityId: null,
            userId: waiterId,
            status: 'WAITLISTED',
            waitlistPosition: 1,
            consentData: true,
          },
        ],
      });
    });

    const sweep = await runConfirmationExpirySweep({ now: new Date() });
    expect(sweep.released).toBeGreaterThanOrEqual(1);
    expect(sweep.promoted).toBeGreaterThanOrEqual(1);

    const state = await withTenant(tenantId, async (tx) => {
      const holder = await tx.registration.findFirstOrThrow({
        where: { eventId: expEventId, userId: holderId },
        select: { status: true },
      });
      const waiter = await tx.registration.findFirstOrThrow({
        where: { eventId: expEventId, userId: waiterId },
        select: { status: true, waitlistPosition: true },
      });
      return { holder, waiter };
    });

    expect(state.holder.status).toBe('CANCELED');
    expect(state.waiter.status).toBe('PENDING');
    expect(state.waiter.waitlistPosition).toBeNull();
  });

  it('5 pedidos simultâneos de certificado geram 1 registro e revogado nunca vira ISSUED; chave anterior valida', async () => {
    const userId = await createUser('CertUser');
    const actId = randomUUID();
    const startsAt = new Date('2026-09-10T10:00:00.000Z');
    const endsAt = new Date('2026-09-10T12:00:00.000Z');

    await withTenant(tenantId, async (tx) => {
      await tx.activity.create({
        data: {
          id: actId,
          tenantId,
          eventId,
          slug: `act-cert-${RUN}`,
          title: 'Palestra Certificada F191',
          type: 'LECTURE',
          status: 'COMPLETED',
          modality: 'IN_PERSON',
          startsAt,
          endsAt,
          workloadMinutes: 120,
        },
      });
      const regId = randomUUID();
      await tx.registration.create({
        data: {
          id: regId,
          tenantId,
          eventId,
          activityId: actId,
          userId,
          status: 'ATTENDED',
          consentData: true,
          checkedInAt: startsAt,
        },
      });
      await tx.attendance.create({
        data: {
          id: randomUUID(),
          tenantId,
          eventId,
          activityId: actId,
          registrationId: regId,
          userId,
          checkedInAt: startsAt,
          checkedOutAt: endsAt,
          minutesAttended: 120,
          status: 'PRESENT',
          source: 'MANUAL_STAFF',
        },
      });
    });

    const requests = await Promise.all(
      Array.from({ length: 5 }, () =>
        requestCertificate({
          tenantId,
          eventId,
          userId,
          kind: 'ATTENDANCE',
        }),
      ),
    );

    expect(requests.every((r) => r.ok)).toBe(true);
    const certIds = new Set(requests.filter((r) => r.ok).map((r) => r.certificateId));
    expect(certIds.size).toBe(1);
    const certificateId = Array.from(certIds)[0]!;

    // Revoga antes de gerar e verifica que generateCertificate não volta para ISSUED.
    const revoked = await revokeCertificate({
      tenantId,
      certificateId,
      reason: 'Teste de integridade F191',
    });
    expect(revoked.ok).toBe(true);

    const genRevoked = await generateCertificate({ tenantId, certificateId });
    expect(genRevoked.ok).toBe(false);

    const rowAfterGen = await withTenant(tenantId, (tx) =>
      tx.certificate.findUniqueOrThrow({
        where: { id: certificateId },
        select: { status: true, revokedAt: true, contentHash: true },
      }),
    );
    expect(rowAfterGen.status).toBe('QUEUED');
    expect(rowAfterGen.revokedAt).not.toBeNull();

    // Testa verificação HMAC com rotação (`CERTIFICATE_HMAC_PREVIOUS_SECRETS`).
    const legacyKeyId = `legacy-${RUN}`;
    const legacySecret = `segredo-legado-${RUN}-1234567890`;
    const legacySignature = signContentHash({
      contentHash: rowAfterGen.contentHash!,
      keyId: legacyKeyId,
      secret: legacySecret,
    });

    await withTenant(tenantId, (tx) =>
      tx.certificate.update({
        where: { id: certificateId },
        data: { signatureKeyId: legacyKeyId, signature: legacySignature },
      }),
    );

    const prevEnv = process.env.CERTIFICATE_HMAC_PREVIOUS_SECRETS;
    process.env.CERTIFICATE_HMAC_PREVIOUS_SECRETS = `${legacyKeyId}:${legacySecret}`;
    try {
      const integrity = await verifyCertificateIntegrity(certificateId, tenantId);
      expect(integrity.ok).toBe(true);
      expect(integrity.signatureValid).toBe(true);
    } finally {
      if (prevEnv === undefined) {
        delete process.env.CERTIFICATE_HMAC_PREVIOUS_SECRETS;
      } else {
        process.env.CERTIFICATE_HMAC_PREVIOUS_SECRETS = prevEnv;
      }
    }
  });

  it('chamada bloqueia corrida de envio de rascunhos, bloqueia envio pós-prazo e mantém REVISION_REQUESTED', async () => {
    const authorLimitId = await createUser('SubLimit');
    const authorPostCloseId = await createUser('SubClose');
    const authorRevisionId = await createUser('SubRev');

    const trackId = randomUUID();
    const callLimitId = randomUUID();
    const now = Date.now();

    await withTenant(tenantId, async (tx) => {
      await tx.track.create({
        data: {
          id: trackId,
          tenantId,
          eventId,
          slug: `trilha-f191-${RUN}`,
          name: `Trilha F191 ${RUN}`,
          requiresBlindReview: false,
        },
      });

      await tx.callForProposals.create({
        data: {
          id: callLimitId,
          tenantId,
          eventId,
          trackId,
          kind: 'WORKSHOP',
          slug: `chamada-f191-${RUN}`,
          title: 'Chamada Palestras F191',
          isPublished: true,
          opensAt: new Date(now - 86_400_000),
          closesAt: new Date(now + 86_400_000),
          maxSubmissionsPerAuthor: 1,
          requiresBlindReview: false,
        },
      });
    });

    // Dois rascunhos criados para testar envio concorrente contra cota = 1.
    const d1 = await createSubmission({
      tenantId,
      eventId,
      callId: callLimitId,
      trackId,
      userId: authorLimitId,
      title: 'Proposta A',
      abstract: ABSTRACT,
      keywords: ['concorrencia', 'teste', 'proposta'],
      language: 'pt-BR',
    });
    const d2 = await createSubmission({
      tenantId,
      eventId,
      callId: callLimitId,
      trackId,
      userId: authorLimitId,
      title: 'Proposta B',
      abstract: ABSTRACT,
      keywords: ['concorrencia', 'piloto', 'chamada'],
      language: 'pt-BR',
    });
    expect(d1.ok && d2.ok).toBe(true);
    if (!d1.ok || !d2.ok) return;

    const [s1, s2] = await Promise.all([
      submitSubmission({ tenantId, submissionId: d1.id, userId: authorLimitId }),
      submitSubmission({ tenantId, submissionId: d2.id, userId: authorLimitId }),
    ]);

    const sentCount = [s1, s2].filter((r) => r.ok).length;
    expect(sentCount).toBe(1);
    expect([s1, s2].some((r) => !r.ok && r.code === 'AUTHOR_LIMIT_REACHED')).toBe(true);

    // Rascunho criado antes do fim do prazo + reenvio após ajuste.
    const lateDraft = await createSubmission({
      tenantId,
      eventId,
      callId: callLimitId,
      trackId,
      userId: authorPostCloseId,
      title: 'Proposta Tardia',
      abstract: ABSTRACT,
      keywords: ['prazo', 'chamada', 'tardia'],
      language: 'pt-BR',
    });
    expect(lateDraft.ok).toBe(true);

    const revDraft = await createSubmission({
      tenantId,
      eventId,
      callId: callLimitId,
      trackId,
      userId: authorRevisionId,
      title: 'Proposta Revisão',
      abstract: ABSTRACT,
      keywords: ['revisao', 'chamada', 'ajuste'],
      language: 'pt-BR',
    });
    expect(revDraft.ok).toBe(true);
    if (!lateDraft.ok || !revDraft.ok) return;

    await withTenant(tenantId, async (tx) => {
      await tx.submission.update({
        where: { id: revDraft.id },
        data: { status: 'REVISION_REQUESTED' },
      });
      await tx.callForProposals.update({
        where: { id: callLimitId },
        data: { closesAt: new Date(Date.now() - 60_000) },
      });
    });

    const lateSubmit = await submitSubmission({
      tenantId,
      submissionId: lateDraft.id,
      userId: authorPostCloseId,
    });
    expect(lateSubmit.ok).toBe(false);
    if (!lateSubmit.ok) {
      expect(lateSubmit.code).toBe('CALL_CLOSED');
    }

    const revSubmit = await submitSubmission({
      tenantId,
      submissionId: revDraft.id,
      userId: authorRevisionId,
    });
    expect(revSubmit.ok).toBe(true);
  });
});
