/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  FASE 182 — Correções P0 antes do piloto (regras puras)
 *
 *  A suíte roda com `TZ=UTC` (vitest.config.ts), como o contêiner de produção: é
 *  o que faz o "09:00 virou 06:00" aparecer aqui em vez de no primeiro dia do piloto.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { describe, expect, it } from 'vitest';

import {
  canRecordEventAttendance,
  EVENT_ATTENDANCE_EARLY_DAYS,
  eventAttendanceOpensAt,
} from '@/domain/events/attendance-rules';
import { eventReadiness, type EventReadinessFacts } from '@/domain/events/event-readiness';
import { findEventTemplate, planEventTemplate } from '@/domain/events/event-templates';
import {
  programRegistrationSentence,
  publicActivityAction,
  publicEventRegistrationState,
  type PublicRegistrationActivity,
  type PublicRegistrationEvent,
} from '@/domain/events/public-registration-display';
import { publicShowcaseDomain } from '@/domain/platform/public-domain-rules';
import { DEFAULT_PROFILE_AUDIENCES, parseProfileAudiences } from '@/domain/profile/public-profile-rules';
import { buildPublicTeam } from '@/domain/events/team-rules';
import { reviewerFacingFileName } from '@/domain/review/review-rules';
import { formatDateTimePtBr, toDatetimeLocalInput } from '@/domain/shared/date-format';
import { dateTimeFormat, PLATFORM_TIME_ZONE } from '@/domain/shared/intl-format';
import { formZonedDateTime } from '@/lib/http/form-data';

const BAHIA = 'America/Bahia';

describe('P0-11 · a hora digitada é a do evento, não a do processo', () => {
  it('o processo da suíte roda em UTC (a catraca que reproduz o contêiner)', () => {
    expect(new Date('2026-12-18T09:00').toISOString()).toBe('2026-12-18T09:00:00.000Z');
  });

  it('09:00 em Salvador é 12:00 UTC, com o processo em UTC', () => {
    const lido = formZonedDateTime('2026-12-18T09:00', BAHIA);
    expect(lido).toEqual({ ok: true, date: new Date('2026-12-18T12:00:00.000Z') });
  });

  it('o campo vazio é null, e o texto que não é data é recusado com o motivo', () => {
    expect(formZonedDateTime('', BAHIA)).toEqual({ ok: true, date: null });
    const ruim = formZonedDateTime('amanhã cedo', BAHIA);
    expect(ruim.ok).toBe(false);
  });

  it('a edição devolve a hora de parede do evento (ida e volta sem deslocar)', () => {
    const instante = new Date('2026-12-18T12:00:00.000Z');
    expect(toDatetimeLocalInput(instante, BAHIA)).toBe('2026-12-18T09:00');
    const volta = formZonedDateTime(toDatetimeLocalInput(instante, BAHIA), BAHIA);
    expect(volta.ok && volta.date?.toISOString()).toBe(instante.toISOString());
  });

  it('os formatadores compartilhados usam o fuso da plataforma, nunca o do processo', () => {
    expect(PLATFORM_TIME_ZONE).toBe(BAHIA);
    expect(dateTimeFormat('pt-BR').resolvedOptions().timeZone).toBe(BAHIA);
    expect(formatDateTimePtBr(new Date('2026-12-18T12:00:00.000Z'))).toContain('09:00');
  });
});

describe('P0-13 · a portaria só conta presença a partir da véspera do evento', () => {
  const evento = { startsAt: new Date('2026-12-18T12:00:00.000Z'), timezone: BAHIA };

  it('abre às 00:00 locais do dia anterior', () => {
    expect(EVENT_ATTENDANCE_EARLY_DAYS).toBe(1);
    expect(eventAttendanceOpensAt(evento).toISOString()).toBe('2026-12-17T03:00:00.000Z');
  });

  it('doze dias antes recusa e diz quando abre', () => {
    const decisao = canRecordEventAttendance({ event: evento, now: new Date('2026-12-06T15:00:00.000Z') });
    expect(decisao.ok).toBe(false);
    if (!decisao.ok) {
      expect(decisao.code).toBe('EVENT_NOT_STARTED');
      expect(decisao.message).toMatch(/abre em 17\/12\/2026/);
      expect(decisao.message).toMatch(/não contam presença/);
    }
  });

  it('na véspera (teste de balcão) e durante o evento aceita', () => {
    expect(canRecordEventAttendance({ event: evento, now: new Date('2026-12-17T03:00:00.000Z') }).ok).toBe(true);
    expect(canRecordEventAttendance({ event: evento, now: new Date('2026-12-19T20:00:00.000Z') }).ok).toBe(true);
  });
});

