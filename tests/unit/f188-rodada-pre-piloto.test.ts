/**
 * FASE 188 — a rodada antes do piloto (regras puras).
 *
 *  • o texto do certificado: autoria com título e coautores, intervalo de datas sem o
 *    mês repetido, evento futuro no futuro;
 *  • a situação do evento escolhida à mão é só a decisão; o resto vem das datas (S14);
 *  • o lembrete de demanda atrasada tem fim (S13);
 *  • o bloco de dado aparece uma vez na página (S8), e o convite das trilhas só com
 *    chamada aberta;
 *  • o fuso sugerido pelo estado (S17), o destino do login (S19), o botão da proposta
 *    retirada (S12), o rótulo do armazenamento (S4), o patrocinador que se inscreve.
 */
import { describe, expect, it } from 'vitest';

import { buildCertificateText, formatPeriod, joinPt } from '../../src/domain/certificates/certificate-rules';
import {
  manualEventStatusOf,
  resolveManualEventStatus,
} from '../../src/domain/events/event-status-schedule';
import { shouldRemindOverdue } from '../../src/domain/events/demand-rules';
import {
  SINGLE_INSTANCE_BLOCK_TYPES,
  dropRepeatedDataBlocks,
} from '../../src/domain/events/landing-page';
import { tracksAnnouncement } from '../../src/domain/events/call-optional-rules';
import { suggestedTimeZoneForState, BRAZIL_TIME_ZONES } from '../../src/domain/shared/time-zone-options';
import { BRAZIL_STATES } from '../../src/domain/shared/brazil-states';
import { tenantLoginReturnPath } from '../../src/domain/tenancy/login-return-rules';
import { proposalRowAction } from '../../src/domain/proposals/call-rules';
import { formatBytes } from '../../src/domain/events/image-rules';
import { computeSpeakerPortalKpis } from '../../src/domain/speakers/speaker-portal-rules';
import { storageUsageLabel, PLATFORM_AUDIT_ENTITY_TYPES } from '../../src/domain/platform/platform-rules';
import { can } from '../../src/domain/rbac/authorization';
import { PERMISSIONS, permissionsForRole } from '../../src/domain/rbac/permissions';
import { auditEntityLabel, auditFieldLabel } from '../../src/domain/admin/audit-presentation-rules';

const TZ = 'America/Bahia';
// 18/12/2026 08:00 a 19/12/2026 18:00 em Salvador (UTC−3).
const INICIO = new Date('2026-12-18T11:00:00Z');
const FIM = new Date('2026-12-19T21:00:00Z');

