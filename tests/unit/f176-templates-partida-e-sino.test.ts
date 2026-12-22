/**
 * FASE 176 — regras puras dos templates de evento, do quarto passo do guia e do sino.
 * Sem banco e sem navegador: o que se prende aqui é a decisão, não a tela.
 */
import { describe, expect, it } from 'vitest';

import { findPreset } from '@/domain/certificates/certificate-layout-rules';
import { EVENT_MODULE_PRESETS } from '@/domain/events/event-modules-rules';
import { BLOCK_LABELS, MAX_PAGE_BLOCKS } from '@/domain/events/landing-page';
import {
  EVENT_TEMPLATES,
  eventTemplateSummary,
  findEventTemplate,
  parseEventTemplateId,
  planEventTemplate,
  templateCertificateName,
  type EventTemplateOutcome,
} from '@/domain/events/event-templates';
import {
  canOpenRegistrationFromGuide,
  eventLaunchPath,
  type EventLaunchPathFacts,
} from '@/domain/events/event-launch-path';
import {
  NOTIFICATION_SOURCE_LIMIT,
  classifyMessageKind,
  countNewNotifications,
  decisionTitle,
  mergeNotificationFeed,
  notificationBadgeLabel,
  notificationBellLabel,
  relativeTimeLabel,
  type NotificationItem,
} from '@/domain/communication/notification-bell-rules';

describe('F176 · catálogo de templates', () => {
  it('os três templates prometidos, cada um com um modelo de certificado que existe', () => {
    expect(EVENT_TEMPLATES.map((template) => template.label)).toEqual([
      'Simpósio Acadêmico',
      'Semana Acadêmica',
      'Workshop Rápido',
    ]);
    for (const template of EVENT_TEMPLATES) {
      expect(findPreset(template.certificatePresetId), template.id).not.toBeNull();
    }
  });

  it('a página de cada template usa só blocos conhecidos, sem repetir e dentro do limite', () => {
    for (const template of EVENT_TEMPLATES) {
      expect(template.pageBlocks.every((type) => type in BLOCK_LABELS), template.id).toBe(true);
      expect(new Set(template.pageBlocks).size).toBe(template.pageBlocks.length);
      expect(template.pageBlocks.length).toBeLessThanOrEqual(MAX_PAGE_BLOCKS);
      /** Toda página de template começa pelo destaque e termina chamando para a inscrição. */
      expect(template.pageBlocks[0]).toBe('HERO');
      expect(template.pageBlocks.at(-1)).toBe('REGISTRATION_CTA');
    }
  });

  it('os módulos reaproveitam os perfis da F158 onde o tipo de evento coincide', () => {
    const perfil = (id: string) => EVENT_MODULE_PRESETS.find((preset) => preset.id === id)!.modules;
    expect(findEventTemplate('SIMPOSIO_ACADEMICO')!.modules).toEqual(perfil('SYMPOSIUM'));
    expect(findEventTemplate('WORKSHOP_RAPIDO')!.modules).toEqual(perfil('SIMPLE'));
    /** A semana acadêmica é programação, não chamada de trabalhos. */
    expect(findEventTemplate('SEMANA_ACADEMICA')!.modules.scientific).toBe(false);
  });

  it('o formulário: vazio é "em branco", e um valor estranho não vira template', () => {
    expect(parseEventTemplateId('WORKSHOP_RAPIDO')).toBe('WORKSHOP_RAPIDO');
    expect(parseEventTemplateId(' SEMANA_ACADEMICA ')).toBe('SEMANA_ACADEMICA');
    expect(parseEventTemplateId('')).toBeNull();
    expect(parseEventTemplateId('CONGRESSO_SECRETO')).toBeNull();
    expect(parseEventTemplateId(null)).toBeNull();
  });

  it('o nome do modelo de certificado cabe no limite do editor (3 a 120)', () => {
    const nome = templateCertificateName(EVENT_TEMPLATES[0]!, 'x'.repeat(300));
    expect(nome.length).toBe(120);
    expect(templateCertificateName(EVENT_TEMPLATES[2]!, 'Oficina')).toBe('Workshop Rápido — Oficina');
  });
});

