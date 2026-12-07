import { describe, expect, it } from 'vitest';

import {
  canResendOwnInvitation,
  dashboardTitle,
  minutesUntilResend,
  noActiveMembershipMessage,
  OWN_INVITE_RESEND_INTERVAL_MS,
  PENDING_INVITE_HINT,
  welcomeAfterAcceptance,
} from '@/domain/tenancy/entry-messages-rules';
import {
  commitmentWhenLabel,
  nextCommitment,
  recentCertificate,
  type CommitmentCandidate,
} from '@/domain/events/next-commitment-rules';
import { defaultNavView, NAV_VIEW_LABELS } from '@/domain/navigation/nav-view-rules';
import { levelTitle } from '@/domain/gamification/xp-rules';
import { timeZoneShortLabel } from '@/domain/shared/time-zone-options';
import {
  canCancelOwnRegistration,
  isIncludedActivity,
  summarizeMyRegistrations,
} from '@/domain/events/registration-ux-rules';
import type { Principal } from '@/domain/rbac/authorization';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  FASE 184 — P1 do participante, da equipe, do convidado e do suspenso
 * ═══════════════════════════════════════════════════════════════════════════════
 *  As regras puras da fase. Cada bloco nomeia o item da análise pré-piloto que ele
 *  prende, para quem quebrar o teste saber que defeito está voltando.
 */

const FUSO = 'America/Bahia';
/** 10:00 em Salvador de uma quinta-feira, 17/12/2026. */
const AGORA = new Date('2026-12-17T13:00:00Z');

function candidato(over: Partial<CommitmentCandidate>): CommitmentCandidate {
  return {
    status: 'CONFIRMED',
    isEventRegistration: false,
    activityTitle: 'Minicurso de Rust',
    activityStartsAt: new Date('2026-12-17T17:00:00Z'),
    activityEndsAt: new Date('2026-12-17T19:00:00Z'),
    activityRoomName: 'Sala 2',
    eventId: 'ev-1',
    eventTitle: 'Simpósio',
    eventSlug: 'simposio',
    eventStartsAt: new Date('2026-12-17T11:00:00Z'),
    eventEndsAt: new Date('2026-12-18T21:00:00Z'),
    eventTimezone: FUSO,
    eventVenueName: 'Campus Ondina',
    ...over,
  };
}

describe('P1 · o próximo compromisso no painel (ADR-653)', () => {
  it('escolhe a atividade que ainda não terminou e começa primeiro, com sala e hora no fuso do evento', () => {
    const proximo = nextCommitment(
      [
        candidato({ activityTitle: 'Depois', activityStartsAt: new Date('2026-12-18T12:00:00Z'), activityEndsAt: new Date('2026-12-18T13:00:00Z') }),
        candidato({}),
        candidato({ activityTitle: 'Já acabou', activityStartsAt: new Date('2026-12-17T10:00:00Z'), activityEndsAt: new Date('2026-12-17T12:00:00Z') }),
      ],
      AGORA,
    );
    expect(proximo).toMatchObject({ title: 'Minicurso de Rust', place: 'Sala 2', whenLabel: 'Hoje, 14:00', isLive: false, isEvent: false });
  });

  it('o que está acontecendo agora diz até quando', () => {
    const proximo = nextCommitment(
      [candidato({ activityStartsAt: new Date('2026-12-17T12:30:00Z'), activityEndsAt: new Date('2026-12-17T14:00:00Z') })],
      AGORA,
    );
    expect(proximo).toMatchObject({ isLive: true, whenLabel: 'Agora, até 11:00' });
  });

  it('fila de espera e vaga retida não são compromisso; sem atividade, vale o evento', () => {
    const proximo = nextCommitment(
      [
        candidato({ status: 'WAITLISTED' }),
        candidato({ status: 'PENDING' }),
        candidato({ isEventRegistration: true, activityTitle: 'Simpósio' }),
      ],
      AGORA,
    );
    expect(proximo).toMatchObject({ title: 'Simpósio', isEvent: true, place: 'Campus Ondina', isLive: true });
  });

  it('nada por vir devolve null — o painel não inventa compromisso', () => {
    expect(nextCommitment([candidato({ status: 'CANCELED' })], AGORA)).toBeNull();
  });

  it('outro dia sai com o dia da semana e a data', () => {
    const label = commitmentWhenLabel(new Date('2026-12-18T12:00:00Z'), new Date('2026-12-18T13:00:00Z'), FUSO, AGORA);
    expect(label).toMatch(/^sex\.?, 18\/12, 09:00$/);
  });

  it('o certificado pronto é o mais recente dos últimos 30 dias', () => {
    const certs = [
      { id: 'velho', issuedAt: new Date('2026-10-01T12:00:00Z') },
      { id: 'novo', issuedAt: new Date('2026-12-10T12:00:00Z') },
      { id: 'meio', issuedAt: new Date('2026-12-01T12:00:00Z') },
    ];
    expect(recentCertificate(certs, AGORA)?.id).toBe('novo');
    expect(recentCertificate([certs[0]!], AGORA)).toBeNull();
  });
});