describe('o texto do certificado', () => {
  const base = {
    recipientName: 'Ana Ribeiro',
    eventTitle: 'Congresso de Tecnologia',
    eventStartsAt: INICIO,
    eventEndsAt: FIM,
    workloadMinutes: 240,
    tenantName: 'UFBA',
    timeZone: TZ,
  };

  it('o intervalo diz "de 18 a 19 de dezembro de 2026" — sem repetir o mês nem perder o ano', () => {
    expect(formatPeriod(INICIO, FIM, TZ)).toBe('18 a 19 de dezembro de 2026');
    const texto = buildCertificateText({ ...base, kind: 'ATTENDANCE', issuedAt: new Date('2026-12-20T12:00:00Z') });
    expect(texto.bodyText).toBe(
      'Certificamos que Ana Ribeiro participou das atividades do evento "Congresso de Tecnologia", realizado de 18 a 19 de dezembro de 2026, com carga horária de 4h.',
    );
  });

  it('um dia só é "em"; meses e anos diferentes aparecem por inteiro', () => {
    expect(formatPeriod(INICIO, new Date('2026-12-18T20:00:00Z'), TZ)).toBe('18 de dezembro de 2026');
    expect(formatPeriod(new Date('2026-11-30T12:00:00Z'), new Date('2026-12-02T12:00:00Z'), TZ)).toBe(
      '30 de novembro a 2 de dezembro de 2026',
    );
    expect(formatPeriod(new Date('2026-12-30T12:00:00Z'), new Date('2027-01-02T12:00:00Z'), TZ)).toBe(
      '30 de dezembro de 2026 a 2 de janeiro de 2027',
    );
    const umDia = buildCertificateText({
      ...base,
      kind: 'PARTICIPATION',
      eventEndsAt: new Date('2026-12-18T20:00:00Z'),
      issuedAt: new Date('2026-12-20T12:00:00Z'),
    });
    expect(umDia.bodyText).toContain('realizado em 18 de dezembro de 2026');
  });

  it('o dia é o do fuso do EVENTO: 23h em Salvador ainda é o mesmo dia', () => {
    // 18/12 23:30 em Salvador = 19/12 02:30 UTC.
    expect(formatPeriod(INICIO, new Date('2026-12-19T02:30:00Z'), TZ)).toBe('18 de dezembro de 2026');
  });

  it('a autoria diz qual trabalho e com quem, na ordem de autoria', () => {
    const texto = buildCertificateText({
      ...base,
      kind: 'AUTHOR',
      issuedAt: new Date('2026-12-20T12:00:00Z'),
      works: [{ title: 'Ensino de lógica com jogos', coauthors: ['Bruno Lima', 'Carla Dias'] }],
    });
    expect(texto.bodyText).toBe(
      'Certificamos que Ana Ribeiro é autor(a) do trabalho "Ensino de lógica com jogos", em coautoria com Bruno Lima e Carla Dias, aprovado no evento "Congresso de Tecnologia", realizado de 18 a 19 de dezembro de 2026, com carga horária de 4h.',
    );
  });

  it('vários trabalhos numa frase; trabalho sem coautor não inventa "em coautoria"', () => {
    const texto = buildCertificateText({
      ...base,
      kind: 'AUTHOR',
      issuedAt: new Date('2026-12-20T12:00:00Z'),
      works: [
        { title: 'A', coauthors: [] },
        { title: 'B', coauthors: ['Bruno Lima'] },
      ],
    });
    expect(texto.bodyText).toContain('dos trabalhos "A"; "B", em coautoria com Bruno Lima, aprovados no evento');
  });

  it('emitido ANTES do evento, o texto fala no futuro', () => {
    const antes = new Date('2026-12-07T12:00:00Z');
    const autoria = buildCertificateText({ ...base, kind: 'AUTHOR', issuedAt: antes, works: [{ title: 'A', coauthors: [] }] });
    expect(autoria.bodyText).toContain('que será realizado de 18 a 19 de dezembro de 2026');
    expect(buildCertificateText({ ...base, kind: 'ORGANIZER', issuedAt: antes }).bodyText).toContain(
      'integra a organização do evento',
    );
    expect(buildCertificateText({ ...base, kind: 'REVIEWER', issuedAt: antes }).bodyText).toContain(
      'atua na avaliação de trabalhos científicos',
    );
  });

  it('sem o momento da emissão, vale o passado de sempre (quem chama sem a data não muda)', () => {
    expect(buildCertificateText({ ...base, kind: 'ORGANIZER' }).bodyText).toContain('integrou a organização');
  });

  it('a enumeração do português', () => {
    expect(joinPt([])).toBe('');
    expect(joinPt(['A'])).toBe('A');
    expect(joinPt(['A', 'B'])).toBe('A e B');
    expect(joinPt(['A', 'B', 'C'])).toBe('A, B e C');
  });
});

describe('S14 · a situação do evento: à mão só a decisão', () => {
  const datas = {
    startsAt: new Date('2026-12-18T11:00:00Z'),
    endsAt: new Date('2026-12-19T21:00:00Z'),
    registrationOpensAt: new Date('2026-12-01T12:00:00Z'),
    registrationClosesAt: null,
  };
  const agora = new Date('2026-12-07T12:00:00Z');

  it('o formulário mostra "Publicado" para toda situação do ciclo do relógio', () => {
    expect(manualEventStatusOf('REGISTRATION_OPEN')).toBe('PUBLISHED');
    expect(manualEventStatusOf('IN_PROGRESS')).toBe('PUBLISHED');
    expect(manualEventStatusOf('FINISHED')).toBe('PUBLISHED');
    expect(manualEventStatusOf('DRAFT')).toBe('DRAFT');
    expect(manualEventStatusOf('CANCELED')).toBe('CANCELED');
    expect(manualEventStatusOf('ARCHIVED')).toBe('ARCHIVED');
  });

  it('publicar com a janela já aberta grava "Inscrições abertas" na hora, pela regra da rotina', () => {
    expect(resolveManualEventStatus('PUBLISHED', 'DRAFT', datas, agora)).toBe('REGISTRATION_OPEN');
  });

  it('salvar "Publicado" não desfaz o que o relógio ou o "Abrir inscrições agora" gravou', () => {
    const semJanela = { ...datas, registrationOpensAt: null };
    expect(resolveManualEventStatus('PUBLISHED', 'REGISTRATION_OPEN', semJanela, agora)).toBe('REGISTRATION_OPEN');
    expect(resolveManualEventStatus('PUBLISHED', 'IN_PROGRESS', datas, agora)).toBe('IN_PROGRESS');
  });

  it('rascunho, cancelado e arquivado são decisões e valem como vieram', () => {
    expect(resolveManualEventStatus('CANCELED', 'REGISTRATION_OPEN', datas, agora)).toBe('CANCELED');
    expect(resolveManualEventStatus('DRAFT', 'PUBLISHED', datas, agora)).toBe('DRAFT');
  });
});

