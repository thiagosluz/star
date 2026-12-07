/** FASE 172 — momento do evento, período, contagem e modos do menu (regras puras). */
import { describe, expect, it } from 'vitest';

import { buildTenantNav, splitTenantNav } from '@/components/shell/tenant-nav';
import { EVENT_AREAS, groupEventAreas } from '@/domain/events/event-areas';
import {
  activitiesLeftOutside,
  AREA_GROUP_ORDER,
  eventMoment,
  eventRegistrationTotal,
  fitsPeriod,
  MOMENT_SHORTCUTS,
  orderGroupsForMoment,
  periodConflictMessage,
  showsLaunchPath,
} from '@/domain/events/event-moment-rules';
import { eventReadiness, type EventReadinessFacts } from '@/domain/events/event-readiness';
import {
  buildOrganizerBottomNavItems,
} from '@/domain/navigation/mobile-bottom-nav-rules';
import {
  defaultNavView,
  isNavViewTarget,
  readNavViewChoice,
  resolveNavView,
  writeNavViewChoice,
  type NavViewSpec,
} from '@/domain/navigation/nav-view-rules';
import type { Principal, RoleAssignment } from '@/domain/rbac/authorization';

const at = (iso: string) => new Date(iso);

describe('momento do evento', () => {
  // 9h do dia 10 às 18h do dia 12, em Salvador (UTC-3).
  const base = {
    status: 'REGISTRATION_OPEN',
    startsAt: at('2026-12-10T12:00:00Z'),
    endsAt: at('2026-12-12T21:00:00Z'),
    timezone: 'America/Bahia',
  };
  const on = (iso: string, extra: Partial<typeof base> = {}) =>
    eventMoment({ ...base, ...extra, now: at(iso) });

  it('vira no DIA do fuso do evento, e não na hora da abertura', () => {
    expect(on('2026-12-10T02:59:00Z')).toBe('BEFORE'); // 23h59 do dia 9
    expect(on('2026-12-10T03:00:00Z')).toBe('DURING'); // meia-noite do dia 10
    expect(on('2026-12-13T02:59:00Z')).toBe('DURING'); // 23h59 do dia 12, já terminado
    expect(on('2026-12-13T03:00:00Z')).toBe('AFTER');
  });

  it('o mesmo instante muda de momento com o fuso', () => {
    expect(on('2026-12-10T01:00:00Z', { timezone: 'UTC' })).toBe('DURING');
    expect(on('2026-12-10T01:00:00Z')).toBe('BEFORE');
  });

  it('o status decide o que a data não sabe', () => {
    expect(on('2026-12-11T12:00:00Z', { status: 'DRAFT' })).toBe('DRAFT');
    expect(on('2026-12-11T12:00:00Z', { status: 'CANCELED' })).toBe('CANCELED');
    expect(on('2026-12-11T12:00:00Z', { status: 'FINISHED' })).toBe('AFTER');
    expect(on('2026-12-01T12:00:00Z', { status: 'IN_PROGRESS' })).toBe('DURING');
  });

  it('"em andamento" esquecido não segura um evento que já passou', () => {
    expect(on('2027-01-01T12:00:00Z', { status: 'IN_PROGRESS' })).toBe('AFTER');
  });

  it('a ordem muda e nenhum grupo some', () => {
    const groups = groupEventAreas(EVENT_AREAS);
    for (const moment of Object.keys(AREA_GROUP_ORDER) as (keyof typeof AREA_GROUP_ORDER)[]) {
      const ordered = orderGroupsForMoment(groups, moment);
      expect(ordered.map((group) => group.group)).toEqual([...AREA_GROUP_ORDER[moment]]);
      expect(ordered.flatMap((group) => group.areas)).toHaveLength(EVENT_AREAS.length);
    }
  });

  it('todo atalho do momento existe no catálogo', () => {
    for (const id of Object.values(MOMENT_SHORTCUTS).flat()) {
      expect(EVENT_AREAS.some((area) => area.id === id), id).toBe(true);
    }
  });

  it('o guia de partida só aparece para quem ainda está partindo', () => {
    expect(showsLaunchPath('DRAFT', { completed: 1, total: 3 })).toBe(true);
    expect(showsLaunchPath('BEFORE', { completed: 3, total: 3 })).toBe(false);
    expect(showsLaunchPath('DURING', { completed: 1, total: 3 })).toBe(false);
  });
});

