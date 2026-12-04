
import { describe, expect, it } from 'vitest';

import { resolveRuntimeTxOptions } from '@/lib/db/tenant-client';
import { classifyUniqueConflict } from '@/lib/events/registration-types';

describe('FASE 159 — Resiliência sob pico de abertura de inscrições (ADR-565)', () => {
  it('resolveRuntimeTxOptions aplica defaults seguros (10s) e aceita overrides por ambiente', () => {
    expect(resolveRuntimeTxOptions({})).toEqual({
      timeout: 10_000,
      maxWait: 10_000,
    });

    expect(
      resolveRuntimeTxOptions({
        DB_TX_TIMEOUT_MS: '12000',
        DB_TX_MAX_WAIT_MS: '15000',
      }),
    ).toEqual({
      timeout: 12_000,
      maxWait: 15_000,
    });
  });

  it('resolveRuntimeTxOptions descarta valores inválidos ou abaixo de 1000ms voltando ao padrão', () => {
    expect(
      resolveRuntimeTxOptions({
        DB_TX_TIMEOUT_MS: 'abc',
        DB_TX_MAX_WAIT_MS: '500',
      }),
    ).toEqual({
      timeout: 10_000,
      maxWait: 10_000,
    });
  });

  it('classifyUniqueConflict classifica registrations_live_event_user_key como already-in-event', () => {
    const prismaUniqueErr = {
      code: 'P2002',
      meta: { target: ['registrations_live_event_user_key'] },
    };
    expect(classifyUniqueConflict(prismaUniqueErr)).toBe('already-in-event');
  });

  // FASE 175: a conversão de already-in-event em DUPLICATE era provada pela busca do
  // `throw` no texto do serviço (que quebrou com CRLF). A corrida de verdade está em
  // tests/integration/event-registration.test.ts ("duplo clique na fila de espera").
});