describe('F176 · o template preenche o vazio e respeita a permissão', () => {
  const base = { pageBlockCount: 0, eventCertificateTemplateExists: false, canManagePage: true, canManageCertificates: true };

  it('evento novo, com as permissões: cria página e certificado', () => {
    expect(planEventTemplate(base)).toEqual({ page: 'CREATE', certificate: 'CREATE', track: 'SKIP_NOT_APPLICABLE' });
  });

  it('página com bloco e modelo existente ficam como estão', () => {
    expect(planEventTemplate({ ...base, pageBlockCount: 3, eventCertificateTemplateExists: true })).toEqual({
      page: 'SKIP_NOT_EMPTY',
      certificate: 'SKIP_EXISTS',
      track: 'SKIP_NOT_APPLICABLE',
    });
  });

  it('sem permissão, a peça é pulada — antes de olhar o estado dela', () => {
    expect(
      planEventTemplate({ ...base, pageBlockCount: 3, canManagePage: false, canManageCertificates: false }),
    ).toEqual({ page: 'SKIP_NO_PERMISSION', certificate: 'SKIP_NO_PERMISSION', track: 'SKIP_NOT_APPLICABLE' });
  });

  it('a frase diz o que foi feito e o que não foi — nunca afirma peça não aplicada', () => {
    const tudo: EventTemplateOutcome = {
      template: 'SIMPOSIO_ACADEMICO',
      pageBlocks: 9,
      certificateCreated: true,
      plan: { page: 'CREATE', certificate: 'CREATE', track: 'SKIP_NOT_APPLICABLE' },
      failed: [],
    };
    expect(eventTemplateSummary(tudo, { modulesFromTemplate: true })).toBe(
      'Template Simpósio Acadêmico: módulos do template, página em rascunho com 9 blocos e modelo de certificado criado.',
    );

    const semPermissao = eventTemplateSummary(
      { ...tudo, pageBlocks: 0, certificateCreated: false, plan: { page: 'SKIP_NO_PERMISSION', certificate: 'SKIP_NO_PERMISSION', track: 'SKIP_NOT_APPLICABLE' } },
      { modulesFromTemplate: false },
    );
    expect(semPermissao).toContain('módulos como você escolheu');
    expect(semPermissao).not.toContain('página em rascunho');
    expect(semPermissao).toContain('a página fica para quem pode editá-la');

    const falhou = eventTemplateSummary(
      { ...tudo, pageBlocks: 0, failed: ['page'] },
      { modulesFromTemplate: true },
    );
    expect(falhou).toContain('não foi possível preparar a página agora');
    expect(falhou).not.toContain('página em rascunho');
  });
});