describe('pendências por momento', () => {
  const facts = (extra: Partial<EventReadinessFacts>): EventReadinessFacts => ({
    status: 'REGISTRATION_OPEN',
    activityCount: 2,
    registrationCount: 5,
    trackCount: 0,
    pendingConfirmations: 0,
    roomsWithoutCapacity: 1,
    roomCount: 1,
    usesCall: true,
    hasPublishedCall: true,
    callWithoutDeadline: true,
    registrationHasDeadline: false,
    ...extra,
  });
  const ids = (extra: Partial<EventReadinessFacts>) => eventReadiness(facts(extra)).map((item) => item.id);

  it('atividade fora do período bloqueia', () => {
    const [first] = eventReadiness(facts({ activitiesOutsidePeriod: 2 }));
    expect(first).toMatchObject({ id: 'atividades-fora-do-periodo', severity: 'BLOCKING' });
    expect(first?.title).toMatch(/^2 atividades estão/);
  });

  it('depois do evento, sala e prazo deixam de ser cobrados', () => {
    expect(ids({ moment: 'AFTER' })).toEqual([]);
    expect(ids({ moment: 'DURING' })).toContain('salas-sem-capacidade');
  });

  it('cobra certificado só com presença e com a contagem conhecida', () => {
    expect(ids({ moment: 'AFTER', attendedCount: 3, certificateCount: 0 })).toEqual(['certificados-a-emitir']);
    expect(ids({ moment: 'AFTER', attendedCount: 0, certificateCount: 0 })).toEqual([]);
    expect(ids({ moment: 'AFTER', attendedCount: 3, certificateCount: null })).toEqual([]);
    expect(ids({ moment: 'BEFORE', attendedCount: 3, certificateCount: 0 })).not.toContain('certificados-a-emitir');
  });

  it('cancelado só mantém quem espera resposta', () => {
    expect(ids({ moment: 'CANCELED', pendingConfirmations: 1, activitiesOutsidePeriod: 1 })).toEqual(['confirmacoes']);
  });
});

