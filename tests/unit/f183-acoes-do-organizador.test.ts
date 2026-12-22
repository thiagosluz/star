/**
 * FASE 183 — as Server Actions confiam no servidor, não na tela.
 *
 *  • evento NOVO nasce rascunho mesmo com `status` forjado (ADR-646); a EDIÇÃO
 *    continua gravando a situação escolhida;
 *  • a atividade só aceita Rascunho, Programada ou Cancelada — "Lotada" e "Em
 *    andamento" são derivados (ADR-649);
 *  • a carga horária chega em HORAS e é gravada em minutos; texto ilegível é
 *    recusado com a frase que diz como escrever.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const saveEvent = vi.fn();
const saveActivity = vi.fn();

vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock('../../src/lib/auth/guard-action', () => {
  /** A mesma resposta nas duas portas: a do evento só acrescenta o alvo (F199). */
  const mesmaGuarda = async () => ({ ok: true, userId: 'u-1', tenantId: 't-1', principal: {} });

  return {
    guardAction: mesmaGuarda,
    guardEventAction: mesmaGuarda,
  };
});
vi.mock('../../src/lib/cache/public-read-cache', () => ({ invalidatePublicEventCacheBySlug: vi.fn() }));
vi.mock('../../src/lib/admin/catalog-service', async (original) => ({
  ...(await original<typeof import('../../src/lib/admin/catalog-service')>()),
  saveEvent: (input: unknown) => saveEvent(input),
  saveActivity: (input: unknown) => saveActivity(input),
  getEventTimeZone: async () => 'America/Bahia',
}));

const { saveActivityAction, saveEventAction } = await import('../../src/app/actions/admin-actions');

const EVENT_ID = '11111111-1111-4111-8111-111111111111';

function eventForm(extra: Record<string, string> = {}): FormData {
  const form = new FormData();
  const campos: Record<string, string> = {
    tenantSlug: 'ufba-demo',
    slug: 'congresso-2027',
    title: 'Congresso 2027',
    modality: 'IN_PERSON',
    timezone: 'America/Bahia',
    startsAt: '2027-05-10T09:00',
    endsAt: '2027-05-12T18:00',
    ...extra,
  };
  for (const [chave, valor] of Object.entries(campos)) form.set(chave, valor);
  return form;
}

function activityForm(extra: Record<string, string> = {}): FormData {
  const form = new FormData();
  const campos: Record<string, string> = {
    tenantSlug: 'ufba-demo',
    eventId: EVENT_ID,
    slug: 'abertura',
    title: 'Abertura',
    type: 'LECTURE',
    status: 'SCHEDULED',
    modality: 'IN_PERSON',
    startsAt: '2027-05-10T09:00',
    endsAt: '2027-05-10T10:30',
    workloadHours: '1,5',
    ...extra,
  };
  for (const [chave, valor] of Object.entries(campos)) form.set(chave, valor);
  return form;
}

beforeEach(() => {
  saveEvent.mockReset().mockResolvedValue({ ok: true, eventId: EVENT_ID, created: false });
  saveActivity.mockReset().mockResolvedValue({ ok: true, activityId: 'a-1' });
});

describe('evento novo nasce rascunho (ADR-646)', () => {
  it('sem situação no formulário: DRAFT', async () => {
    await saveEventAction(null, eventForm());
    expect(saveEvent).toHaveBeenCalledTimes(1);
    expect(saveEvent.mock.calls[0]?.[0]).toMatchObject({ status: 'DRAFT' });
  });

  it('com `status=REGISTRATION_OPEN` forjado: continua DRAFT', async () => {
    await saveEventAction(null, eventForm({ status: 'REGISTRATION_OPEN' }));
    expect(saveEvent.mock.calls[0]?.[0]).toMatchObject({ status: 'DRAFT' });
  });

  it('na EDIÇÃO a situação escolhida é gravada', async () => {
    await saveEventAction(null, eventForm({ eventId: EVENT_ID, status: 'REGISTRATION_OPEN' }));
    expect(saveEvent.mock.calls[0]?.[0]).toMatchObject({ status: 'REGISTRATION_OPEN', eventId: EVENT_ID });
  });
});

describe('atividade: situação escolhida e carga em horas (ADR-649)', () => {
  it('"1,5" hora vira 90 minutos', async () => {
    const estado = await saveActivityAction(null, activityForm());
    expect(estado?.ok).not.toBe(false);
    expect(saveActivity.mock.calls[0]?.[0]).toMatchObject({ workloadMinutes: 90, status: 'SCHEDULED' });
  });

  it('"2h30" vira 150 minutos', async () => {
    await saveActivityAction(null, activityForm({ workloadHours: '2h30' }));
    expect(saveActivity.mock.calls[0]?.[0]).toMatchObject({ workloadMinutes: 150 });
  });

  it('carga ilegível é recusada com a frase que ensina a escrever', async () => {
    const estado = await saveActivityAction(null, activityForm({ workloadHours: 'quatro' }));
    expect(saveActivity).not.toHaveBeenCalled();
    expect(estado).toMatchObject({ ok: false, code: 'INVALID_INPUT' });
    expect(JSON.stringify(estado)).toContain('Informe a carga horária em horas: 4, 1,5 ou 1h30.');
  });

  it.each(['FULL', 'IN_PROGRESS', 'COMPLETED'])('situação derivada "%s" não é aceita do formulário', async (status) => {
    const estado = await saveActivityAction(null, activityForm({ status }));
    expect(saveActivity).not.toHaveBeenCalled();
    expect(JSON.stringify(estado)).toContain('Escolha Rascunho, Programada ou Cancelada.');
  });

  it('cliente antigo que manda `workloadMinutes` continua funcionando', async () => {
    const form = activityForm();
    form.delete('workloadHours');
    form.set('workloadMinutes', '45');
    await saveActivityAction(null, form);
    expect(saveActivity.mock.calls[0]?.[0]).toMatchObject({ workloadMinutes: 45 });
  });
});