describe('P0-12 · chamada científica sem trilha é bloqueio, e o template cria a trilha', () => {
  const base: EventReadinessFacts = {
    status: 'REGISTRATION_OPEN',
    activityCount: 0,
    registrationCount: 0,
    trackCount: 0,
    pendingConfirmations: 0,
    roomsWithoutCapacity: 0,
    roomCount: 0,
    usesCall: true,
    hasPublishedCall: true,
    callWithoutDeadline: false,
    registrationHasDeadline: true,
  };

  it('chamada científica publicada e zero trilhas: BLOQUEIO, mesmo sem atividade', () => {
    const item = eventReadiness({ ...base, hasPublishedScientificCall: true }).find(
      (entry) => entry.id === 'chamada-sem-trilha',
    );
    expect(item?.severity).toBe('BLOCKING');
    expect(item?.detail).toMatch(/não consegue concluir o envio/);
  });

  it('com uma trilha o bloqueio some', () => {
    const itens = eventReadiness({ ...base, hasPublishedScientificCall: true, trackCount: 1 });
    expect(itens.some((entry) => entry.id === 'chamada-sem-trilha')).toBe(false);
  });

  it('o Simpósio Acadêmico traz a trilha inicial, criada só quando faz sentido', () => {
    expect(findEventTemplate('SIMPOSIO_ACADEMICO')?.starterTrack?.name).toBe('Trilha geral');
    const estado = { pageBlockCount: 0, eventCertificateTemplateExists: false, canManagePage: true, canManageCertificates: true };
    expect(planEventTemplate({ ...estado, wantsStarterTrack: true, canManageTracks: true, trackCount: 0 }).track).toBe('CREATE');
    expect(planEventTemplate({ ...estado, wantsStarterTrack: true, canManageTracks: true, trackCount: 2 }).track).toBe('SKIP_EXISTS');
    expect(planEventTemplate({ ...estado, wantsStarterTrack: true, canManageTracks: false, trackCount: 0 }).track).toBe(
      'SKIP_NO_PERMISSION',
    );
    expect(planEventTemplate({ ...estado, wantsStarterTrack: false }).track).toBe('SKIP_NOT_APPLICABLE');
  });
});

