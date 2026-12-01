/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  FASE 149 (ADR-548) — Política Flexível de Presença e Gráfico de Contemplados
 *
 *  Valida as novas regras de domínio:
 *    1. `readCertificatePolicy`: `mode` (`FREQUENCY` | `ALL_REGISTERED`),
 *       `requireCheckOut` (`true` | `false`), `aggregateBy` (`ACTIVITY` | `EVENT`),
 *       `defaultWorkloadMinutes` (`15..6000`);
 *    2. `aggregateAttendanceByActivity`: com `requireCheckOut: false`, check-in
 *       sem check-out credita a carga declarada da atividade;
 *    3. `computeWorkload`: com `aggregateBy: 'EVENT'`, soma todas as atividades
 *       contra a carga total declarada;
 *    4. `evaluateEligibility`: com `mode: 'ALL_REGISTERED'`, contempla inscritos
 *       confirmados usando `defaultWorkloadMinutes` (sem certificar quem não está
 *       inscrito nem papéis específicos como SPEAKER/AUTHOR);
 *    5. `computeContemplatedPreviewSummary`: porcentagens e alturas seguras,
 *       incluindo denominador zero (`null`, nunca `0 %` inventado).
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { describe, expect, it } from 'vitest';

import {
  CERTIFICATE_POLICY_LIMITS,
  policyDefaults,
  readCertificatePolicy,
  type CertificatePolicy,
} from '../../src/domain/certificates/certificate-policy-rules';
import {
  aggregateAttendanceByActivity,
  type AttendanceAggregateRow,
} from '../../src/domain/certificates/attendance-aggregate';
import {
  computeWorkload,
  evaluateEligibility,
  type AttendanceRecord,
  type EligibilityFacts,
} from '../../src/domain/certificates/certificate-rules';
import { computeContemplatedPreviewSummary } from '../../src/domain/certificates/certificate-preview-rules';

function policy(overrides: Partial<CertificatePolicy> = {}): CertificatePolicy {
  return { ...policyDefaults(), ...overrides };
}

function record(overrides: Partial<AttendanceRecord> = {}): AttendanceRecord {
  return {
    activityId: 'atv-1',
    activityTitle: 'Oficina 1',
    activityType: 'WORKSHOP',
    workloadMinutes: 60,
    minutesAttended: 60,
    ...overrides,
  };
}

function facts(overrides: Partial<EligibilityFacts> = {}): Omit<EligibilityFacts, 'kind'> {
  return {
    attendances: [],
    eventCheckedIn: false,
    eventRegistered: false,
    miniCourseCount: 0,
    isSpeaker: false,
    speakerWorkload: null,
    completedReviews: 0,
    acceptedSubmissions: 0,
    eventFinished: true,
    ...overrides,
  };
}

describe('FASE 149 — readCertificatePolicy()', () => {
  it('aceita mode ALL_REGISTERED, requireCheckOut false, aggregateBy EVENT e defaultWorkloadMinutes', () => {
    const read = readCertificatePolicy({
      certificatePolicy: {
        mode: 'ALL_REGISTERED',
        minRatio: 0.75,
        minMinutes: 30,
        requireCheckOut: false,
        aggregateBy: 'EVENT',
        defaultWorkloadMinutes: 240,
      },
    });

    expect(read.problems).toEqual([]);
    expect(read.policy).toEqual({
      mode: 'ALL_REGISTERED',
      minRatio: 0.75,
      minMinutes: 30,
      requireCheckOut: false,
      aggregateBy: 'EVENT',
      defaultWorkloadMinutes: 240,
    });
  });

  it('recusa mode desconhecido e defaultWorkloadMinutes fora da faixa [15..6000]', () => {
    const read = readCertificatePolicy({
      certificatePolicy: {
        mode: 'FREE_FOR_ALL',
        defaultWorkloadMinutes: CERTIFICATE_POLICY_LIMITS.defaultWorkloadMinutes.min - 1,
      },
    });

    expect(read.problems).toHaveLength(2);
    expect(read.policy.mode).toBe('FREQUENCY');
    expect(read.policy.defaultWorkloadMinutes).toBe(60);
  });

  it('aceita bordas inclusivas de defaultWorkloadMinutes (15 e 6000)', () => {
    const minRead = readCertificatePolicy({
      certificatePolicy: { defaultWorkloadMinutes: 15 },
    });
    const maxRead = readCertificatePolicy({
      certificatePolicy: { defaultWorkloadMinutes: 6000 },
    });

    expect(minRead.problems).toEqual([]);
    expect(minRead.policy.defaultWorkloadMinutes).toBe(15);
    expect(maxRead.problems).toEqual([]);
    expect(maxRead.policy.defaultWorkloadMinutes).toBe(6000);
  });
});

