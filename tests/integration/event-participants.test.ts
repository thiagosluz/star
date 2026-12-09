/**
 * Testes de INTEGRAÇÃO — Participantes de UM evento e liberação excepcional auditada
 *
 * Roda contra PostgreSQL + RLS reais:
 *   • listEventParticipants: isolamento multi-tenant, evento DRAFT, mascaramento LGPD,
 *     frequência, atividades opcionais, detecção de duplicados e filtros;
 *   • requestCertificate com manualOverride: recusa motivo curto e grava trilha em audit_logs.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { adminPrisma } from '../../src/lib/db/admin-client';
import { withTenant } from '../../src/lib/db/tenant-client';
import { listEventParticipants } from '../../src/lib/events/event-participants-service';
import { getEventAreaCounts } from '../../src/lib/events/event-area-counts';
import { getAdminEvent } from '../../src/lib/admin/catalog-service';
import { requestCertificate } from '../../src/lib/certificates/certificate-service';

const RUN = randomUUID().slice(0, 8);
const TENANT_ID = randomUUID();
const OTHER_TENANT_ID = randomUUID();
const EVENT_ID = randomUUID();
const ACTIVITY_OPT_ID = randomUUID();
const ACTIVITY_OPEN_ID = randomUUID();

const ADMIN_ID = randomUUID();
const USER_PRESENT_ID = randomUUID();
const USER_ABSENT_ID = randomUUID();
const USER_DUP_ID = randomUUID();
const USER_ACTIVITY_ONLY_ID = randomUUID();
const USER_ACTIVITY_CANCELED_ID = randomUUID();

beforeAll(async () => {
  await adminPrisma.tenant.createMany({
    data: [
      { id: TENANT_ID, name: `UFBA Teste EP ${RUN}`, slug: `ep-int-${RUN}` },
      { id: OTHER_TENANT_ID, name: `Outra Inst EP ${RUN}`, slug: `ep-other-${RUN}` },
    ],
  });

  await adminPrisma.user.createMany({
    data: [
      { id: ADMIN_ID, name: 'Organizador Teste', email: `ep.org.${RUN}@exemplo.test`, emailVerified: true },
      { id: USER_PRESENT_ID, name: 'Maria Clara Souza', email: `ep.maria.${RUN}@exemplo.test`, emailVerified: true },
      { id: USER_ABSENT_ID, name: 'Pedro Henrique Lima', email: `ep.pedro.${RUN}@exemplo.test`, emailVerified: true },
      { id: USER_DUP_ID, name: 'maría clara souza', email: `ep.maria2.${RUN}@exemplo.test`, emailVerified: true },
      { id: USER_ACTIVITY_ONLY_ID, name: 'Lucas Só Atividade', email: `ep.lucas.${RUN}@exemplo.test`, emailVerified: true },
      { id: USER_ACTIVITY_CANCELED_ID, name: 'Renata Cancelada Ativ', email: `ep.renata.${RUN}@exemplo.test`, emailVerified: true },
    ],
  });

  await withTenant(TENANT_ID, async (tx) => {
    await tx.event.create({
      data: {
        id: EVENT_ID,
        tenantId: TENANT_ID,
        slug: `evento-rascunho-ep-${RUN}`,
        title: `Evento Rascunho Participantes ${RUN}`,
        status: 'DRAFT',
        startsAt: new Date('2026-11-10T12:00:00.000Z'),
        endsAt: new Date('2026-11-10T20:00:00.000Z'),
        timezone: 'America/Bahia',
        confirmedCount: 99, // Contador propositalmente defasado: serviços devem priorizar linhas reais
        settings: {
          registrationForm: [
            {
              key: 'curso',
              label: 'Curso',
              type: 'SHORT_TEXT',
              required: false,
            },
          ],
          certificatePolicy: {
            mode: 'FREQUENCY',
            minRatio: 0.75,
          },
        },
      },
    });

    await tx.activity.createMany({
      data: [
        {
          id: ACTIVITY_OPT_ID,
          tenantId: TENANT_ID,
          eventId: EVENT_ID,
          slug: `oficina-opt-${RUN}`,
          title: 'Oficina Prática de Next',
          type: 'WORKSHOP',
          status: 'SCHEDULED',
          startsAt: new Date('2026-11-10T14:00:00.000Z'),
          endsAt: new Date('2026-11-10T16:00:00.000Z'),
          workloadMinutes: 120,
          requiresRegistration: true,
        },
        {
          id: ACTIVITY_OPEN_ID,
          tenantId: TENANT_ID,
          eventId: EVENT_ID,
          slug: `palestra-aberta-${RUN}`,
          title: 'Palestra de Abertura',
          type: 'LECTURE',
          status: 'SCHEDULED',
          startsAt: new Date('2026-11-10T12:00:00.000Z'),
          endsAt: new Date('2026-11-10T14:00:00.000Z'),
          workloadMinutes: 120,
          requiresRegistration: false,
        },
      ],
    });

    const regPresentId = randomUUID();
    const regPresentOptId = randomUUID();
    const regAbsentId = randomUUID();
    const regDupId = randomUUID();

    await tx.registration.createMany({
      data: [
        {
          id: regPresentId,
          tenantId: TENANT_ID,
          eventId: EVENT_ID,
          activityId: null,
          userId: USER_PRESENT_ID,
          status: 'ATTENDED',
          checkedInAt: new Date('2026-11-10T12:05:00.000Z'),
          formResponses: { curso: 'Computação' },
        },
        {
          id: regPresentOptId,
          tenantId: TENANT_ID,
          eventId: EVENT_ID,
          activityId: ACTIVITY_OPT_ID,
          userId: USER_PRESENT_ID,
          status: 'CONFIRMED',
          checkedInAt: new Date('2026-11-10T14:00:00.000Z'),
        },
        {
          id: regAbsentId,
          tenantId: TENANT_ID,
          eventId: EVENT_ID,
          activityId: null,
          userId: USER_ABSENT_ID,
          status: 'CONFIRMED',
          formResponses: { curso: 'Design' },
        },
        {
          id: regDupId,
          tenantId: TENANT_ID,
          eventId: EVENT_ID,
          activityId: null,
          userId: USER_DUP_ID,
          status: 'CONFIRMED',
          formResponses: { curso: 'Computação' },
        },
        {
          id: randomUUID(),
          tenantId: TENANT_ID,
          eventId: EVENT_ID,
          activityId: ACTIVITY_OPT_ID,
          userId: USER_ACTIVITY_ONLY_ID,
          status: 'CONFIRMED',
        },
        {
          id: randomUUID(),
          tenantId: TENANT_ID,
          eventId: EVENT_ID,
          activityId: ACTIVITY_OPT_ID,
          userId: USER_ACTIVITY_CANCELED_ID,
          status: 'CANCELED',
        },
      ],
    });

    await tx.eventCredential.create({
      data: {
        id: randomUUID(),
        tenantId: TENANT_ID,
        eventId: EVENT_ID,
        userId: USER_PRESENT_ID,
        code: `CR-${RUN.toUpperCase().slice(0, 4)}-0001`,
        status: 'ACTIVE',
      },
    });

    await tx.attendance.createMany({
      data: [
        {
          id: randomUUID(),
          tenantId: TENANT_ID,
          eventId: EVENT_ID,
          activityId: ACTIVITY_OPEN_ID,
          registrationId: regPresentId,
          userId: USER_PRESENT_ID,
          status: 'PRESENT',
          source: 'QR_CODE_CHECKIN',
          checkedInAt: new Date('2026-11-10T12:00:00.000Z'),
          checkedOutAt: new Date('2026-11-10T14:00:00.000Z'),
          minutesAttended: 120,
        },
        {
          id: randomUUID(),
          tenantId: TENANT_ID,
          eventId: EVENT_ID,
          activityId: ACTIVITY_OPT_ID,
          registrationId: regPresentOptId,
          userId: USER_PRESENT_ID,
          status: 'PRESENT',
          source: 'QR_CODE_CHECKIN',
          checkedInAt: new Date('2026-11-10T14:00:00.000Z'),
          checkedOutAt: new Date('2026-11-10T15:40:00.000Z'),
          minutesAttended: 100,
        },
      ],
    });
  });
});

afterAll(async () => {
  await adminPrisma.tenant.deleteMany({ where: { id: { in: [TENANT_ID, OTHER_TENANT_ID] } } });
  await adminPrisma.user.deleteMany({
    where: {
      id: {
        in: [
          ADMIN_ID,
          USER_PRESENT_ID,
          USER_ABSENT_ID,
          USER_DUP_ID,
          USER_ACTIVITY_ONLY_ID,
          USER_ACTIVITY_CANCELED_ID,
        ],
      },
    },
  });
});

describe('event-participants-service + override auditado (integração)', () => {
  it('isola o evento por tenant via RLS', async () => {
    const res = await listEventParticipants({ tenantId: OTHER_TENANT_ID, eventId: EVENT_ID });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe('NOT_FOUND');
  });

  it('lista participantes de evento DRAFT com e-mail mascarado, atividades opcionais, frequência e duplicados', async () => {
    const res = await listEventParticipants({ tenantId: TENANT_ID, eventId: EVENT_ID });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.data.totalCount).toBe(5);
    expect(res.data.activeCount).toBe(4);
    expect(res.data.statusCounts.CANCELED).toBe(1);
    expect(res.data.duplicateCount).toBe(2);
    expect(res.data.formFilterFacets.find((f) => f.key === 'curso')?.options).toEqual([
      'Computação',
      'Design',
    ]);

    const maria = res.data.rows.find((r) => r.userId === USER_PRESENT_ID);
    expect(maria).toBeDefined();
    expect(maria?.enrollmentScope).toBe('EVENT');
    expect(maria?.emailMasked).not.toContain(`ep.maria.${RUN}`);
    expect(maria?.emailMasked).toContain('@exemplo.test');
    expect(maria?.optionalActivitiesCount).toBe(1);
    expect(maria?.activities).toHaveLength(2);
    expect(maria?.frequencyPercent).toBe(92); // 220 / 240 = 91.6 -> 92%
    expect(maria?.frequencyTone).toBe('success');
    expect(maria?.badgeCode).toBe(`CR-${RUN.toUpperCase().slice(0, 4)}-0001`);
    expect(maria?.canCancel).toBe(false);
    expect(maria?.cancelBlockReason).toContain('frequência registrada');
    expect(maria?.certificateStatus).toBe('ELIGIBLE');
    expect(maria?.isPotentialDuplicate).toBe(true);
    expect(maria?.formAnswers).toEqual([{ key: 'curso', label: 'Curso', value: 'Computação' }]);

    const lucas = res.data.rows.find((r) => r.userId === USER_ACTIVITY_ONLY_ID);
    expect(lucas?.enrollmentScope).toBe('ACTIVITY_ONLY');
    expect(lucas?.status).toBe('CONFIRMED');
    expect(lucas?.optionalActivitiesCount).toBe(1);

    const renata = res.data.rows.find((r) => r.userId === USER_ACTIVITY_CANCELED_ID);
    expect(renata?.enrollmentScope).toBe('ACTIVITY_ONLY');
    expect(renata?.status).toBe('CANCELED');
    expect(renata?.activities).toHaveLength(1);

    const pedro = res.data.rows.find((r) => r.userId === USER_ABSENT_ID);
    expect(pedro?.canCancel).toBe(true);
    expect(pedro?.certificateStatus).toBe('NOT_ELIGIBLE');
    expect(pedro?.isPotentialDuplicate).toBe(false);

    // Alinhamento exato entre lista, getEventAreaCounts e getAdminEvent (ignorando confirmedCount=99 defasado)
    const [areaCounts, adminEvent] = await Promise.all([
      getEventAreaCounts({ tenantId: TENANT_ID, eventId: EVENT_ID }),
      getAdminEvent(TENANT_ID, EVENT_ID),
    ]);
    expect(areaCounts.ok).toBe(true);
    if (areaCounts.ok) {
      expect(areaCounts.counts.registrations).toBe(res.data.activeCount);
      expect(areaCounts.overview.confirmedRegistrations).toBe(res.data.activeCount);
    }
    expect(adminEvent?.registrationCount).toBe(res.data.activeCount);
  });

  it('filtra por status, duplicados e resposta de formulário dinâmico', async () => {
    const byForm = await listEventParticipants({
      tenantId: TENANT_ID,
      eventId: EVENT_ID,
      formFilters: { curso: 'Design' },
    });
    expect(byForm.ok).toBe(true);
    if (byForm.ok) {
      expect(byForm.data.rows.map((r) => r.userId)).toEqual([USER_ABSENT_ID]);
    }

    const byDup = await listEventParticipants({
      tenantId: TENANT_ID,
      eventId: EVENT_ID,
      onlyDuplicates: true,
    });
    expect(byDup.ok).toBe(true);
    if (byDup.ok) {
      expect(byDup.data.filteredCount).toBe(2);
    }
  });

  it('recusa justificativa curta e emite + audita liberação excepcional manual de certificado', async () => {
    const shortRes = await requestCertificate({
      tenantId: TENANT_ID,
      eventId: EVENT_ID,
      userId: USER_ABSENT_ID,
      kind: 'PARTICIPATION',
      actorId: ADMIN_ID,
      manualOverride: { actorId: ADMIN_ID, reason: 'ok' },
    });
    expect(shortRes.ok).toBe(false);
    if (!shortRes.ok) expect(shortRes.code).toBe('INVALID_INPUT');

    const okRes = await requestCertificate({
      tenantId: TENANT_ID,
      eventId: EVENT_ID,
      userId: USER_ABSENT_ID,
      kind: 'PARTICIPATION',
      actorId: ADMIN_ID,
      manualOverride: {
        actorId: ADMIN_ID,
        reason: 'Presença validada em ata assinada da coordenação.',
      },
    });
    expect(okRes.ok).toBe(true);
    if (!okRes.ok) return;

    const audit = await withTenant(TENANT_ID, (tx) =>
      tx.auditLog.findFirst({
        where: {
          tenantId: TENANT_ID,
          entityType: 'Certificate',
          entityId: okRes.certificateId,
          action: 'CREATE',
        },
        select: { userId: true, changes: true },
      }),
    );

    expect(audit).not.toBeNull();
    expect(audit?.userId).toBe(ADMIN_ID);
    expect(JSON.stringify(audit?.changes)).toContain('manualCertificateOverride');
    expect(JSON.stringify(audit?.changes)).toContain('Presença validada em ata assinada da coordenação.');
  });
});
