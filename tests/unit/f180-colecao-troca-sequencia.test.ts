/**
 * FASE 180 — as regras puras da coleção do evento (ADR-634), da troca de repetidas
 * com o nível da carta (ADR-635) e das missões em sequência (ADR-636).
 */
import { describe, expect, it } from 'vitest';

import {
  collectionBonusError,
  collectionMissingLabel,
  collectionProgress,
  collectionSourceRef,
} from '@/domain/gamification/card-collection-rules';
import {
  CARD_MAX_LEVEL,
  CARD_TRADE_XP,
  canTradeDuplicates,
  cardLevelLabel,
  cardTradeResultMessage,
  cardTradeXp,
  duplicatesMissingLabel,
  isCardTradeMode,
  nextCardLevel,
  tradableDuplicates,
  tradesAvailable,
} from '@/domain/gamification/card-trade-rules';
import {
  isMissionUnlocked,
  missionLockedLabel,
  missionSequenceError,
  orderLockedAfterOpen,
} from '@/domain/gamification/mission-sequence-rules';
import {
  CARD_TRIGGER_ORDER,
  cardProvenance,
  factForCardTrigger,
  factForXpSource,
} from '@/domain/gamification/gamification-facts';
import { CARD_RARITIES, NON_MISSION_XP_SOURCE_KINDS } from '@/domain/gamification/types';
import { XP_SOURCES } from '@/domain/gamification/xp-rules';

const members = [
  { id: 'a', name: 'Abertura', isSecret: false },
  { id: 'b', name: 'Plenária', isSecret: false },
  { id: 'c', name: 'Encerramento', isSecret: false },
  { id: 's', name: 'Bastidores', isSecret: true },
];

describe('F180 · coleção do evento (ADR-634)', () => {
  it('conta o que tem, lista o que falta pelo nome e esconde o nome da secreta', () => {
    const progress = collectionProgress(members, new Set(['a', 'x']));
    expect(progress).toEqual({ owned: 1, total: 4, complete: false, missing: ['Plenária', 'Encerramento'], missingSecret: 1 });
    expect(collectionMissingLabel(progress)).toBe('Faltam 3: Plenária, Encerramento e 1 carta secreta');
  });

  it('completa só com TODAS — e coleção vazia nunca está completa', () => {
    expect(collectionProgress(members, new Set(['a', 'b', 'c', 's'])).complete).toBe(true);
    expect(collectionProgress(members, new Set(['a', 'b', 'c'])).complete).toBe(false);
    expect(collectionProgress([], new Set()).complete).toBe(false);
  });

  it('o rótulo concorda com o número e some quando completa', () => {
    expect(collectionMissingLabel(collectionProgress(members, new Set(['a', 'b', 'c'])))).toBe('Falta 1: 1 carta secreta');
    expect(collectionMissingLabel(collectionProgress(members, new Set(['a', 'b', 's'])))).toBe('Falta 1: Encerramento');
    expect(
      collectionMissingLabel({ owned: 0, total: 3, complete: false, missing: [], missingSecret: 3 }),
    ).toBe('Faltam 3: 3 cartas secretas');
    expect(collectionMissingLabel(collectionProgress(members, new Set(['a', 'b', 'c', 's'])))).toBeNull();
  });

  it('a carta-bônus exige evento; outros gatilhos não são conferidos', () => {
    expect(collectionBonusError({ trigger: 'COLLECTION_COMPLETE', eventId: null })).toMatch(/Escolha o evento/);
    expect(collectionBonusError({ trigger: 'COLLECTION_COMPLETE', eventId: 'e1' })).toBeNull();
    expect(collectionBonusError({ trigger: 'MANUAL_GRANT', eventId: null })).toBeNull();
    expect(collectionSourceRef('e1')).toBe('colecao:e1');
  });

  it('o gatilho está no catálogo de fatos, leva ao álbum e não é gatilho de missão', () => {
    expect(CARD_TRIGGER_ORDER).toContain('COLLECTION_COMPLETE');
    const fact = factForCardTrigger('COLLECTION_COMPLETE');
    expect(fact?.destination?.path).toBe('/cartas');
    expect(fact?.missionEligible).toBe(false);
  });
});

