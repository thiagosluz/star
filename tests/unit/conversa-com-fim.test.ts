import { describe, expect, it } from 'vitest';

import {
  CONVERSATION_IDLE_DAYS,
  awaitsTeam,
  conversationIdleAt,
  conversationState,
  conversationStateDetail,
  conversationStateLabel,
  defaultAllowReplies,
  participantCanReply,
  teamCanReply,
} from '@/domain/communication/message-thread-rules';
import { NOTIFICATION_KIND_LABELS, replyNotificationTitle } from '@/domain/communication/notification-bell-rules';
import {
  MEMBERSHIP_STATUS_LABELS,
  PROFILE_REGISTRATION_STATUS_LABELS,
  certificateDeliveryLabel,
  emailSummaryLabel,
  groupProfileCards,
  groupProfileEvents,
  labelOf,
  xpReasonLabel,
} from '@/domain/participants/participant-rules';

const DAY = 86_400_000;
const now = new Date('2026-12-05T12:00:00Z');
const daysAgo = (days: number) => new Date(now.getTime() - days * DAY);

describe('a conversa tem fim', () => {
  it('aberta enquanto alguém escreveu nos últimos 14 dias', () => {
    expect(conversationState({ closedAt: null, allowReplies: true, lastMessageAt: daysAgo(13), now })).toBe('OPEN');
  });

  it('encerra sozinha depois de 14 dias sem mensagem — derivado, sem rotina', () => {
    expect(conversationState({ closedAt: null, allowReplies: true, lastMessageAt: daysAgo(15), now })).toBe('IDLE');
    expect(conversationIdleAt(daysAgo(0)).getTime()).toBe(now.getTime() + CONVERSATION_IDLE_DAYS * DAY);
  });

  it('resolvida pela equipe vale antes da inatividade', () => {
    expect(conversationState({ closedAt: daysAgo(1), allowReplies: true, lastMessageAt: daysAgo(30), now })).toBe(
      'RESOLVED',
    );
  });

  it('aviso sem resposta nunca abre', () => {
    expect(conversationState({ closedAt: null, allowReplies: false, lastMessageAt: now, now })).toBe('NO_REPLIES');
  });

  it('a pessoa só responde conversa aberta; a equipe só não responde a resolvida', () => {
    expect(participantCanReply('OPEN')).toBe(true);
    expect(participantCanReply('IDLE')).toBe(false);
    expect(participantCanReply('RESOLVED')).toBe(false);
    expect(participantCanReply('NO_REPLIES')).toBe(false);
    expect(teamCanReply('IDLE')).toBe(true);
    expect(teamCanReply('NO_REPLIES')).toBe(true);
    expect(teamCanReply('RESOLVED')).toBe(false);
  });

  it('aguarda a equipe quando a última palavra é da pessoa e não foi resolvida', () => {
    expect(awaitsTeam({ state: 'OPEN', lastDirection: 'INBOUND' })).toBe(true);
    expect(awaitsTeam({ state: 'IDLE', lastDirection: 'INBOUND' })).toBe(true);
    expect(awaitsTeam({ state: 'OPEN', lastDirection: 'OUTBOUND' })).toBe(false);
    expect(awaitsTeam({ state: 'RESOLVED', lastDirection: 'INBOUND' })).toBe(false);
  });

  it('o rótulo diz à pessoa por que não há caixa de resposta', () => {
    expect(conversationStateLabel({ state: 'NO_REPLIES', audience: 'PARTICIPANT' })).toMatch(/não recebe respostas/);
    expect(conversationStateLabel({ state: 'RESOLVED', audience: 'PARTICIPANT', closedAtLabel: '3 de dez.' })).toBe(
      'Conversa encerrada pela organização em 3 de dez.',
    );
    expect(conversationStateLabel({ state: 'IDLE', audience: 'TEAM' })).toMatch(/14 dias/);
  });

  it('"Permitir respostas" nasce ligado para uma pessoa e desligado no envio em massa', () => {
    expect(defaultAllowReplies(1)).toBe(true);
    expect(defaultAllowReplies(2)).toBe(false);
    expect(defaultAllowReplies(300)).toBe(false);
  });
});

describe('o selo da conversa e o detalhe não repetem o mesmo fato', () => {
  it('o detalhe diz só o que o selo não diz', () => {
    expect(conversationStateDetail({ state: 'RESOLVED', closedAtLabel: '05/12/2026', closedByName: 'Ana' })).toBe(
      'em 05/12/2026 por Ana',
    );
    expect(conversationStateDetail({ state: 'IDLE' })).toBe('após 14 dias sem mensagens');
    expect(conversationStateDetail({ state: 'OPEN', idleAtLabel: '19/12/2026' })).toMatch(/encerra sozinha em 19\/12/);
    expect(conversationStateDetail({ state: 'OPEN' })).toBe('');
  });
});