describe('P0-3 / P0-4 · a vitrine fala a mesma língua que o servidor', () => {
  const now = new Date('2026-12-06T15:00:00.000Z');
  const futuro: PublicRegistrationEvent = {
    status: 'PUBLISHED',
    startsAt: new Date('2026-12-18T12:00:00.000Z'),
    endsAt: new Date('2026-12-19T21:00:00.000Z'),
  };
  const minicurso: PublicRegistrationActivity = {
    status: 'SCHEDULED',
    startsAt: new Date('2026-12-18T14:00:00.000Z'),
    endsAt: new Date('2026-12-18T18:00:00.000Z'),
    requiresRegistration: true,
    remainingSeats: 10,
    waitlistEnabled: false,
  };

  it('evento futuro com vaga: Inscrever-se', () => {
    expect(publicActivityAction({ event: futuro, activity: minicurso, now })).toEqual({
      kind: 'register',
      label: 'Inscrever-se',
    });
  });

  it('atividade aberta: "Incluída na inscrição do evento", nunca Inscrever-se', () => {
    const palestra = { ...minicurso, requiresRegistration: false };
    expect(publicActivityAction({ event: futuro, activity: palestra, now }).kind).toBe('included');
  });

  it('atividade que já passou: Encerrada, sem botão', () => {
    const depois = new Date('2026-12-20T12:00:00.000Z');
    expect(publicActivityAction({ event: futuro, activity: minicurso, now: depois })).toEqual({
      kind: 'closed',
      label: 'Encerrada',
    });
  });

  it('lotada sem espera fecha; com espera oferece a fila', () => {
    const lotada = { ...minicurso, remainingSeats: 0 };
    expect(publicActivityAction({ event: futuro, activity: lotada, now }).label).toBe('Lotada');
    expect(publicActivityAction({ event: futuro, activity: { ...lotada, waitlistEnabled: true }, now }).label).toBe(
      'Entrar na espera',
    );
  });

  it('janela de inscrição fechada: "Inscrições encerradas" na atividade e no bloco', () => {
    const fechado = { ...futuro, registrationClosesAt: new Date('2026-12-01T00:00:00.000Z') };
    expect(publicActivityAction({ event: fechado, activity: minicurso, now }).label).toBe('Inscrições encerradas');
    const bloco = publicEventRegistrationState(fechado, now);
    expect(bloco.open).toBe(false);
    if (!bloco.open) expect(bloco.title).toBe('Inscrições encerradas');
  });

  it('a frase única muda com a programação', () => {
    expect(programRegistrationSentence([])).toBeNull();
    expect(programRegistrationSentence([{ requiresRegistration: false, status: 'SCHEDULED' }])).toMatch(/Uma inscrição só/);
    expect(
      programRegistrationSentence([
        { requiresRegistration: false, status: 'SCHEDULED' },
        { requiresRegistration: true, status: 'SCHEDULED' },
      ]),
    ).toMatch(/já estão incluídas na inscrição do evento/);
  });
});

describe('P0-7 · o revisor cego vê "Trabalho <protocolo>"', () => {
  it('troca o nome do autor pelo protocolo, mantendo a extensão', () => {
    expect(
      reviewerFacingFileName({ protocol: '2026-PHNK', fileName: 'Relato oficina Silva e Souza 2026.PDF', isBlind: true }),
    ).toBe('Trabalho 2026-PHNK.pdf');
  });

  it('extensão estranha vira pdf; fora da revisão cega o nome original fica', () => {
    expect(reviewerFacingFileName({ protocol: 'X', fileName: 'sem extensao', isBlind: true })).toBe('Trabalho X.pdf');
    expect(reviewerFacingFileName({ protocol: 'X', fileName: 'artigo.pdf', isBlind: false })).toBe('artigo.pdf');
  });
});

describe('P0-8 · "Quem organiza" é escolha da pessoa (ou o líder)', () => {
  const membro = (userId: string, isLead: boolean) => ({
    userId,
    name: userId,
    isLead,
    avatarUrl: null,
    contacts: { email: null, links: {} },
    publicProfileHiddenAt: null,
  });
  const equipes = [
    { id: 't1', name: 'Logística', isActive: true, displayOrder: 0, members: [membro('lider', true), membro('ana', false), membro('bia', false)] },
  ];

  it('o campo nasce fechado', () => {
    expect(DEFAULT_PROFILE_AUDIENCES.eventTeams).toBe('PRIVATE');
  });

  it('sem escolha, só o líder aparece; quem liga "Público" aparece também', () => {
    const cartoes = buildPublicTeam({
      teams: equipes,
      audiencesOf: (userId) => parseProfileAudiences(userId === 'ana' ? { eventTeams: 'PUBLIC' } : {}),
      emailOf: () => null,
    });
    expect(cartoes.map((card) => card.userId).sort()).toEqual(['ana', 'lider']);
  });
});

describe('P0-10 · o domínio de desenvolvimento não aparece na vitrine', () => {
  it.each(['lvh.me', 'localhost', 'app.localhost', 'koveno.test', '127.0.0.1', '', null, undefined])(
    '%s → nada',
    (raw) => {
      expect(publicShowcaseDomain(raw)).toBeNull();
    },
  );

  it('o domínio real aparece normalizado', () => {
    expect(publicShowcaseDomain('Koveno.com.br.')).toBe('koveno.com.br');
  });
});