describe('E1 · o modo inicial nasce do papel mais operacional (ADR-654)', () => {
  const principal = (role: string, scope = 'EVENT') =>
    ({ assignments: [{ role, scope }] }) as unknown as Pick<Principal, 'assignments'>;

  it('equipe de evento e presidente do comitê começam no lado da equipe', () => {
    expect(defaultNavView(principal('STAFF'))).toBe('organizador');
    expect(defaultNavView(principal('CHAIR'))).toBe('organizador');
  });

  it('revisor e participante continuam no próprio lado', () => {
    expect(defaultNavView(principal('REVIEWER'))).toBe('participante');
    expect(defaultNavView(principal('PARTICIPANT', 'TENANT'))).toBe('participante');
  });

  it('o rótulo do lado da gestão é "Equipe", que serve ao voluntário', () => {
    expect(NAV_VIEW_LABELS.organizador).toBe('Equipe');
  });
});

describe('C1 · S1 · M1 · a porta certa para cada perfil (ADR-652)', () => {
  it('quem foi suspenso lê que está suspenso — e onde', () => {
    expect(noActiveMembershipMessage(['UFBA'])).toEqual({
      title: 'Acesso suspenso',
      description: 'Seu acesso a UFBA está suspenso. Fale com a organização.',
    });
    expect(noActiveMembershipMessage(['UFBA', 'Fiocruz', 'UFRB', 'UFBA']).description).toContain(
      'UFBA, Fiocruz e UFRB',
    );
  });

  it('sem vínculo nenhum, a mensagem aponta os dois caminhos', () => {
    const message = noActiveMembershipMessage([]);
    expect(message.title).toBe('Nenhuma instituição vinculada');
    expect(message.description).toMatch(/inscrição.*convite/);
  });

  it('o convite pendente diz o que fazer', () => {
    expect(PENDING_INVITE_HINT).toBe('Convite pendente — abra o link do e-mail para aceitar.');
  });

  it('o reenvio respeita 10 minutos desde o último envio', () => {
    const enviado = new Date('2026-12-17T13:00:00Z');
    expect(canResendOwnInvitation(null, AGORA)).toBe(true);
    expect(canResendOwnInvitation(enviado, new Date(enviado.getTime() + 60_000))).toBe(false);
    expect(minutesUntilResend(enviado, new Date(enviado.getTime() + 60_000))).toBe(9);
    expect(canResendOwnInvitation(enviado, new Date(enviado.getTime() + OWN_INVITE_RESEND_INTERVAL_MS))).toBe(true);
  });

  it('as boas-vindas dizem onde o papel novo aparece; papel sem texto não ganha aviso genérico', () => {
    expect(welcomeAfterAcceptance('REVIEWER')?.description).toContain('Minhas revisões');
    expect(welcomeAfterAcceptance('STAFF')?.description).toContain('Credenciamento');
    expect(welcomeAfterAcceptance('PARTICIPANT')).toBeNull();
    expect(welcomeAfterAcceptance(null)).toBeNull();
  });

  it('o título do painel não depende do gênero do nome', () => {
    expect(dashboardTitle('Fundação Oswaldo Cruz')).toBe('Painel · Fundação Oswaldo Cruz');
  });
});

describe('P5 · P8 · P9 · os detalhes do participante', () => {
  it('o nome do nível acompanha o número no começo', () => {
    expect([1, 2, 3, 4, 5].map((nivel) => levelTitle(nivel))).toEqual([
      'Iniciante',
      'Aprendiz',
      'Aprendiz',
      'Entusiasta',
      'Explorador',
    ]);
  });

  it('o rodapé fala a cidade e o deslocamento, não o identificador técnico', () => {
    expect(timeZoneShortLabel('America/Bahia')).toBe('horário de Salvador (UTC−3)');
    expect(timeZoneShortLabel('America/Sao_Paulo', true)).toBe('Horário de Brasília (UTC−3)');
    expect(timeZoneShortLabel('America/Noronha')).toBe('horário de Fernando de Noronha (UTC−2)');
    expect(timeZoneShortLabel('Europe/Lisbon')).toBe('horário de Europe/Lisbon');
  });

  it('a palestra incluída pelo evento não conta como escolha nem oferece "Cancelar"', () => {
    const evento = { status: 'CONFIRMED', isEventRegistration: true, isAutomatic: false };
    const incluida = { status: 'CONFIRMED', isEventRegistration: false, isAutomatic: true };
    const minicurso = { status: 'CONFIRMED', isEventRegistration: false, isAutomatic: false };

    expect(summarizeMyRegistrations([evento, incluida, minicurso])).toMatchObject({ total: 2, confirmed: 2, included: 1 });
    expect(isIncludedActivity(incluida)).toBe(true);
    expect(canCancelOwnRegistration(incluida)).toBe(false);
    expect(canCancelOwnRegistration(minicurso)).toBe(true);
    expect(canCancelOwnRegistration(evento)).toBe(true);
    // A linha DO EVENTO que nasceu automática (materializada pela atividade) continua cancelável.
    expect(canCancelOwnRegistration({ ...evento, isAutomatic: true })).toBe(true);
  });
});