describe('o sino avisa a resposta', () => {
  it('a pessoa lê "a organização"; a equipe lê o nome de quem respondeu', () => {
    expect(replyNotificationTitle({ audience: 'PARTICIPANT' })).toBe('A organização respondeu ao seu recado');
    expect(replyNotificationTitle({ audience: 'TEAM', personName: 'Carla' })).toBe('Carla respondeu');
    expect(replyNotificationTitle({ audience: 'TEAM', personName: '  ' })).toBe('Um participante respondeu');
    expect(NOTIFICATION_KIND_LABELS.REPLY).toBeTruthy();
  });
});

describe('a ficha fala português', () => {
  it('troca o código do banco pelo rótulo e preserva o desconhecido', () => {
    expect(labelOf(MEMBERSHIP_STATUS_LABELS, 'ACTIVE')).toBe('ativo');
    expect(labelOf(PROFILE_REGISTRATION_STATUS_LABELS, 'PENDING')).toBe('Vaga retida');
    expect(labelOf(PROFILE_REGISTRATION_STATUS_LABELS, 'NOVO_STATUS')).toBe('NOVO_STATUS');
  });

  it('o motivo do XP não repete o valor que já está na frente', () => {
    expect(xpReasonLabel('Certificado emitido · 50 XP', 'CERTIFICATE')).toBe('Certificado emitido');
    expect(xpReasonLabel('Ajuste · -10 XP', 'ADMIN')).toBe('Ajuste');
    expect(xpReasonLabel('Presença no evento', 'CHECKIN')).toBe('Presença no evento');
    expect(xpReasonLabel(null, 'CHECKIN')).toBe('CHECKIN');
  });

  it('a entrega de certificados conta EVENTOS — dois certificados de um evento não dão 200%', () => {
    expect(certificateDeliveryLabel({ certifiedAttendedEvents: 1, attendedEvents: 1 })).toBe(
      'evento com presença coberto',
    );
    expect(certificateDeliveryLabel({ certifiedAttendedEvents: 3, attendedEvents: 3 })).toBe('todos os eventos cobertos');
    expect(certificateDeliveryLabel({ certifiedAttendedEvents: 1, attendedEvents: 3 })).toBe('1 de 3 eventos cobertos');
    expect(certificateDeliveryLabel({ certifiedAttendedEvents: 0, attendedEvents: 0 })).toBe('sem evento com presença');
  });

  it('agrupa as cartas pelo modelo e só mostra o evento quando há mais de um', () => {
    const one = groupProfileCards([
      { templateId: 't1', name: 'Carde', rarity: 'COMMON', quantity: 1, isFoil: true, eventTitle: 'Congresso' },
      { templateId: 't1', name: 'Carde', rarity: 'COMMON', quantity: 2, isFoil: false, eventTitle: 'Congresso' },
      { templateId: 't2', name: 'Autor', rarity: 'EPIC', quantity: 1, isFoil: false, eventTitle: 'Congresso' },
    ]);
    expect(one.groups).toHaveLength(2);
    expect(one.groups[0]).toMatchObject({ templateId: 't1', total: 3, foil: 1 });
    expect(one.showEvent).toBe(false);

    const two = groupProfileCards([
      { templateId: 't1', name: 'Carde', rarity: 'COMMON', quantity: 1, isFoil: false, eventTitle: 'Congresso' },
      { templateId: 't2', name: 'Autor', rarity: 'EPIC', quantity: 1, isFoil: false, eventTitle: 'Workshop' },
    ]);
    expect(two.showEvent).toBe(true);
  });

  it('o resumo dos e-mails põe a falha na frente', () => {
    expect(emailSummaryLabel(['SENT', 'SENT', 'SENT'])).toEqual({ text: '3 e-mails · todos enviados', hasFailure: false });
    expect(emailSummaryLabel(['SENT', 'FAILED'])).toEqual({ text: '2 e-mails · 1 falhou', hasFailure: true });
    expect(emailSummaryLabel(['QUEUED'])).toEqual({ text: '1 e-mail · 1 na fila', hasFailure: false });
  });

  it('agrupa as inscrições por evento, com os minutos uma vez só', () => {
    const base = { title: 'Congresso', startsAt: daysAgo(10), checkedInAt: null, visits: 0 };
    const groups = groupProfileEvents([
      { ...base, eventId: 'e1', activityTitle: null, registrationStatus: 'ATTENDED', visits: 3, minutes: 720 },
      { ...base, eventId: 'e1', activityTitle: 'Minicurso A', registrationStatus: 'CONFIRMED', minutes: 720 },
      { ...base, eventId: 'e1', activityTitle: 'Minicurso B', registrationStatus: 'CANCELED', minutes: 720 },
      { ...base, eventId: 'e2', title: 'Workshop', activityTitle: 'Oficina', registrationStatus: 'CONFIRMED', minutes: 0 },
    ]);

    expect(groups).toHaveLength(2);
    expect(groups[0]).toMatchObject({ eventId: 'e1', registrationStatus: 'ATTENDED', visits: 3, minutes: 720 });
    expect(groups[0]!.activities.map((activity) => activity.title)).toEqual(['Minicurso A', 'Minicurso B']);
    expect(groups[1]).toMatchObject({ eventId: 'e2', registrationStatus: null, minutes: 0 });
  });
});
