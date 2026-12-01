/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  FASE 150 (ADR-549) — Emissão em Lote para Equipe e Papéis Acadêmicos
 *
 *  Valida as regras puras de domínio em `role-certificate-rules.ts`:
 *    1. `parseRoleWorkloadMinutes`: bordas [0,5 h .. 200 h], vírgula/ponto, recusas;
 *    2. `buildRoleWorkload`: carga configurada para ORGANIZER/REVIEWER/AUTHOR e
 *       prioridade da carga real de atividade para SPEAKER com fallback seguro;
 *    3. `buildRoleGroupSummary`: deduplicação de pessoas, ordenação estável pt-BR,
 *       contagem de já emitidos × pendentes e limite de 5 nomes de amostra;
 *    4. `isRoleCertificateKind`: separa os 4 papéis dos tipos de participante.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { describe, expect, it } from 'vitest';

import {
  ROLE_CERTIFICATE_CATALOG,
  ROLE_CERTIFICATE_KINDS,
  buildRoleGroupSummary,
  buildRoleWorkload,
  isRoleCertificateKind,
  parseRoleWorkloadMinutes,
} from '../../src/domain/certificates/role-certificate-rules';
import type { WorkloadResult } from '../../src/domain/certificates/certificate-rules';

describe('FASE 150 — parseRoleWorkloadMinutes()', () => {
  it('aceita inteiros, decimais com ponto ou vírgula e bordas inclusivas (0,5h e 200h)', () => {
    expect(parseRoleWorkloadMinutes('20')).toEqual({ ok: true, minutes: 1200 });
    expect(parseRoleWorkloadMinutes('1.5')).toEqual({ ok: true, minutes: 90 });
    expect(parseRoleWorkloadMinutes('1,5')).toEqual({ ok: true, minutes: 90 });
    expect(parseRoleWorkloadMinutes(0.5)).toEqual({ ok: true, minutes: 30 });
    expect(parseRoleWorkloadMinutes(200)).toEqual({ ok: true, minutes: 12_000 });
  });

  it('recusa valores fora da faixa ou não numéricos', () => {
    for (const invalid of ['', 'abc', 0, 0.25, -4, 200.5, null, undefined]) {
      const result = parseRoleWorkloadMinutes(invalid);
      expect(result.ok).toBe(false);
    }
  });
});

describe('FASE 150 — buildRoleWorkload()', () => {
  it('monta carga auditável com a carga informada para ORGANIZER, REVIEWER e AUTHOR', () => {
    for (const kind of ['ORGANIZER', 'REVIEWER', 'AUTHOR'] as const) {
      const workload = buildRoleWorkload({ kind, declaredMinutes: 720 });

      expect(workload.totalMinutes).toBe(720);
      expect(workload.countedActivities).toBe(1);
      expect(workload.entries).toHaveLength(1);
      expect(workload.entries[0]?.title).toBe(ROLE_CERTIFICATE_CATALOG[kind].entryTitle);
      expect(workload.entries[0]?.counted).toBe(true);
    }
  });

  it('para SPEAKER, preserva a carga real das atividades quando > 0 e cai no padrão quando 0/nula', () => {
    const realSpeakerWorkload: WorkloadResult = {
      totalMinutes: 180,
      countedActivities: 2,
      declaredMinutes: 180,
      entries: [],
    };

    const withReal = buildRoleWorkload({
      kind: 'SPEAKER',
      declaredMinutes: 240,
      speakerWorkload: realSpeakerWorkload,
    });
    expect(withReal).toBe(realSpeakerWorkload);

    const withoutReal = buildRoleWorkload({
      kind: 'SPEAKER',
      declaredMinutes: 240,
      speakerWorkload: { totalMinutes: 0, countedActivities: 0, declaredMinutes: 0, entries: [] },
    });
    expect(withoutReal.totalMinutes).toBe(240);
    expect(withoutReal.entries[0]?.title).toContain('palestrante');
  });
});

describe('FASE 150 — buildRoleGroupSummary()', () => {
  it('deduplica pessoas, ordena em pt-BR, conta emitidos/pendentes e limita amostra a 5 nomes', () => {
    const summary = buildRoleGroupSummary({
      kind: 'ORGANIZER',
      candidates: [
        { userId: 'u6', name: 'Zélia' },
        { userId: 'u1', name: 'Ana' },
        { userId: 'u1', name: 'Ana (duplicada por papel)' },
        { userId: 'u2', name: 'Bruno' },
        { userId: 'u3', name: 'Carla' },
        { userId: 'u4', name: 'Diego' },
        { userId: 'u5', name: 'Elisa' },
      ],
      issuedUserIds: new Set(['u1', 'u3']),
    });

    expect(summary.totalPeople).toBe(6);
    expect(summary.alreadyIssued).toBe(2);
    expect(summary.pendingToIssue).toBe(4);
    expect(summary.sampleNames).toEqual(['Ana', 'Bruno', 'Carla', 'Diego', 'Elisa']);
  });
});

describe('FASE 150 — isRoleCertificateKind()', () => {
  it('reconhece exatamente os 4 papéis dedicados', () => {
    for (const kind of ROLE_CERTIFICATE_KINDS) {
      expect(isRoleCertificateKind(kind)).toBe(true);
    }
    expect(isRoleCertificateKind('ATTENDANCE')).toBe(false);
    expect(isRoleCertificateKind('PARTICIPATION')).toBe(false);
    expect(isRoleCertificateKind('MINI_COURSE')).toBe(false);
    expect(isRoleCertificateKind('MERIT')).toBe(false);
  });
});