describe('F176 · o quarto passo e o atalho de abrir inscrições', () => {
  const fatos = (patch: Partial<EventLaunchPathFacts> = {}): EventLaunchPathFacts => ({
    registrationHasDeadline: true,
    activityCount: 1,
    pagePublished: true,
    status: 'DRAFT',
    ...patch,
  });

  it('publicado e depois da abertura contam como dado; rascunho, cancelado e arquivado não', () => {
    for (const status of ['PUBLISHED', 'REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'IN_PROGRESS', 'FINISHED']) {
      expect(eventLaunchPath(fatos({ status })).steps[3]!.state, status).toBe('DONE');
    }
    for (const status of ['DRAFT', 'CANCELED', 'ARCHIVED', 'QUALQUER_COISA']) {
      expect(eventLaunchPath(fatos({ status })).steps[3]!.state, status).toBe('PENDING');
    }
  });

  it('a barra: percentual e próximo passo', () => {
    const vazio = eventLaunchPath(fatos({ registrationHasDeadline: false, activityCount: 0, pagePublished: null }));
    expect(vazio.percent).toBe(0);
    expect(vazio.next?.id).toBe('dados-e-prazos');

    const meio = eventLaunchPath(fatos({ activityCount: 0 }));
    expect(meio.percent).toBe(50);
    expect(meio.next?.id).toBe('programacao');

    const fim = eventLaunchPath(fatos({ status: 'REGISTRATION_OPEN' }));
    expect(fim.percent).toBe(100);
    expect(fim.next).toBeNull();
  });

  it('o atalho só aparece no rascunho com os três primeiros passos dados', () => {
    expect(canOpenRegistrationFromGuide(eventLaunchPath(fatos()), 'DRAFT')).toBe(true);
    expect(canOpenRegistrationFromGuide(eventLaunchPath(fatos({ pagePublished: false })), 'DRAFT')).toBe(false);
    expect(canOpenRegistrationFromGuide(eventLaunchPath(fatos({ activityCount: 0 })), 'DRAFT')).toBe(false);
    expect(canOpenRegistrationFromGuide(eventLaunchPath(fatos({ registrationHasDeadline: false })), 'DRAFT')).toBe(false);
    /** Cancelado não se reabre por atalho, mesmo com os três passos dados. */
    expect(canOpenRegistrationFromGuide(eventLaunchPath(fatos({ status: 'CANCELED' })), 'CANCELED')).toBe(false);
  });
});

describe('F176 · regras do sino', () => {
  const item = (id: string, minutos: number, patch: Partial<NotificationItem> = {}): NotificationItem => ({
    id,
    kind: 'MESSAGE',
    title: id,
    detail: null,
    path: '/minhas-mensagens',
    at: new Date(Date.UTC(2026, 11, 1, 12, minutos)),
    ...patch,
  });

  it('o tipo do aviso sai da dedupeKey; o que não se reconhece é recado', () => {
    expect(classifyMessageKind('waitlist-promoted-abc')).toBe('WAITLIST');
    expect(classifyMessageKind('proposal-decided-abc-ACCEPTED')).toBe('DECISION');
    expect(classifyMessageKind('registration-confirmed-abc')).toBe('MESSAGE');
    expect(classifyMessageKind('participant-message:1')).toBe('MESSAGE');
  });

  it('a rejeição não vai em destaque no título', () => {
    expect(decisionTitle('ACCEPTED')).toBe('Trabalho aceito');
    expect(decisionTitle('REJECTED')).not.toMatch(/rejeit|recusad/i);
    expect(decisionTitle('OUTRO')).toBe('Decisão do comitê');
  });

  it('a lista junta as fontes, do mais novo para o mais antigo, com ordem estável no empate', () => {
    const feed = mergeNotificationFeed([[item('b', 5), item('a', 1)], [item('c', 5), item('d', 9)]], 3);
    expect(feed.map((entry) => entry.id)).toEqual(['d', 'b', 'c']);
    expect(mergeNotificationFeed([[item('c', 5)], [item('b', 5)]]).map((entry) => entry.id)).toEqual(['b', 'c']);
  });

  it('nova é o que chegou depois da última abertura; nunca aberto, tudo é novo', () => {
    const fontes = [[item('a', 1), item('b', 10)], [item('c', 20)]];
    expect(countNewNotifications(fontes, null)).toBe(3);
    expect(countNewNotifications(fontes, new Date(Date.UTC(2026, 11, 1, 12, 10)))).toBe(1);
    expect(countNewNotifications(fontes, new Date(Date.UTC(2026, 11, 2)))).toBe(0);
  });

  it('com 10 itens lidos de uma fonte, todos novos, o selo já diz "9+" — o exato não importa', () => {
    const cheia = Array.from({ length: NOTIFICATION_SOURCE_LIMIT }, (_, i) => item(`n${i}`, i));
    const contagem = countNewNotifications([cheia], null);
    expect(notificationBadgeLabel(contagem)).toBe('9+');
  });

  it('o selo e o nome acessível do botão', () => {
    expect(notificationBadgeLabel(0)).toBe('');
    expect(notificationBadgeLabel(3)).toBe('3');
    expect(notificationBadgeLabel(9)).toBe('9');
    expect(notificationBellLabel(0)).toBe('Notificações');
    expect(notificationBellLabel(1)).toBe('Notificações: 1 nova');
    expect(notificationBellLabel(4)).toBe('Notificações: 4 novas');
    expect(notificationBellLabel(12)).toBe('Notificações: mais de 9 novas');
  });

  it('o tempo relativo', () => {
    const agora = new Date(Date.UTC(2026, 11, 10, 12, 0));
    const antes = (ms: number) => new Date(agora.getTime() - ms);
    expect(relativeTimeLabel(antes(20_000), agora)).toBe('agora');
    expect(relativeTimeLabel(antes(5 * 60_000), agora)).toBe('há 5 min');
    expect(relativeTimeLabel(antes(3 * 3_600_000), agora)).toBe('há 3 h');
    expect(relativeTimeLabel(antes(30 * 3_600_000), agora)).toBe('ontem');
    expect(relativeTimeLabel(antes(4 * 86_400_000), agora)).toBe('há 4 dias');
  });
});