describe('FASE 149 — aggregateAttendanceByActivity() com requireCheckOut', () => {
  const unclosedRow: AttendanceAggregateRow = {
    userId: 'user-1',
    activityId: 'atv-1',
    minutesAttended: null,
    checkedOutAt: null,
    activity: {
      title: 'Palestra de Abertura',
      type: 'TALK',
      workloadMinutes: 90,
      startsAt: new Date('2026-10-01T09:00:00Z'),
      endsAt: new Date('2026-10-01T10:30:00Z'),
    },
  };

  it('com requireCheckOut: true (padrão), check-in sem saída continua valendo 0 min', () => {
    const result = aggregateAttendanceByActivity([unclosedRow], { requireCheckOut: true });
    expect(result[0]?.minutesAttended).toBe(0);
  });

  it('com requireCheckOut: false, check-in sem saída credita a carga declarada da atividade', () => {
    const result = aggregateAttendanceByActivity([unclosedRow], { requireCheckOut: false });
    expect(result[0]?.minutesAttended).toBe(90);
  });
});

describe('FASE 149 — computeWorkload() com aggregateBy: EVENT', () => {
  it('soma minutos entre atividades contra o total declarado no evento', () => {
    // Atividade 1: 30/60 (50%, reprovaria individualmente nos 75%)
    // Atividade 2: 60/60 (100%)
    // Total no evento: 90/120 (75% exato -> aprovado no modo EVENT!)
    const attendances = [
      record({ activityId: 'a1', activityTitle: 'Sessão 1', workloadMinutes: 60, minutesAttended: 30 }),
      record({ activityId: 'a2', activityTitle: 'Sessão 2', workloadMinutes: 60, minutesAttended: 60 }),
    ];

    const byActivity = computeWorkload({ attendances }, policy({ aggregateBy: 'ACTIVITY' }));
    const byEvent = computeWorkload({ attendances }, policy({ aggregateBy: 'EVENT' }));

    expect(byActivity.totalMinutes).toBe(60);
    expect(byActivity.countedActivities).toBe(1);

    expect(byEvent.totalMinutes).toBe(90);
    expect(byEvent.countedActivities).toBe(2);
  });

  it('reprova todas quando a soma total no evento fica abaixo do mínimo', () => {
    const attendances = [
      record({ activityId: 'a1', workloadMinutes: 60, minutesAttended: 20 }),
      record({ activityId: 'a2', workloadMinutes: 60, minutesAttended: 40 }),
    ];

    const byEvent = computeWorkload({ attendances }, policy({ aggregateBy: 'EVENT', minRatio: 0.75 }));
    expect(byEvent.totalMinutes).toBe(0);
    expect(byEvent.countedActivities).toBe(0);
    expect(byEvent.entries[0]?.reason).toContain('75 % da carga total do evento');
  });
});

describe('FASE 149 — evaluateEligibility() com mode: ALL_REGISTERED', () => {
  it('contempla inscrito confirmado sem presença usando defaultWorkloadMinutes', () => {
    const verdict = evaluateEligibility(
      { ...facts({ eventRegistered: true }), kind: 'ATTENDANCE' },
      policy({ mode: 'ALL_REGISTERED', defaultWorkloadMinutes: 180 }),
    );

    expect(verdict.eligible).toBe(true);
    expect(verdict.reason).toContain('todos os inscritos confirmados');
    expect(verdict.workload.totalMinutes).toBe(180);
  });

  it('recusa quem não tem inscrição confirmada mesmo no modo ALL_REGISTERED', () => {
    const verdict = evaluateEligibility(
      { ...facts({ eventRegistered: false }), kind: 'ATTENDANCE' },
      policy({ mode: 'ALL_REGISTERED', defaultWorkloadMinutes: 180 }),
    );

    expect(verdict.eligible).toBe(false);
    expect(verdict.reason).toContain('não possui inscrição confirmada');
  });

  it('não certifica SPEAKER indevidamente no modo ALL_REGISTERED', () => {
    const verdict = evaluateEligibility(
      { ...facts({ eventRegistered: true, isSpeaker: false }), kind: 'SPEAKER' },
      policy({ mode: 'ALL_REGISTERED', defaultWorkloadMinutes: 180 }),
    );

    expect(verdict.eligible).toBe(false);
  });
});

describe('FASE 149 — computeContemplatedPreviewSummary()', () => {
  it('calcula porcentagens e alturas relativas corretamente', () => {
    const summary = computeContemplatedPreviewSummary({
      totalRegistered: 500,
      withAttendance: 400,
      contemplated: 220,
    });

    expect(summary.withAttendancePercent).toBe(80);
    expect(summary.contemplatedPercent).toBe(44);
    expect(summary.bars.registeredHeightPct).toBe(100);
    expect(summary.bars.attendanceHeightPct).toBe(80);
    expect(summary.bars.contemplatedHeightPct).toBe(44);
  });

  it('sem inscritos, porcentagens são null e barras ficam em 0 sem NaN', () => {
    const summary = computeContemplatedPreviewSummary({
      totalRegistered: 0,
      withAttendance: 0,
      contemplated: 0,
    });

    expect(summary.withAttendancePercent).toBeNull();
    expect(summary.contemplatedPercent).toBeNull();
    expect(summary.bars).toEqual({
      registeredHeightPct: 0,
      attendanceHeightPct: 0,
      contemplatedHeightPct: 0,
    });
  });
});