describe('S13 · o lembrete de atraso tem fim', () => {
  it('avisa no 1º e no 7º dia de atraso, e em nenhum outro', () => {
    const vence = '2026-12-01';
    const avisos = Array.from({ length: 70 }, (_, i) => i + 1).filter((dias) => {
      const hoje = new Date(Date.UTC(2026, 11, 1 + dias)).toISOString().slice(0, 10);
      return shouldRemindOverdue(vence, hoje);
    });
    expect(avisos).toEqual([1, 7]);
  });
});

describe('S8 · a página do evento não repete dado nem convida sem chamada aberta', () => {
  it('só o primeiro bloco de cada tipo de dado é desenhado; texto e FAQ podem repetir', () => {
    const blocos = [
      { id: '1', type: 'TRACKS' },
      { id: '2', type: 'RICH_TEXT' },
      { id: '3', type: 'TRACKS' },
      { id: '4', type: 'RICH_TEXT' },
      { id: '5', type: 'SCHEDULE' },
    ];
    expect(dropRepeatedDataBlocks(blocos).map((b) => b.id)).toEqual(['1', '2', '4', '5']);
    expect(SINGLE_INSTANCE_BLOCK_TYPES.has('FAQ')).toBe(false);
  });

  it('as trilhas só convidam a submeter quando há chamada ABERTA', () => {
    expect(
      tracksAnnouncement({ receivesSubmissions: true, hasPublishedCall: true, hasOpenCall: false, trackCount: 3 }),
    ).toBe('INVENTORY');
    expect(
      tracksAnnouncement({ receivesSubmissions: true, hasPublishedCall: true, hasOpenCall: true, trackCount: 3 }),
    ).toBe('ANNOUNCE');
  });
});

describe('S17 · o fuso sugerido pelo estado', () => {
  it('todo estado tem sugestão, e ela está entre as opções do campo', () => {
    const opcoes = new Set(BRAZIL_TIME_ZONES.map((option) => option.value));
    for (const state of BRAZIL_STATES) {
      const sugestao = suggestedTimeZoneForState(state.uf);
      expect(sugestao, state.uf).not.toBeNull();
      expect(opcoes.has(sugestao!), state.uf).toBe(true);
    }
    expect(suggestedTimeZoneForState('BA')).toBe('America/Bahia');
    expect(suggestedTimeZoneForState('AC')).toBe('America/Rio_Branco');
    expect(suggestedTimeZoneForState('XX')).toBeNull();
    expect(suggestedTimeZoneForState(null)).toBeNull();
  });
});

describe('S19 · o login devolve a pessoa para a tela que ela pediu', () => {
  it('aceita a tela DESTA instituição, com query', () => {
    expect(tenantLoginReturnPath('ufba', '/t/ufba/explorar?q=rust')).toBe('/t/ufba/explorar?q=rust');
  });

  it('recusa outra instituição, prefixo sem fronteira e endereço de fora', () => {
    expect(tenantLoginReturnPath('ufba', '/t/ufba-2/explorar')).toBe('/t/ufba/dashboard');
    expect(tenantLoginReturnPath('ufba', '/t/outra/dashboard')).toBe('/t/ufba/dashboard');
    expect(tenantLoginReturnPath('ufba', '//evil.example/t/ufba/')).toBe('/t/ufba/dashboard');
    expect(tenantLoginReturnPath('ufba', null)).toBe('/t/ufba/dashboard');
  });
});

