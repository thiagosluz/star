import { describe, expect, it } from 'vitest';

import {
  auditActionLabel,
  auditActionTone,
  auditEntityLabel,
  auditFieldLabel,
  buildAuditCsv,
  formatAuditValue,
  parseAuditActionFilter,
  parseAuditDateBoundary,
} from '@/domain/admin/audit-presentation-rules';

describe('FASE 143 — regras puras de apresentação da Trilha de Auditoria', () => {
  it('traduz ações e atribui tons semânticos corretos', () => {
    expect(auditActionLabel('EXPORT')).toBe('Exportação');
    expect(auditActionLabel('READ')).toBe('Leitura');
    expect(auditActionLabel('PERMISSION_CHANGE')).toBe('Permissão');
    expect(auditActionTone('CREATE')).toBe('success');
    expect(auditActionTone('DELETE')).toBe('danger');
    expect(auditActionTone('EXPORT')).toBe('warning');
  });

  it('traduz entidades conhecidas (independentemente de caixa ou snake_case) e humaniza desconhecidas', () => {
    expect(auditEntityLabel('Activity')).toBe('Atividade');
    expect(auditEntityLabel('participant')).toBe('Participante');
    expect(auditEntityLabel('card_share_link')).toBe('Compartilhamento de carta');
    expect(auditEntityLabel('custom_entity')).toBe('Custom entity');
  });

  it('traduz nomes de campos técnicos e formata valores de diff', () => {
    expect(auditFieldLabel('attendanceSheetPdf')).toBe('Lista de presença (PDF)');
    expect(auditFieldLabel('userCardId')).toBe('Carta do participante');
    expect(formatAuditValue(null)).toBe('—');
    expect(formatAuditValue(true)).toBe('Sim');
    expect(formatAuditValue(['STAFF', 'CHAIR'])).toBe('STAFF, CHAIR');
  });

  it('valida filtros de ação e limites de data ISO', () => {
    expect(parseAuditActionFilter('EXPORT')).toBe('EXPORT');
    expect(parseAuditActionFilter('INVALID')).toBeNull();
    expect(parseAuditDateBoundary('2026-11-29', false)?.toISOString()).toBe(
      '2026-11-29T00:00:00.000Z',
    );
    expect(parseAuditDateBoundary('2026-11-29', true)?.toISOString()).toBe(
      '2026-11-29T23:59:59.999Z',
    );
    expect(parseAuditDateBoundary('29/11/2026', false)).toBeNull();
  });

  it('gera CSV com BOM pt-BR e escape de células', () => {
    const csv = buildAuditCsv([
      {
        createdAtLabel: '29/11/2026 16:36',
        action: 'EXPORT',
        entityType: 'Activity',
        entityId: 'id-1',
        actorName: 'Dono da Instituição',
        ipAddress: '127.0.0.x',
        changesSummary: 'Lista de presença (PDF)',
      },
    ]);

    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('Exportação');
    expect(csv).toContain('Atividade');
    expect(csv).toContain('Dono da Instituição');
  });
});
