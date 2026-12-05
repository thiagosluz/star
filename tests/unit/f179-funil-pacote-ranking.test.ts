import { describe, expect, it } from 'vitest';

import {
  claimReminderTitle,
  isClaimableNow,
  mergeMissionOptions,
  parseMissionOptions,
} from '@/domain/gamification/mission-options-rules';
import {
  FUNNEL_MIN_SAMPLE,
  formatRate,
  funnelBottleneck,
  funnelRates,
  isOneActionAway,
  oneActionAwayLabel,
  rankCardOwnership,
} from '@/domain/gamification/engagement-rules';
import {
  GAMIFICATION_PACKS,
  findGamificationPack,
  packAppliedMessage,
  packEventSuffix,
  planGamificationPack,
} from '@/domain/gamification/gamification-packs';
import { CARD_TRIGGER_ORDER, MISSION_TRIGGER_KINDS } from '@/domain/gamification/gamification-facts';
import { missionTriggerIsLegacy } from '@/domain/gamification/mission-form-rules';
import { rankEventXp, resolveRankingEvent } from '@/domain/gamification/leaderboard-rules';
import { ONCE_PERIOD_KEY, taskPeriodKey } from '@/domain/gamification/task-rules';

/**
 * FASE 179 — as regras puras: "pronta para resgatar" com uma régua só, a opção de
 * resgate automático, o funil que conta pessoas, os pacotes prontos e o ranking
 * por evento.
 */
const TZ = 'America/Bahia';
const NOW = new Date('2026-12-04T15:00:00Z');
const YESTERDAY = new Date('2026-12-03T15:00:00Z');
const DAILY = { kind: 'DAILY' as const, repeatEveryHours: 0, startsAt: null, endsAt: null };
const ONCE = { kind: 'ONE_OFF' as const, repeatEveryHours: 0, startsAt: null, endsAt: null };

function candidate(overrides: Partial<Parameters<typeof isClaimableNow>[0]> = {}) {
  return {
    status: 'COMPLETED' as const,
    periodKey: ONCE_PERIOD_KEY,
    schedule: ONCE,
    isActive: true,
    isVisible: true,
    deleted: false,
    ...overrides,
  };
}

describe('FASE 179 — "pronta para resgatar" é uma régua só (ADR-629)', () => {
  it('a missão de uso único concluída, ativa e visível é resgatável', () => {
    expect(isClaimableNow(candidate(), NOW, TZ)).toBe(true);
  });

  it('a diária concluída ONTEM não é mais resgatável — o painel contava essa linha', () => {
    const ontem = taskPeriodKey(DAILY, YESTERDAY, TZ);
    const hoje = taskPeriodKey(DAILY, NOW, TZ);
    expect(ontem).not.toBe(hoje);
    expect(isClaimableNow(candidate({ schedule: DAILY, periodKey: ontem }), NOW, TZ)).toBe(false);
    expect(isClaimableNow(candidate({ schedule: DAILY, periodKey: hoje }), NOW, TZ)).toBe(true);
  });

  it('missão excluída, inativa, oculta, sem chave ou não concluída não é resgatável', () => {
    expect(isClaimableNow(candidate({ deleted: true }), NOW, TZ)).toBe(false);
    expect(isClaimableNow(candidate({ isActive: false }), NOW, TZ)).toBe(false);
    expect(isClaimableNow(candidate({ isVisible: false }), NOW, TZ)).toBe(false);
    expect(isClaimableNow(candidate({ periodKey: null }), NOW, TZ)).toBe(false);
    expect(isClaimableNow(candidate({ status: 'CLAIMED' }), NOW, TZ)).toBe(false);
    expect(isClaimableNow(candidate({ status: 'IN_PROGRESS' }), NOW, TZ)).toBe(false);
  });

  it('o lembrete do painel concorda com o número e some com zero', () => {
    expect(claimReminderTitle(0)).toBeNull();
    expect(claimReminderTitle(-1)).toBeNull();
    expect(claimReminderTitle(Number.NaN)).toBeNull();
    expect(claimReminderTitle(1)).toBe('1 missão pronta para resgatar');
    expect(claimReminderTitle(2)).toBe('2 missões prontas para resgatar');
  });
});

describe('FASE 179 — resgate automático é opção gravada no metadata (ADR-630)', () => {
  it('só `true` liga; qualquer outra coisa é o padrão (resgate explícito)', () => {
    expect(parseMissionOptions({ autoClaim: true }).autoClaim).toBe(true);
    expect(parseMissionOptions({ autoClaim: 'true' }).autoClaim).toBe(false);
    expect(parseMissionOptions(null).autoClaim).toBe(false);
    expect(parseMissionOptions([]).autoClaim).toBe(false);
  });

  it('gravar a opção não apaga o que outra fase pôs no metadata', () => {
    expect(mergeMissionOptions({ outra: 1 }, { autoClaim: true })).toEqual({ outra: 1, autoClaim: true });
    expect(mergeMissionOptions({ outra: 1, autoClaim: true }, { autoClaim: false })).toEqual({ outra: 1 });
    expect(mergeMissionOptions(null, { autoClaim: false })).toEqual({});
  });
});