describe('S12 · proposta retirada não convida a aceitar', () => {
  it('o botão diz o que há na ficha', () => {
    expect(proposalRowAction('WITHDRAWN')).toEqual({ label: 'Ver proposta', pending: false });
    expect(proposalRowAction('CANCELED')).toEqual({ label: 'Ver proposta', pending: false });
    expect(proposalRowAction('ACCEPTED')).toEqual({ label: 'Ver decisão', pending: false });
    expect(proposalRowAction('SUBMITTED')).toEqual({ label: 'Analisar e aceitar', pending: true });
  });
});

describe('S4 · armazenamento em palavras', () => {
  it('bytes viram unidade com vírgula, e o uso diz a proporção', () => {
    expect(formatBytes(1.5 * 1024 ** 3)).toBe('1,5 GB');
    expect(storageUsageLabel({ used: 0, quota: null, state: 'OK' } as never)).toMatch(/usados \(sem limite\)$/);
    expect(storageUsageLabel({ used: 1024 ** 2, quota: 1024 ** 3, state: 'OK' } as never)).toContain('menos de 1 %');
  });
});

describe('S10/S11 · a trilha de auditoria em português', () => {
  it('o quadro da plataforma lê só os tipos que a plataforma grava', () => {
    expect(PLATFORM_AUDIT_ENTITY_TYPES).toContain('Tenant');
    expect(PLATFORM_AUDIT_ENTITY_TYPES).not.toContain('event');
  });

  it('entidade e campo saem pelo nome', () => {
    expect(auditEntityLabel('event_api_key')).toBe('Chave de API do evento');
    expect(auditFieldLabel('keyHash')).toBe('Impressão da chave');
    expect(auditFieldLabel('secoes')).toBe('Seções');
    expect(auditFieldLabel('createdAt')).toBe('Criado em');
  });
});

describe('o patrocinador pode se inscrever no evento que patrocina', () => {
  it('inscrição e certificado PRÓPRIOS, nada de equipe', () => {
    const papel = permissionsForRole('SPONSOR');
    expect(papel).toContain(PERMISSIONS.REGISTRATION_CREATE);
    expect(papel).toContain(PERMISSIONS.REGISTRATION_CANCEL_OWN);
    expect(papel).toContain(PERMISSIONS.CERTIFICATE_READ_OWN);
    expect(papel).not.toContain(PERMISSIONS.PARTICIPANT_READ);
    expect(papel).not.toContain(PERMISSIONS.REGISTRATION_CHECKIN);

    const principal = {
      userId: 'u1',
      tenantId: 't1',
      membershipStatus: 'ACTIVE',
      assignments: [{ role: 'SPONSOR', scope: 'TENANT', tenantId: 't1' }],
    } as never;
    expect(can(principal, PERMISSIONS.REGISTRATION_CREATE, { scope: 'TENANT' })).toBe(true);
  });
});

describe('F188 · S18 — o resumo do palestrante conta pelo relógio', () => {
  const atividade = (status: string, startsAt: string, endsAt: string) => ({
    eventSlug: 'congresso-2026',
    status,
    startsAt: new Date(startsAt),
    endsAt: new Date(endsAt),
    workloadMinutes: 60,
    syllabus: null,
    materials: [],
  });
  const perfil = (activities: ReturnType<typeof atividade>[]) => ({
    speakerProfileId: 'spk',
    bio: null,
    avatarUrl: null,
    institution: null,
    roleTitle: null,
    socialLinks: {},
    isPublic: false,
    activities,
  });

  it('a mesa-redonda de ontem, gravada "Agendada", conta como concluída', () => {
    const kpis = computeSpeakerPortalKpis({
      profiles: [
        perfil([
          atividade('SCHEDULED', '2026-11-07T13:00:00Z', '2026-11-07T15:00:00Z'),
          atividade('SCHEDULED', '2026-12-20T13:00:00Z', '2026-12-20T15:00:00Z'),
          atividade('CANCELED', '2026-11-01T13:00:00Z', '2026-11-01T15:00:00Z'),
        ]),
      ],
      certificates: [],
      now: new Date('2026-12-07T12:00:00Z'),
    });
    expect(kpis.activitiesSummary.completedActivities).toBe(1);
  });

  it('sem o relógio, vale a situação gravada (contrato antigo)', () => {
    const kpis = computeSpeakerPortalKpis({
      profiles: [perfil([atividade('SCHEDULED', '2026-11-07T13:00:00Z', '2026-11-07T15:00:00Z')])],
      certificates: [],
    });
    expect(kpis.activitiesSummary.completedActivities).toBe(0);
  });
});
