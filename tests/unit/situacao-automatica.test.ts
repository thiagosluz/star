import { describe, expect, it } from 'vitest';

import { JOB_CATALOG, cronIntervalMinutes } from '../../src/domain/platform/job-catalog';
import {
  CALL_EVENT_STATUSES,
  LEGACY_SUBMISSION_EVENT_STATUSES,
  LIVE_EVENT_STATUSES,
  deriveEventStatus,
  type EventStatus,
} from '../../src/domain/events/event-rules';
import {
  CLOCK_DRIVEN_STATUSES,
  EVENT_STATUS_SEQUENCE,
  scheduledEventStatus,
} from '../../src/domain/events/event-status-schedule';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  A SITUAÇÃO PELO RELÓGIO (FASE 181) — só para a frente, só o que a data declara
 * ═══════════════════════════════════════════════════════════════════════════════
 */
const opens = new Date('2026-12-01T12:00:00.000Z');
const closes = new Date('2026-12-10T12:00:00.000Z');
const starts = new Date('2026-12-15T12:00:00.000Z');
const ends = new Date('2026-12-17T21:00:00.000Z');

function event(status: EventStatus, window: { opens?: Date | null; closes?: Date | null } = {}) {
  return {
    status,
    startsAt: starts,
    endsAt: ends,
    registrationOpensAt: window.opens === undefined ? opens : window.opens,
    registrationClosesAt: window.closes === undefined ? closes : window.closes,
  };
}

const at = (iso: string) => new Date(iso);

describe('scheduledEventStatus — o ciclo de vida avança com o relógio', () => {
  it('percorre a sequência inteira, um marco de cada vez', () => {
    expect(scheduledEventStatus(event('PUBLISHED'), at('2026-11-30T00:00:00Z'))).toBeNull();
    expect(scheduledEventStatus(event('PUBLISHED'), at('2026-12-01T12:00:00Z'))).toBe('REGISTRATION_OPEN');
    expect(scheduledEventStatus(event('REGISTRATION_OPEN'), at('2026-12-10T12:00:01Z'))).toBe('REGISTRATION_CLOSED');
    expect(scheduledEventStatus(event('REGISTRATION_CLOSED'), at('2026-12-15T12:00:00Z'))).toBe('IN_PROGRESS');
    expect(scheduledEventStatus(event('IN_PROGRESS'), at('2026-12-17T21:00:01Z'))).toBe('FINISHED');
  });

  it('pula marcos perdidos: o evento esquecido em PUBLISHED vai direto para FINISHED', () => {
    expect(scheduledEventStatus(event('PUBLISHED'), at('2027-01-01T00:00:00Z'))).toBe('FINISHED');
    expect(scheduledEventStatus(event('REGISTRATION_OPEN'), at('2026-12-16T00:00:00Z'))).toBe('IN_PROGRESS');
  });

  it('o fim do evento é exclusivo do instante: no último milissegundo ainda está em andamento', () => {
    expect(scheduledEventStatus(event('IN_PROGRESS'), ends)).toBeNull();
  });

  it('nunca recua: encerrar ou fechar antes da data é decisão da organização', () => {
    /** Encerrado antes de começar: deriveEventStatus diria "Inscrições abertas". */
    expect(deriveEventStatus(event('FINISHED'), at('2026-12-05T00:00:00Z'))).toBe('REGISTRATION_OPEN');
    expect(scheduledEventStatus(event('FINISHED'), at('2026-12-05T00:00:00Z'))).toBeNull();

    /** Inscrições fechadas antes do prazo: continuam fechadas. */
    expect(deriveEventStatus(event('REGISTRATION_CLOSED'), at('2026-12-05T00:00:00Z'))).toBe('REGISTRATION_OPEN');
    expect(scheduledEventStatus(event('REGISTRATION_CLOSED'), at('2026-12-05T00:00:00Z'))).toBeNull();

    /** Inscrições abertas antes da janela: não voltam a "Publicado". */
    expect(scheduledEventStatus(event('REGISTRATION_OPEN'), at('2026-11-20T00:00:00Z'))).toBeNull();

    /** Em andamento antes da hora (abriu o credenciamento cedo): fica. */
    expect(scheduledEventStatus(event('IN_PROGRESS'), at('2026-12-12T00:00:00Z'))).toBeNull();
  });

  it('sem janela declarada, não abre nem fecha inscrições por conta própria', () => {
    const vitrine = event('PUBLISHED', { opens: null, closes: null });
    expect(deriveEventStatus(vitrine, at('2026-12-05T00:00:00Z'))).toBe('REGISTRATION_OPEN');
    expect(scheduledEventStatus(vitrine, at('2026-12-05T00:00:00Z'))).toBeNull();

    /** Começar e terminar não dependem de declaração. */
    expect(scheduledEventStatus(vitrine, at('2026-12-16T00:00:00Z'))).toBe('IN_PROGRESS');
    expect(scheduledEventStatus(vitrine, at('2026-12-18T00:00:00Z'))).toBe('FINISHED');

    /** Aberta sem prazo de fechamento: segue aberta até o evento começar. */
    const semFim = event('REGISTRATION_OPEN', { closes: null });
    expect(scheduledEventStatus(semFim, at('2026-12-14T00:00:00Z'))).toBeNull();
  });

  it('rascunho, cancelado e arquivado: o relógio não toca', () => {
    for (const status of ['DRAFT', 'CANCELED', 'ARCHIVED'] as const) {
      expect(scheduledEventStatus(event(status), at('2027-06-01T00:00:00Z'))).toBeNull();
      expect(CLOCK_DRIVEN_STATUSES as readonly string[]).not.toContain(status);
      expect(EVENT_STATUS_SEQUENCE as readonly string[]).not.toContain(status);
    }
  });

  it('é idempotente: aplicar o alvo e perguntar de novo responde nada a fazer', () => {
    const now = at('2026-12-16T00:00:00Z');
    const target = scheduledEventStatus(event('PUBLISHED'), now);
    expect(target).toBe('IN_PROGRESS');
    expect(scheduledEventStatus(event(target!), now)).toBeNull();
  });
});

describe('a rotina no catálogo', () => {
  it('roda de 15 em 15 minutos e conta eventos atualizados', () => {
    const job = JOB_CATALOG['event-status'];
    expect(cronIntervalMinutes(job.pattern)).toBe(15);
    expect(job.cadenceLabel).toBe('de 15 em 15 minutos');
    expect(job.itemsLabel).toBe('eventos atualizados');
    expect(job.external).toBeUndefined();
  });
});

describe('o que a rotina escreve continua "no ar" para as telas', () => {
  it('toda situação do relógio antes de FINISHED conta como evento no ar', () => {
    for (const status of CLOCK_DRIVEN_STATUSES) {
      if (status === 'FINISHED') continue;
      expect(LIVE_EVENT_STATUSES as readonly string[]).toContain(status);
    }
    expect(LIVE_EVENT_STATUSES as readonly string[]).not.toContain('FINISHED');
  });

  it('fechar a inscrição do público não fecha a porta do autor', () => {
    expect(LEGACY_SUBMISSION_EVENT_STATUSES as readonly string[]).toContain('REGISTRATION_CLOSED');
    expect(LEGACY_SUBMISSION_EVENT_STATUSES as readonly string[]).not.toContain('IN_PROGRESS');
    for (const status of CLOCK_DRIVEN_STATUSES) {
      expect(CALL_EVENT_STATUSES as readonly string[]).toContain(status);
    }
  });
});