describe('FASE 179 — funil de engajamento conta pessoas (ADR-631)', () => {
  it('taxa sem denominador é null, e a tela mostra "—"', () => {
    expect(funnelRates({ started: 0, completed: 0, claimed: 0 })).toEqual({ completionRate: null, claimRate: null });
    expect(funnelRates({ started: 4, completed: 0, claimed: 0 })).toEqual({ completionRate: 0, claimRate: null });
    expect(formatRate(null)).toBe('—');
    expect(formatRate(0)).toBe('0%');
    expect(formatRate(2 / 3)).toBe('67%');
  });

  it('o diagnóstico exige amostra mínima e aponta o PRIMEIRO degrau que trava', () => {
    const poucos = FUNNEL_MIN_SAMPLE - 1;
    expect(funnelBottleneck({ started: poucos, completed: 0, claimed: 0 }, { autoClaim: false })).toBeNull();
    expect(funnelBottleneck({ started: 10, completed: 1, claimed: 0 }, { autoClaim: false })?.kind).toBe('COMPLETION');
    expect(funnelBottleneck({ started: 10, completed: 8, claimed: 2 }, { autoClaim: false })?.kind).toBe('CLAIM');
    expect(funnelBottleneck({ started: 10, completed: 8, claimed: 6 }, { autoClaim: false })).toBeNull();
  });

  it('com resgate automático, "concluiu e não resgatou" não sugere ligar o que já está ligado', () => {
    expect(funnelBottleneck({ started: 10, completed: 8, claimed: 2 }, { autoClaim: true })).toBeNull();
  });

  it('"a uma ação" é falta exatamente um passo numa missão de meta maior que 1', () => {
    expect(isOneActionAway({ status: 'IN_PROGRESS', progress: 2, target: 3 })).toBe(true);
    expect(isOneActionAway({ status: 'IN_PROGRESS', progress: 1, target: 3 })).toBe(false);
    expect(isOneActionAway({ status: 'COMPLETED', progress: 3, target: 3 })).toBe(false);
    /** Meta 1: "a uma ação" seria todo mundo que não começou — não é sinal. */
    expect(isOneActionAway({ status: 'IN_PROGRESS', progress: 0, target: 1 })).toBe(false);
    expect(oneActionAwayLabel(0)).toBeNull();
    expect(oneActionAwayLabel(1)).toBe('1 pessoa a uma ação de concluir');
  });

  it('cartas mais e menos obtidas não repetem carta, e as menos começam por quem ninguém tem', () => {
    const cards = [
      { id: 'a', name: 'Alfa', owners: 9 },
      { id: 'b', name: 'Beta', owners: 0 },
      { id: 'c', name: 'Gama', owners: 3 },
      { id: 'd', name: 'Delta', owners: 3 },
    ];
    const { most, least } = rankCardOwnership(cards, 2);
    expect(most.map((card) => card.id)).toEqual(['a', 'd']);
    expect(least.map((card) => card.id)).toEqual(['b', 'c']);

    const todas = rankCardOwnership(cards, 5);
    const repetidas = todas.most.filter((card) => todas.least.some((other) => other.id === card.id));
    expect(repetidas).toEqual([]);
  });
});

