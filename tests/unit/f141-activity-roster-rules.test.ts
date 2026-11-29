import { describe, expect, it } from 'vitest';

import {
  attendanceSheetFileName,
  classifyRosterEntry,
  daysRemainingToConfirm,
  parseRosterFilterStatus,
  summarizeActivityRoster,
} from '@/domain/events/activity-roster-rules';
import { EXPIRY_CANCEL_REASON } from '@/domain/events/confirmation-rules';
import { renderAttendanceSheetPdf } from '@/lib/events/attendance-sheet-renderer';

describe('FASE 141 — regras puras de inscritos e lista de presença por atividade', () => {
  const now = new Date('2026-10-10T12:00:00Z');

  describe('daysRemainingToConfirm', () => {
    it('retorna NONE quando não há prazo', () => {
      expect(daysRemainingToConfirm(null, now)).toEqual({
        daysLeft: null,
        urgency: 'NONE',
        label: '—',
      });
    });

    it('retorna OK com contagem em dias quando faltam 2 ou mais dias', () => {
      const due = new Date('2026-10-13T18:00:00Z'); // 3 dias e 6 horas
      expect(daysRemainingToConfirm(due, now)).toEqual({
        daysLeft: 3,
        urgency: 'OK',
        label: 'Faltam 3 dias',
      });
    });

    it('retorna SOON quando falta 1 dia', () => {
      const due = new Date('2026-10-11T15:00:00Z'); // 27h
      expect(daysRemainingToConfirm(due, now)).toEqual({
        daysLeft: 1,
        urgency: 'SOON',
        label: 'Falta 1 dia',
      });
    });

    it('retorna SOON em horas quando falta menos de 24h', () => {
      const due = new Date('2026-10-10T17:30:00Z'); // 5h30
      expect(daysRemainingToConfirm(due, now)).toEqual({
        daysLeft: 0,
        urgency: 'SOON',
        label: 'Vence em 5 horas',
      });
    });

    it('retorna EXPIRED quando o prazo já venceu', () => {
      const due = new Date('2026-10-10T11:59:00Z');
      expect(daysRemainingToConfirm(due, now)).toEqual({
        daysLeft: 0,
        urgency: 'EXPIRED',
        label: 'Prazo vencido',
      });
    });
  });

  describe('classifyRosterEntry', () => {
    it('permite confirmação rápida quando PENDING dentro do prazo e atividade ativa', () => {
      const res = classifyRosterEntry({
        policy: 'REQUIRED',
        status: 'PENDING',
        dueAt: new Date('2026-10-12T23:59:00Z'),
        now,
        activityCanceled: false,
      });

      expect(res.filterBucket).toBe('PENDING');
      expect(res.statusLabel).toBe('Aguardando confirmação');
      expect(res.statusTone).toBe('warning');
      expect(res.countdown.daysLeft).toBe(2);
      expect(res.canQuickConfirm).toBe(true);
    });

    it('bloqueia confirmação rápida quando prazo venceu ou atividade foi cancelada', () => {
      const expired = classifyRosterEntry({
        policy: 'REQUIRED',
        status: 'PENDING',
        dueAt: new Date('2026-10-09T23:59:00Z'),
        now,
        activityCanceled: false,
      });
      expect(expired.statusLabel).toBe('Prazo vencido');
      expect(expired.statusTone).toBe('danger');
      expect(expired.canQuickConfirm).toBe(false);

      const canceledAct = classifyRosterEntry({
        policy: 'REQUIRED',
        status: 'PENDING',
        dueAt: new Date('2026-10-14T23:59:00Z'),
        now,
        activityCanceled: true,
      });
      expect(canceledAct.canQuickConfirm).toBe(false);
    });

    it('diferencia vaga liberada por prazo vencido de cancelamento comum', () => {
      const released = classifyRosterEntry({
        policy: 'REQUIRED',
        status: 'CANCELED',
        dueAt: new Date('2026-10-08T23:59:00Z'),
        cancelReason: EXPIRY_CANCEL_REASON,
        now,
        activityCanceled: false,
      });
      expect(released.statusLabel).toBe('Vaga liberada (prazo vencido)');
      expect(released.statusTone).toBe('danger');

      const manual = classifyRosterEntry({
        policy: 'REQUIRED',
        status: 'CANCELED',
        dueAt: null,
        cancelReason: 'Desistência do participante',
        now,
        activityCanceled: false,
      });
      expect(manual.statusLabel).toBe('Cancelada');
      expect(manual.statusTone).toBe('neutral');
    });
  });

  describe('summarizeActivityRoster', () => {
    it('conta ocupação incluindo confirmados + pendentes (ADR-171)', () => {
      const summary = summarizeActivityRoster(
        [
          { filterBucket: 'CONFIRMED', confirmationState: 'CONFIRMED', hasAttendance: true },
          { filterBucket: 'CONFIRMED', confirmationState: 'CONFIRMED', hasAttendance: false },
          { filterBucket: 'PENDING', confirmationState: 'PENDING', hasAttendance: false },
          { filterBucket: 'PENDING', confirmationState: 'EXPIRED', hasAttendance: false },
          { filterBucket: 'WAITLISTED', confirmationState: 'NOT_REQUIRED', hasAttendance: false },
          { filterBucket: 'CANCELED', confirmationState: 'RELEASED', hasAttendance: false },
        ],
        10,
      );

      expect(summary).toEqual({
        total: 6,
        confirmed: 2,
        pending: 2,
        expired: 1,
        waitlisted: 1,
        canceled: 1,
        attended: 1,
        occupiedSeats: 4,
        remainingSeats: 6,
        occupancyPercent: 40,
      });
    });
  });

  describe('parseRosterFilterStatus & attendanceSheetFileName', () => {
    it('normaliza filtros inválidos para ALL', () => {
      expect(parseRosterFilterStatus('PENDING')).toBe('PENDING');
      expect(parseRosterFilterStatus('INVALIDO')).toBe('ALL');
      expect(parseRosterFilterStatus(undefined)).toBe('ALL');
    });

    it('gera nome de arquivo PDF seguro', () => {
      expect(attendanceSheetFileName('Congresso 2026!', 'Oficina React / Next')).toBe(
        'lista-presenca-congresso-2026-oficina-react-next.pdf',
      );
    });
  });

  describe('renderAttendanceSheetPdf', () => {
    it('gera PDF A4 válido com cabeçalho, linhas e paginação automática (> 24 linhas)', () => {
      const rows = Array.from({ length: 28 }, (_, idx) => ({
        name: `Participante ${idx + 1}`,
        emailMasked: `p***@example.test`,
        statusLabel: 'Confirmada',
      }));

      const pdf = renderAttendanceSheetPdf({
        tenantName: 'UFBA Demo',
        eventTitle: 'Congresso de Tecnologia',
        activityTitle: 'Oficina de Testes',
        roomName: 'Lab 02',
        startsAt: new Date('2026-10-15T13:00:00Z'),
        endsAt: new Date('2026-10-15T15:00:00Z'),
        timeZone: 'America/Bahia',
        generatedAt: now,
        rows,
      });

      const text = pdf.toString('latin1');
      expect(text.startsWith('%PDF-1.4')).toBe(true);
      expect(text).toContain('/Count 2');
      expect(text).toContain('Pagina 1 de 2');
      expect(text).toContain('Pagina 2 de 2');
      expect(text).toContain('Participante 1');
      expect(text).toContain('Participante 28');
      expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    });
  });
});
