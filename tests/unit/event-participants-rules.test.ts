import { describe, expect, it } from 'vitest';

import {
  canAdminCancelEventRegistration,
  computeParticipantFrequency,
  detectPotentialDuplicates,
  eventParticipantsPdfFileName,
  extractFormFilterFacets,
  formatFormResponseValue,
  matchesFormFilters,
  normalizePersonName,
  parseEventParticipantCertFilter,
  parseEventParticipantPage,
  parseEventParticipantSort,
  parseEventParticipantStatus,
  resolveActivityOnlyParticipantStatus,
  summarizeEventParticipantStatuses,
  validateManualCertificateReason,
} from '@/domain/events/event-participants-rules';
import type { RegistrationFormField } from '@/domain/events/registration-form-spec-rules';
import { renderEventParticipantsPdf } from '@/lib/events/event-participants-pdf-renderer';

describe('regras puras — participantes do evento', () => {
  it('parsers tolerantes devolvem padrão em valores desconhecidos', () => {
    expect(parseEventParticipantStatus('ATTENDED')).toBe('ATTENDED');
    expect(parseEventParticipantStatus('QUALQUER')).toBe('ALL');
    expect(parseEventParticipantCertFilter('ISSUED')).toBe('ISSUED');
    expect(parseEventParticipantCertFilter('INVALIDO')).toBe('ALL');
    expect(parseEventParticipantSort('FREQ_DESC')).toBe('FREQ_DESC');
    expect(parseEventParticipantSort('ALEATORIO')).toBe('NAME_ASC');
    expect(parseEventParticipantPage('3')).toBe(3);
    expect(parseEventParticipantPage('-2')).toBe(1);
    expect(parseEventParticipantPage('abc')).toBe(1);
  });

  it('computeParticipantFrequency trata zero programado como null (ADR-157) e limita a 100%', () => {
    expect(
      computeParticipantFrequency({
        attendedMinutes: 60,
        expectedMinutes: 0,
        minAttendancePercent: 75,
      }),
    ).toEqual({ percent: null, tone: 'neutral', meetsMinimum: true });

    expect(
      computeParticipantFrequency({
        attendedMinutes: 0,
        expectedMinutes: 120,
        minAttendancePercent: 75,
      }),
    ).toEqual({ percent: 0, tone: 'neutral', meetsMinimum: false });

    expect(
      computeParticipantFrequency({
        attendedMinutes: 60,
        expectedMinutes: 120,
        minAttendancePercent: 75,
      }),
    ).toEqual({ percent: 50, tone: 'warning', meetsMinimum: false });

    expect(
      computeParticipantFrequency({
        attendedMinutes: 90,
        expectedMinutes: 120,
        minAttendancePercent: 75,
      }),
    ).toEqual({ percent: 75, tone: 'success', meetsMinimum: true });

    expect(
      computeParticipantFrequency({
        attendedMinutes: 300,
        expectedMinutes: 120,
        minAttendancePercent: 75,
      }).percent,
    ).toBe(100);
  });

  it('canAdminCancelEventRegistration bloqueia quando há frequência registrada ou já cancelada', () => {
    expect(canAdminCancelEventRegistration({ status: 'CONFIRMED', attendanceCount: 1 })).toEqual({
      allowed: false,
      reason: 'Não é possível cancelar: há frequência registrada neste evento.',
    });

    expect(canAdminCancelEventRegistration({ status: 'CANCELED', attendanceCount: 0 })).toEqual({
      allowed: false,
      reason: 'Esta inscrição já está cancelada.',
    });

    expect(canAdminCancelEventRegistration({ status: 'CONFIRMED', attendanceCount: 0 })).toEqual({
      allowed: true,
      reason: null,
    });
  });

  it('validateManualCertificateReason exige justificativa entre 5 e 300 caracteres', () => {
    expect(validateManualCertificateReason('  abc ').ok).toBe(false);
    expect(validateManualCertificateReason('a'.repeat(301)).ok).toBe(false);
    expect(validateManualCertificateReason('  Lista   assinada na recepção  ')).toEqual({
      ok: true,
      value: 'Lista assinada na recepção',
    });
  });

  it('detectPotentialDuplicates sinaliza mesmo nome normalizado ou mesmo documento e ignora cancelados', () => {
    expect(normalizePersonName('  José   Álvares  ')).toBe('jose alvares');

    const res = detectPotentialDuplicates([
      {
        userId: 'u1',
        name: 'Maria Clara Souza',
        status: 'CONFIRMED',
        formResponses: { cpf: '123.456.789-00', curso: 'Biologia' },
      },
      {
        userId: 'u2',
        name: 'maría clara   souza',
        status: 'ATTENDED',
        formResponses: { curso: 'Biologia' },
      },
      {
        userId: 'u3',
        name: 'Outra Pessoa',
        status: 'CONFIRMED',
        formResponses: { matricula_siape: '2026991' },
      },
      {
        userId: 'u4',
        name: 'Nome Cancelado Igual',
        status: 'CANCELED',
        formResponses: { cpf: '12345678900' },
      },
    ]);

    expect(res.duplicateCount).toBe(2);
    expect(res.duplicateUserIds.has('u1')).toBe(true);
    expect(res.duplicateUserIds.has('u2')).toBe(true);
    expect(res.duplicateUserIds.has('u3')).toBe(false);
    expect(res.duplicateUserIds.has('u4')).toBe(false);
  });

  it('extractFormFilterFacets e matchesFormFilters constroem e filtram opções do formulário', () => {
    const fields: RegistrationFormField[] = [
      { key: 'instituicao', label: 'Instituição', type: 'SHORT_TEXT', required: false },
      { key: 'eh_docente', label: 'É docente?', type: 'YES_NO', required: false },
      { key: 'obs', label: 'Observações', type: 'LONG_TEXT', required: false },
    ];

    const facets = extractFormFilterFacets(fields, [
      { instituicao: 'UFBA', eh_docente: true, obs: 'texto longo ignorado' },
      { instituicao: 'UNEB', eh_docente: false },
    ]);

    expect(facets.map((f) => f.key)).toEqual(['instituicao', 'eh_docente']);
    expect(facets[0]?.options).toEqual(['UFBA', 'UNEB']);
    expect(formatFormResponseValue(true)).toBe('Sim');
    expect(
      matchesFormFilters(
        { instituicao: 'UFBA', eh_docente: true },
        { instituicao: 'UFBA', eh_docente: 'Sim' },
      ),
    ).toBe(true);
    expect(
      matchesFormFilters(
        { instituicao: 'UNEB', eh_docente: true },
        { instituicao: 'UFBA' },
      ),
    ).toBe(false);
  });

  it('sanitiza nome de arquivo PDF e renderiza documento PDF válido', () => {
    expect(eventParticipantsPdfFileName('Congresso de Tecnologia 2026!')).toBe(
      'participantes-congresso-de-tecnologia-2026.pdf',
    );

    const pdf = renderEventParticipantsPdf({
      tenantName: 'UFBA Demo',
      eventTitle: 'Congresso de Tecnologia 2026',
      startsAt: new Date('2026-11-10T12:00:00Z'),
      endsAt: new Date('2026-11-12T20:00:00Z'),
      timeZone: 'America/Bahia',
      filterSummary: 'Presentes',
      generatedAt: new Date('2026-11-11T15:00:00Z'),
      rows: [
        {
          name: 'Aisla Victoria',
          emailMasked: 'vi***@gmail.com',
          statusLabel: 'Presente',
          frequencyLabel: '80%',
          certificateLabel: 'Emitido',
          badgeCode: 'CR-1234-ABCD',
        },
      ],
    });

    const text = pdf.toString('latin1');
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('Aisla Victoria');
    expect(text).toContain('CR-1234-ABCD');
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
  });

  it('resolveActivityOnlyParticipantStatus prioriza presença sobre confirmação, pendência, fila e cancelamento', () => {
    expect(resolveActivityOnlyParticipantStatus([])).toBe('CANCELED');
    expect(resolveActivityOnlyParticipantStatus(['CANCELED'])).toBe('CANCELED');
    expect(resolveActivityOnlyParticipantStatus(['CANCELED', 'WAITLISTED', 'PENDING'])).toBe('PENDING');
    expect(resolveActivityOnlyParticipantStatus(['CONFIRMED', 'ATTENDED', 'CANCELED'])).toBe('ATTENDED');
  });

  it('summarizeEventParticipantStatuses consolida evento + atividades por pessoa única', () => {
    const summary = summarizeEventParticipantStatuses([
      // u1 tem inscrição no evento (ATTENDED) e mais 2 em atividades -> conta 1 vez só
      { userId: 'u1', activityId: null, status: 'ATTENDED' },
      { userId: 'u1', activityId: 'a1', status: 'CONFIRMED' },
      { userId: 'u1', activityId: 'a2', status: 'ATTENDED' },
      // u2 só tem atividade ativa (sem linha no evento)
      { userId: 'u2', activityId: 'a1', status: 'CONFIRMED' },
      { userId: 'u2', activityId: 'a2', status: 'CANCELED' },
      // u3 só tem atividade cancelada
      { userId: 'u3', activityId: 'a1', status: 'CANCELED' },
      // u4 pendente e u5 fila de espera
      { userId: 'u4', activityId: null, status: 'PENDING' },
      { userId: 'u5', activityId: 'a2', status: 'WAITLISTED' },
    ]);

    expect(summary).toEqual({
      confirmedCount: 2,
      attendedCount: 1,
      pendingCount: 1,
      waitlistedCount: 1,
      canceledCount: 1,
      seatHoldingCount: 3,
      activeCount: 4,
      totalUsers: 5,
    });
  });
});