describe('período e contagem', () => {
  const event = { startsAt: at('2026-12-10T12:00:00Z'), endsAt: at('2026-12-12T21:00:00Z') };
  const activity = (startsAt: string, endsAt: string) => ({ startsAt: at(startsAt), endsAt: at(endsAt) });

  it('as bordas cabem e os segundos não contam', () => {
    expect(fitsPeriod(event, event)).toBe(true);
    expect(fitsPeriod(activity('2026-12-12T20:00:00Z', '2026-12-12T21:00:59Z'), event)).toBe(true);
    expect(fitsPeriod(activity('2026-12-12T20:00:00Z', '2026-12-12T21:01:00Z'), event)).toBe(false);
    expect(fitsPeriod(activity('2026-12-10T11:59:00Z', '2026-12-10T13:00:00Z'), event)).toBe(false);
  });

  it('acusa a que a mudança deixa de fora, e não a que já estava', () => {
    const inside = activity('2026-12-12T18:00:00Z', '2026-12-12T20:00:00Z');
    const already = activity('2026-11-05T18:00:00Z', '2026-11-05T20:00:00Z');
    const after = { ...event, endsAt: at('2026-12-11T21:00:00Z') };
    expect(activitiesLeftOutside([inside, already], event, after)).toEqual([inside]);
    expect(activitiesLeftOutside([inside, already], event, event)).toEqual([]);
  });

  it('a mensagem lista até cinco e diz quantas faltam', () => {
    expect(periodConflictMessage(['Abertura'])).toContain('"Abertura" ficaria');
    const many = periodConflictMessage(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
    expect(many).toMatch(/^7 atividades.*"e" e mais 2\./);
    expect(many).not.toContain('"f"');
  });

  it('o total é o maior dos dois contadores, nunca a soma', () => {
    expect(eventRegistrationTotal({ confirmedCount: 3, seatRows: 1 })).toBe(3);
    expect(eventRegistrationTotal({ confirmedCount: 0, seatRows: 2 })).toBe(2);
    expect(eventRegistrationTotal({ confirmedCount: -1, seatRows: 0 })).toBe(0);
  });
});

describe('modos do menu', () => {
  const principal = (...assignments: RoleAssignment[]): Principal => ({
    userId: 'u',
    tenantId: 't',
    membershipStatus: 'ACTIVE',
    assignments,
  });
  const nav = (...assignments: RoleAssignment[]) =>
    splitTenantNav(buildTenantNav({ tenantSlug: 'ufba', principal: principal(...assignments) }));
  const titles = (groups: readonly { title: string }[]) => groups.map((group) => group.title);

  it('dono: cada modo tem o seu lado, e juntos cobrem o menu inteiro', () => {
    const owner = principal({ role: 'OWNER', scope: 'TENANT' }, { role: 'PARTICIPANT', scope: 'TENANT' });
    const all = buildTenantNav({ tenantSlug: 'ufba', principal: owner });
    const split = splitTenantNav(all);

    expect(split.switchable).toBe(true);
    expect(titles(split.organizer)).toEqual(['Geral', 'Operação', 'Comitê científico']);
    expect(titles(split.participant)).not.toContain('Operação');
    const hrefs = (groups: readonly { items: readonly { href: string }[] }[]) =>
      groups.flatMap((group) => group.items.map((item) => item.href));
    expect(new Set([...hrefs(split.organizer), ...hrefs(split.participant)])).toEqual(new Set(hrefs(all)));
    expect(hrefs(split.organizer).length).toBeLessThan(hrefs(all).length);
  });

  it('participante puro não tem alternador', () => {
    expect(nav({ role: 'PARTICIPANT', scope: 'TENANT' }).switchable).toBe(false);
  });

  it('"Minhas revisões" aparece nos dois e não decide o modo', () => {
    const split = nav({ role: 'REVIEWER', scope: 'TENANT' });
    const has = (groups: readonly { items: readonly { href: string }[] }[]) =>
      groups.some((group) => group.items.some((item) => item.href.endsWith('/revisoes')));
    expect(has(split.organizer)).toBe(true);
    expect(has(split.participant)).toBe(true);
    expect([...split.organizerOnly, ...split.participantOnly].some((href) => href.endsWith('/revisoes'))).toBe(false);
  });

  it('modo inicial por papel', () => {
    /** F184 (ADR-654): equipe, comitê e financeiro também começam na gestão. */
    for (const role of ['OWNER', 'ADMIN', 'ORGANIZER', 'STAFF', 'CHAIR', 'FINANCE'] as const) {
      expect(defaultNavView(principal({ role, scope: 'TENANT' }))).toBe('organizador');
    }
    for (const role of ['REVIEWER', 'PARTICIPANT', 'SPEAKER', 'SPONSOR'] as const) {
      expect(defaultNavView(principal({ role, scope: 'TENANT' }))).toBe('participante');
    }
  });

  const spec: NavViewSpec = {
    switchable: true,
    fallback: 'participante',
    organizerPrefixes: ['/t/a/administracao', '/t/a/participantes'],
    participantPrefixes: ['/t/a/meu-cracha'],
    targets: { organizador: '/t/a/administracao', participante: '/t/a/meu-cracha' },
  };

  it('a tela aberta manda; a escolha só desempata', () => {
    expect(resolveNavView('/t/a/administracao/eventos/x', spec)).toBe('organizador');
    expect(resolveNavView('/t/a/meu-cracha', { ...spec, fallback: 'organizador' })).toBe('participante');
    expect(resolveNavView('/t/a/dashboard', spec)).toBe('participante');
    expect(resolveNavView('/t/a/dashboard', { ...spec, fallback: 'organizador' })).toBe('organizador');
    expect(resolveNavView('/t/a/administracao-falsa', spec)).toBe('participante');
  });

  it('a escolha é por instituição, tolera lixo e não cresce sem fim', () => {
    let raw = writeNavViewChoice(undefined, 'ufba', 'organizador');
    raw = writeNavViewChoice(raw, 'fiocruz', 'participante');
    expect(readNavViewChoice(raw, 'ufba')).toBe('organizador');
    expect(readNavViewChoice(raw, 'fiocruz')).toBe('participante');
    expect(readNavViewChoice(raw, 'outra')).toBeNull();
    expect(readNavViewChoice('ufba:root.:.x', 'ufba')).toBeNull();

    for (let n = 0; n < 30; n += 1) raw = writeNavViewChoice(raw, `i${n}`, 'organizador');
    expect(raw.split('.')).toHaveLength(10);
    expect(readNavViewChoice(raw, 'i29')).toBe('organizador');
  });

  it('o destino do alternador não sai da instituição', () => {
    expect(isNavViewTarget('/t/a/administracao', 'a')).toBe(true);
    for (const bad of ['//mal.example', 'https://mal.example', '/t/b/administracao', '/t/a/..\\x', '/t/a/../../b', '/t/a/x?y=//z', '']) {
      expect(isNavViewTarget(bad, 'a'), bad).toBe(false);
    }
  });

  it('a barra do celular do organizador só tem o que a pessoa pode abrir', () => {
    const base = { tenantSlug: 'a', canCheckIn: false, canManageEvents: false, canReadParticipants: false, canReadSubmissions: false };
    expect(buildOrganizerBottomNavItems(base).map((item) => item.key)).toEqual(['dashboard']);
    const full = buildOrganizerBottomNavItems({
      tenantSlug: 'a', canCheckIn: true, canManageEvents: true, canReadParticipants: true, canReadSubmissions: true,
    });
    expect(full).toHaveLength(5);
    expect(full.every((item) => item.href.startsWith('/t/a/'))).toBe(true);
  });
});