describe('FASE 179 — pacotes prontos (ADR-632)', () => {
  it.each(GAMIFICATION_PACKS.map((pack) => [pack.id, pack] as const))(
    '%s: só fatos que acontecem por ação de quem participa, prêmios do próprio pacote, 4 a 6 missões',
    (_id, pack) => {
      expect(pack.missions.length).toBeGreaterThanOrEqual(4);
      expect(pack.missions.length).toBeLessThanOrEqual(6);

      const cardSlugs = new Set(pack.cards.map((card) => card.slug));
      expect(cardSlugs.size).toBe(pack.cards.length);
      expect(new Set(pack.missions.map((mission) => mission.slug)).size).toBe(pack.missions.length);

      for (const mission of pack.missions) {
        expect(MISSION_TRIGGER_KINDS, mission.slug).toContain(mission.trigger);
        expect(missionTriggerIsLegacy(mission.trigger), mission.slug).toBe(false);
        expect(mission.count).toBeGreaterThanOrEqual(1);
        if (mission.rewardCard) expect(cardSlugs.has(mission.rewardCard), mission.slug).toBe(true);
      }
      for (const card of pack.cards) {
        expect(CARD_TRIGGER_ORDER, card.slug).toContain(card.trigger);
      }

      /** Toda carta de concessão manual é prêmio de alguma missão — senão ninguém a ganharia. */
      for (const card of pack.cards.filter((item) => item.trigger === 'MANUAL_GRANT')) {
        expect(pack.missions.some((mission) => mission.rewardCard === card.slug), card.slug).toBe(true);
      }
    },
  );

  it('o plano monta a condição validada e liga o prêmio ao identificador FINAL', () => {
    const pack = findGamificationPack('SIMPOSIO')!;
    const plan = planGamificationPack(pack, {
      eventId: null,
      existingCardSlugs: new Set(),
      existingMissionSlugs: new Set(),
    });
    expect(plan.cards).toHaveLength(pack.cards.length);
    expect(plan.skipped).toEqual([]);
    const guardiao = plan.cards.find((card) => card.slug === 'guardiao-do-metodo')!;
    expect(guardiao.triggerCondition).toEqual({ chance: 50, perUser: 1 });
    const presenca = plan.missions.find((mission) => mission.slug === 'presenca-tripla')!;
    expect(presenca.rewardCardSlug).toBe('veterano-do-simposio');
  });

  it('com evento, todo identificador ganha o MESMO sufixo — e o prêmio também', () => {
    const eventId = '0193aaaa-bbbb-7ccc-8ddd-eeeeffff0000';
    const suffix = packEventSuffix(eventId);
    expect(suffix).toBe('0193aaaa');
    const plan = planGamificationPack(findGamificationPack('WORKSHOP')!, {
      eventId,
      existingCardSlugs: new Set(),
      existingMissionSlugs: new Set(),
    });
    for (const item of [...plan.cards, ...plan.missions]) expect(item.finalSlug.endsWith(`-${suffix}`)).toBe(true);
    expect(plan.missions.find((mission) => mission.slug === 'do-comeco-ao-fim')?.rewardCardSlug).toBe(
      `concluinte-${suffix}`,
    );
  });

  it('aplicar de novo não cria nada: tudo que existe é pulado e relatado', () => {
    const pack = findGamificationPack('SEMANA_ACADEMICA')!;
    const plan = planGamificationPack(pack, {
      eventId: null,
      existingCardSlugs: new Set(pack.cards.map((card) => card.slug)),
      existingMissionSlugs: new Set(pack.missions.map((mission) => mission.slug)),
    });
    expect(plan.cards).toEqual([]);
    expect(plan.missions).toEqual([]);
    expect(plan.skipped).toHaveLength(pack.cards.length + pack.missions.length);
    expect(packAppliedMessage(pack.label, { cards: 0, missions: 0, skipped: plan.skipped.length })).toBe(
      'Pacote Semana Acadêmica aplicado: nada novo a criar. 10 itens já existiam e ficaram como estavam.',
    );
  });

  it('a mensagem concorda com o número e só cita o que foi criado', () => {
    expect(packAppliedMessage('Simpósio', { cards: 2, missions: 1, skipped: 0 })).toBe(
      'Pacote Simpósio aplicado: 2 cartas e 1 missão criadas.',
    );
    expect(packAppliedMessage('Workshop rápido', { cards: 1, missions: 0, skipped: 1 })).toBe(
      'Pacote Workshop rápido aplicado: 1 carta criada. 1 item já existia e ficou como estava.',
    );
    expect(packAppliedMessage('Simpósio', { cards: 5, missions: 5, skipped: 0 })).toBe(
      'Pacote Simpósio aplicado: 5 cartas e 5 missões criadas.',
    );
  });

  it('pacote desconhecido não existe', () => {
    expect(findGamificationPack('NADA')).toBeNull();
  });
});

describe('FASE 179 — ranking por evento (ADR-633)', () => {
  it('soma o saldo, tira quem ficou com zero ou negativo e desempata de forma estável', () => {
    const ranked = rankEventXp(
      [
        { userId: 'b', xp: 50 },
        { userId: 'a', xp: 50 },
        { userId: 'c', xp: 0 },
        { userId: 'd', xp: -10 },
        { userId: 'e', xp: 80 },
      ],
      10,
    );
    expect(ranked.map((row) => [row.userId, row.position])).toEqual([
      ['e', 1],
      ['a', 2],
      ['b', 3],
    ]);
    expect(rankEventXp([{ userId: 'a', xp: 5 }], 0)).toEqual([]);
  });

  it('o `?ranking=` só vale para evento oferecido', () => {
    expect(resolveRankingEvent('ev-1', ['ev-1', 'ev-2'])).toBe('ev-1');
    expect(resolveRankingEvent('ev-3', ['ev-1'])).toBeNull();
    expect(resolveRankingEvent(undefined, ['ev-1'])).toBeNull();
    expect(resolveRankingEvent('', ['ev-1'])).toBeNull();
  });
});