describe('F180 · troca de repetidas e nível (ADR-635)', () => {
  it('a primeira cópia nunca entra: troca só com 4 ou mais', () => {
    expect([1, 3, 4, 6, 7, 10].map(tradableDuplicates)).toEqual([0, 2, 3, 5, 6, 9]);
    expect([3, 4].map(canTradeDuplicates)).toEqual([false, true]);
    expect([0, 3, 4, 6, 7, 10].map(tradesAvailable)).toEqual([0, 0, 1, 1, 2, 3]);
  });

  it('diz quanto falta para a próxima troca, ou nada quando já dá', () => {
    expect(duplicatesMissingLabel(1)).toBe('Faltam 3 repetidas para trocar');
    expect(duplicatesMissingLabel(2)).toBe('Faltam 2 repetidas para trocar');
    expect(duplicatesMissingLabel(3)).toBe('Falta 1 repetida para trocar');
    expect(duplicatesMissingLabel(4)).toBeNull();
  });

  it('o XP sobe com a raridade, em toda raridade', () => {
    const values = CARD_RARITIES.map(cardTradeXp);
    expect(values).toEqual(CARD_RARITIES.map((rarity) => CARD_TRADE_XP[rarity]));
    for (let i = 1; i < values.length; i += 1) expect(values[i]).toBeGreaterThan(values[i - 1]!);
  });

  it('o nível sobe de 1 em 1 e para no teto; o rótulo avisa o máximo', () => {
    expect([0, 1, 2, 4, 5, 9].map(nextCardLevel)).toEqual([2, 2, 3, 5, 5, 5]);
    expect(CARD_MAX_LEVEL).toBe(5);
    expect(cardLevelLabel(3)).toBe('Nv. 3');
    expect(cardLevelLabel(5)).toBe('Nv. 5 (máx.)');
    expect(cardLevelLabel(0)).toBe('Nv. 1');
  });

  it('a mensagem diz o que virou e se o nível subiu', () => {
    expect(cardTradeResultMessage({ mode: 'XP', cardName: 'Abertura', xp: 30, levelBefore: 1, levelAfter: 2 })).toBe(
      '3 cópias de “Abertura” viraram 30 XP. A carta subiu para o nível 2.',
    );
    expect(cardTradeResultMessage({ mode: 'FOIL', cardName: 'Abertura', xp: 0, levelBefore: 5, levelAfter: 5 })).toBe(
      '3 cópias de “Abertura” viraram a versão holográfica.',
    );
    expect([isCardTradeMode('XP'), isCardTradeMode('FOIL'), isCardTradeMode('POEIRA')]).toEqual([true, true, false]);
  });

  it('a troca é fonte de XP fora de missão, sem valor fixo, e o verso da holográfica diz de onde veio', () => {
    expect(NON_MISSION_XP_SOURCE_KINDS).toContain('CARD_TRADE');
    expect(XP_SOURCES.CARD_TRADE).toBe(0);
    expect(factForXpSource('CARD_TRADE')?.missionEligible).toBe(false);
    expect(cardProvenance({ source: 'CHECKIN', sourceRef: 'troca:123' })).toBe('Trocada por 3 cópias repetidas');
  });
});

describe('F180 · missões em sequência (ADR-636)', () => {
  const prerequisite = { id: 'p', name: 'Primeira presença', isActive: true, deletedAt: null };

  it('lista as travadas depois das abertas e antes das resgatadas e encerradas', () => {
    const missions = [
      { id: 'travada-1', status: 'NOT_STARTED', lockedBy: 'A' },
      { id: 'resgatada', status: 'CLAIMED', lockedBy: null },
      { id: 'aberta-1', status: 'IN_PROGRESS', lockedBy: null },
      { id: 'encerrada', status: 'EXPIRED', lockedBy: null },
      { id: 'travada-2', status: 'NOT_STARTED', lockedBy: 'B' },
      { id: 'pronta', status: 'COMPLETED', lockedBy: null },
      { id: 'encerrada-travada', status: 'EXPIRED', lockedBy: 'C' },
      { id: 'aberta-2', status: 'NOT_STARTED', lockedBy: null },
    ];

    expect(orderLockedAfterOpen(missions).map((mission) => mission.id)).toEqual([
      'aberta-1',
      'pronta',
      'aberta-2',
      'travada-1',
      'travada-2',
      'resgatada',
      'encerrada',
      'encerrada-travada',
    ]);
    expect(missions[0]!.id).toBe('travada-1');
  });

  it('trava até a anterior estar concluída; sem anterior, livre', () => {
    expect(isMissionUnlocked(null, new Set())).toBe(true);
    expect(isMissionUnlocked(prerequisite, new Set())).toBe(false);
    expect(isMissionUnlocked(prerequisite, new Set(['p']))).toBe(true);
  });

  it('anterior desativada ou excluída destrava (ninguém fica preso)', () => {
    expect(isMissionUnlocked({ ...prerequisite, isActive: false }, new Set())).toBe(true);
    expect(isMissionUnlocked({ ...prerequisite, deletedAt: new Date() }, new Set())).toBe(true);
    expect(missionLockedLabel('Primeira presença')).toBe('Libera ao concluir “Primeira presença”');
  });

  it('recusa ser anterior de si mesma, anterior inexistente e o ciclo longo', () => {
    const links = [
      { id: 'a', prerequisiteTaskId: null },
      { id: 'b', prerequisiteTaskId: 'a' },
      { id: 'c', prerequisiteTaskId: 'b' },
    ];
    expect(missionSequenceError({ id: 'a', prerequisiteTaskId: 'a' }, links)).toMatch(/dela mesma/);
    expect(missionSequenceError({ id: 'a', prerequisiteTaskId: 'zz' }, links)).toMatch(/não foi encontrada/);
    expect(missionSequenceError({ id: 'a', prerequisiteTaskId: 'c' }, links)).toMatch(/para sempre/);
    expect(missionSequenceError({ id: 'c', prerequisiteTaskId: 'a' }, links)).toBeNull();
    expect(missionSequenceError({ id: null, prerequisiteTaskId: 'c' }, links)).toBeNull();
    expect(missionSequenceError({ id: 'a', prerequisiteTaskId: null }, links)).toBeNull();
  });
});
