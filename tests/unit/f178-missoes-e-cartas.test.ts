/**
 * FASE 178 — as regras puras de missões e cartas: o catálogo de fatos, o que a
 * pessoa lê (instrução, "como ganhar", origem no verso), a chance e o limite por
 * pessoa, e o que o formulário de missão aceita.
 */
import { describe, expect, it } from 'vitest';

import {
  CARD_TRIGGER_ORDER,
  GAMIFICATION_FACTS,
  MISSION_TRIGGER_KINDS,
  cardHowToEarn,
  cardProvenance,
  factForCardTrigger,
  missionDestination,
  missionInstruction,
} from '@/domain/gamification/gamification-facts';
import {
  buildCardTriggerCondition,
  describeCardDistribution,
  distributionFromRules,
  isUnderPerUserLimit,
  parseCardDropRules,
  passesDropChance,
} from '@/domain/gamification/card-distribution-rules';
import { missionRepeatApplies, normalizeMissionForm } from '@/domain/gamification/mission-form-rules';
import { CARD_TRIGGERS, XP_SOURCE_KINDS } from '@/domain/gamification/types';
import { XP_SOURCE_LABELS } from '@/domain/gamification/xp-rules';
import { cardBackContent } from '@/domain/gamification/card-presentation';
import { missionReadyTitle } from '@/domain/communication/notification-bell-rules';

const SEM_INGLES = /\b[A-Z]{2,}(_[A-Z]+)+\b/;

describe('catálogo de fatos (ADR-624)', () => {
  it('todo gatilho de carta e toda origem de XP têm um fato, com nome em português', () => {
    for (const trigger of CARD_TRIGGERS) expect(factForCardTrigger(trigger), trigger).not.toBeNull();
    for (const source of XP_SOURCE_KINDS) {
      expect(XP_SOURCE_LABELS[source], source).toBeTruthy();
      expect(XP_SOURCE_LABELS[source]).not.toMatch(SEM_INGLES);
    }
    expect([...CARD_TRIGGER_ORDER].sort()).toEqual([...CARD_TRIGGERS].sort());
  });

  it('os dois formulários seguem a ordem da jornada, não a do enum', () => {
    const ordem = GAMIFICATION_FACTS.map((fato) => fato.id);
    expect(ordem.indexOf('registration-confirmed')).toBeLessThan(ordem.indexOf('checkin'));
    expect(ordem.indexOf('checkin')).toBeLessThan(ordem.indexOf('certificate-issued'));
    expect(MISSION_TRIGGER_KINDS[0]).toBe('REGISTRATION_CONFIRMED');
    expect(CARD_TRIGGER_ORDER[0]).toBe('REGISTRATION_CONFIRMED');
  });

  it('a pesquisa (BONUS) é gatilho de missão; ajuste administrativo e indicação não', () => {
    expect(MISSION_TRIGGER_KINDS).toContain('BONUS');
    expect(MISSION_TRIGGER_KINDS).not.toContain('ADMIN_ADJUSTMENT');
    expect(MISSION_TRIGGER_KINDS).not.toContain('REFERRAL');
    expect(MISSION_TRIGGER_KINDS).not.toContain('REGISTRATION_REVERTED');
  });

  it('todo gatilho de missão diz o que fazer, no singular e no plural', () => {
    for (const source of MISSION_TRIGGER_KINDS) {
      expect(missionInstruction({ trigger: source, count: 1 })).not.toMatch(/\{n\}/);
      expect(missionInstruction({ trigger: source, count: 3 })).toContain('3');
    }
  });
});

describe('o que a pessoa lê', () => {
  it('a instrução da missão leva a meta, o tipo e os minutos', () => {
    expect(
      missionInstruction({ trigger: 'ACTIVITY_ATTENDANCE', count: 3, activityTypeLabel: 'Minicurso', minutes: 30 }),
    ).toMatch(/3 .* do tipo Minicurso com pelo menos 30 minutos/);
  });

  it('o destino da missão de pesquisa vai à pesquisa do evento quando há evento', () => {
    expect(missionDestination('BONUS', 'simposio')?.path).toBe('/eventos/simposio/pesquisa');
    expect(missionDestination('BONUS', null)?.path).toBe('/minhas-inscricoes');
    expect(missionDestination('SPONSOR_QR', null)).toBeNull();
  });

  it('"como ganhar" usa a condição gravada e cita a missão quando a carta é prêmio', () => {
    expect(cardHowToEarn({ trigger: 'XP_THRESHOLD', condition: { threshold: 1000 } })).toContain('1000');
    expect(cardHowToEarn({ trigger: 'STREAK', condition: { streak: 5 } })).toContain('5');
    expect(cardHowToEarn({ trigger: 'MANUAL_GRANT', condition: {}, rewardOfMission: 'Maratona' })).toBe(
      'Complete a missão “Maratona”',
    );
    for (const trigger of CARD_TRIGGERS) {
      expect(cardHowToEarn({ trigger, condition: {} })).not.toMatch(SEM_INGLES);
    }
  });

  it('o verso da carta-prêmio diz a missão, não "a organização concedeu"', () => {
    expect(cardProvenance({ source: 'MANUAL_GRANT', sourceRef: 'task:abc', missionName: 'Maratona' })).toBe(
      'Prêmio da missão “Maratona”',
    );
    expect(cardProvenance({ source: 'MANUAL_GRANT', sourceRef: 'task:abc' })).toBe('Prêmio de uma missão');
    expect(cardProvenance({ source: 'MANUAL_GRANT', sourceRef: null })).not.toMatch(/missão/);

    const verso = cardBackContent({
      rarity: 'RARE',
      trigger: 'MANUAL_GRANT',
      earnedFrom: 'Prêmio da missão “Maratona”',
      description: null,
      lore: null,
      quantity: 1,
      isFoil: false,
      level: 1,
      grantedAt: null,
      timezone: 'UTC',
    });
    expect(verso.triggerLabel).toBe('Prêmio da missão “Maratona”');
  });

  it('o sino chama para o resgate pelo nome da missão', () => {
    expect(missionReadyTitle('Maratona')).toBe('Missão concluída: resgate “Maratona”');
  });
});

