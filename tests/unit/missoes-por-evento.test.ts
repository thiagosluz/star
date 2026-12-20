/** O fim do evento encerra só o que acontece nele, e nunca o que a pessoa já concluiu. */
import { describe, expect, it } from 'vitest';

import { closesWithEvent, isEventOver, withEventClosure } from '@/domain/gamification/mission-event-rules';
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

  it('o contrato da API móvel descreve o evento da missão', () => {
    const spec = JSON.stringify(buildMobileOpenApiSpec().paths['/api/mobile/v1/t/{tenantSlug}/gamificacao']);
    expect(spec).toContain('"required":["id","title","startsAt","endsAt","over"]');
  });
});
