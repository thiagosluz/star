/** O fim do evento encerra só o que acontece nele, e nunca o que a pessoa já concluiu. */
import { describe, expect, it } from 'vitest';

import {
  closesWithEvent,
  groupMissionsByEvent,
  isEventOver,
  withEventClosure,
} from '@/domain/gamification/mission-event-rules';
import { buildMobileOpenApiSpec } from '@/domain/mobile/mobile-openapi-spec';

const state = (status: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED' | 'CLAIMED') => ({ progress: 1, target: 2, status });

describe('missão e o fim do evento', () => {
  it('depois do evento encerra presença, mas não certificado, pesquisa nem parecer', () => {
    expect(closesWithEvent('CHECKIN', 'AFTER')).toBe(true);
    expect(closesWithEvent('SPONSOR_QR', 'AFTER')).toBe(true);
    for (const trigger of ['CERTIFICATE_ISSUED', 'BONUS', 'REVIEW_COMPLETED', 'TASK_COMPLETED'] as const) {
      expect(closesWithEvent(trigger, 'AFTER'), trigger).toBe(false);
    }
  });

  it('evento cancelado encerra todas; antes, durante e sem evento, nenhuma', () => {
    expect(closesWithEvent('CERTIFICATE_ISSUED', 'CANCELED')).toBe(true);
    for (const moment of ['DRAFT', 'BEFORE', 'DURING', null] as const) {
      expect(closesWithEvent('CHECKIN', moment)).toBe(false);
    }
    expect(isEventOver('AFTER') && isEventOver('CANCELED')).toBe(true);
    expect(isEventOver('DURING')).toBe(false);
  });

  it('não toca no que já foi concluído ou resgatado', () => {
    expect(withEventClosure(state('COMPLETED'), 'CHECKIN', 'AFTER').status).toBe('COMPLETED');
    expect(withEventClosure(state('CLAIMED'), 'CHECKIN', 'CANCELED').status).toBe('CLAIMED');
    expect(withEventClosure(state('IN_PROGRESS'), 'CHECKIN', 'AFTER')).toEqual({
      progress: 1,
      target: 2,
      status: 'EXPIRED',
    });
  });

  it('agrupa por evento: em andamento, instituição e encerrados, nessa ordem', () => {
    const event = (id: string, startsAt: string, endsAt: string, over: boolean) => ({
      id,
      title: id,
      startsAt: new Date(startsAt),
      endsAt: new Date(endsAt),
      over,
    });
    const congresso = event('congresso', '2026-12-10', '2026-12-12', false);
    const semana = event('semana', '2026-11-01', '2026-11-05', false);
    const antigo = event('antigo', '2025-05-01', '2025-05-02', true);
    const recente = event('recente', '2026-06-01', '2026-06-03', true);
    const missions = [
      { id: 'a', event: antigo },
      { id: 'b', event: null },
      { id: 'c', event: congresso },
      { id: 'd', event: recente },
      { id: 'e', event: semana },
      { id: 'f', event: congresso },
      { id: 'g', event: null },
    ];

    const groups = groupMissionsByEvent(missions);

    expect(groups.map((group) => group.event?.id ?? null)).toEqual(['semana', 'congresso', null, 'recente', 'antigo']);
    expect(groups.map((group) => group.over)).toEqual([false, false, false, true, true]);
    expect(groups[1]!.missions.map((mission) => mission.id)).toEqual(['c', 'f']);
    expect(groups[2]!.missions.map((mission) => mission.id)).toEqual(['b', 'g']);
    expect(groupMissionsByEvent([])).toEqual([]);
  });

  it('o contrato da API móvel descreve o evento da missão', () => {
    const spec = JSON.stringify(buildMobileOpenApiSpec().paths['/api/mobile/v1/t/{tenantSlug}/gamificacao']);
    expect(spec).toContain('"required":["id","title","startsAt","endsAt","over"]');
  });
});