describe('chance e limite por pessoa (ADR-627)', () => {
  it('sem regra gravada, a carta cai sempre e sem limite — carta antiga não muda', () => {
    expect(parseCardDropRules({})).toEqual({ chancePercent: 100, perUserLimit: null });
    expect(parseCardDropRules({ chance: 'x', perUser: 0 })).toEqual({ chancePercent: 100, perUserLimit: null });
    expect(passesDropChance(parseCardDropRules(null), 0.9999)).toBe(true);
  });

  it('a chance decide pela sorte recebida', () => {
    const regras = parseCardDropRules({ chance: 25 });
    expect(passesDropChance(regras, 0.24)).toBe(true);
    expect(passesDropChance(regras, 0.25)).toBe(false);
  });

  it('o limite conta as cópias que a pessoa já tem', () => {
    const umaPorPessoa = parseCardDropRules({ perUser: 1 });
    expect(isUnderPerUserLimit(umaPorPessoa, 0)).toBe(true);
    expect(isUnderPerUserLimit(umaPorPessoa, 1)).toBe(false);
  });

  it('o formulário recusa o que faria a carta nunca cair', () => {
    const base = { threshold: null, streak: null, level: null, chance: null, distribution: null, perUserMax: null };
    const semMeta = buildCardTriggerCondition({ ...base, trigger: 'XP_THRESHOLD' });
    expect(semMeta.ok).toBe(false);
    if (!semMeta.ok) expect(semMeta.errors[0]!.field).toBe('conditionThreshold');

    expect(buildCardTriggerCondition({ ...base, trigger: 'STREAK', streak: '1' }).ok).toBe(false);
    expect(buildCardTriggerCondition({ ...base, trigger: 'CHECKIN', chance: '0' }).ok).toBe(false);
    expect(buildCardTriggerCondition({ ...base, trigger: 'CHECKIN', distribution: 'UP_TO' }).ok).toBe(false);

    /** O campo de meta que ficou escondido para outro gatilho não é gravado. */
    expect(buildCardTriggerCondition({ ...base, trigger: 'CHECKIN', threshold: '500' })).toEqual({
      ok: true,
      condition: {},
    });
  });

  it('"uma por pessoa" com tiragem vira "só as N primeiras pessoas"', () => {
    const base = { threshold: null, streak: null, level: null, perUserMax: null };
    const gravada = buildCardTriggerCondition({ ...base, trigger: 'CHECKIN', chance: '40', distribution: 'ONCE' });
    expect(gravada).toEqual({ ok: true, condition: { chance: 40, perUser: 1 } });
    if (!gravada.ok) return;
    expect(describeCardDistribution({ condition: gravada.condition, maxSupply: 10 })).toBe(
      'cai em 40% das vezes · só as 10 primeiras pessoas',
    );
    expect(distributionFromRules(parseCardDropRules(gravada.condition))).toEqual({
      distribution: 'ONCE',
      perUserMax: null,
    });
  });
});

describe('formulário de missão (ADR-626)', () => {
  const base = {
    kind: 'ONE_OFF',
    trigger: 'CHECKIN',
    currentTrigger: null,
    repeatEveryHours: 0,
    activityType: null,
    minutes: null,
    trackId: null,
    startsAt: null,
    endsAt: null,
    invalidDates: [] as ('startsAt' | 'endsAt')[],
  };

  it('diária e semanal não repetem em horas — a repetição desfiguraria o tipo', () => {
    expect(missionRepeatApplies('DAILY')).toBe(false);
    const resultado = normalizeMissionForm({ ...base, kind: 'DAILY', repeatEveryHours: 6 });
    expect(resultado.ok && resultado.repeatEveryHours).toBe(0);
    const unica = normalizeMissionForm({ ...base, repeatEveryHours: 6 });
    expect(unica.ok && unica.repeatEveryHours).toBe(6);
  });

  it('o filtro que o gatilho não carrega é descartado', () => {
    const resultado = normalizeMissionForm({ ...base, activityType: 'MINI_COURSE', trackId: 'x', minutes: 30 });
    expect(resultado.ok && resultado.target).toEqual({ activityType: null, minutes: null, trackId: null });
    const presenca = normalizeMissionForm({ ...base, trigger: 'ACTIVITY_ATTENDANCE', activityType: 'MINI_COURSE' });
    expect(presenca.ok && presenca.target.activityType).toBe('MINI_COURSE');
  });

  it('ajuste administrativo é recusado em missão nova e mantido na antiga', () => {
    expect(normalizeMissionForm({ ...base, trigger: 'ADMIN_ADJUSTMENT' }).ok).toBe(false);
    expect(
      normalizeMissionForm({ ...base, trigger: 'ADMIN_ADJUSTMENT', currentTrigger: 'ADMIN_ADJUSTMENT' }).ok,
    ).toBe(true);
  });

  it('o fim precisa vir depois do início', () => {
    const resultado = normalizeMissionForm({
      ...base,
      startsAt: new Date('2026-12-10T10:00:00Z'),
      endsAt: new Date('2026-12-10T09:00:00Z'),
    });
    expect(resultado.ok).toBe(false);
  });
});
