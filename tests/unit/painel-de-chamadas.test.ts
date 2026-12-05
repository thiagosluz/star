/**
 * O painel de chamadas reorganizado: em que pé cada chamada está, o que fazer agora,
 * o filtro por situação e o resumo do topo — regras puras, sem navegador.
 */
import { describe, expect, it } from 'vitest';

import {
  callFilterOf,
  callPanelStatus,
  callPanelSummary,
  callWindowShortLabel,
  countPendingDecisions,
  groupCallProposals,
  isPendingDecision,
  parseCallFilter,
  type CallPanelInput,
} from '@/domain/proposals/call-panel-rules';

const BASE: CallPanelInput = {
  state: 'CLOSED',
  isPublished: true,
  proposals: 0,
  pendingDecisions: 0,
  resultState: 'SEM_RESULTADO',
  countdown: 'encerrada',
};

describe('o próximo passo de cada chamada', () => {
  it('rascunho sem nada recebido pede publicação', () => {
    const status = callPanelStatus({ ...BASE, state: 'DRAFT', isPublished: false });
    expect(status).toMatchObject({ next: 'PUBLISH_CALL', actionable: true, showResultEditor: false });
  });

  it('aberta mostra o prazo; agendada espera abrir', () => {
    expect(callPanelStatus({ ...BASE, state: 'OPEN', countdown: 'fecha em 3 dias' }).nextLabel).toBe(
      'Recebendo propostas (fecha em 3 dias)',
    );
    expect(callPanelStatus({ ...BASE, state: 'SCHEDULED' }).next).toBe('AWAIT_OPENING');
  });

  it('encerrada sem propostas não oferece o editor do resultado aberto', () => {
    const status = callPanelStatus(BASE);
    expect(status).toMatchObject({ next: 'NO_PROPOSALS', actionable: false, showResultEditor: false });
  });

  it('com propostas pendentes, espera o comitê — e conta no singular e no plural', () => {
    expect(callPanelStatus({ ...BASE, proposals: 3, pendingDecisions: 1 }).nextLabel).toBe(
      '1 proposta aguardando decisão do comitê',
    );
    const varias = callPanelStatus({ ...BASE, proposals: 3, pendingDecisions: 2 });
    expect(varias).toMatchObject({ next: 'AWAIT_DECISIONS', showResultEditor: true });
    expect(varias.nextLabel).toBe('2 propostas aguardando decisão do comitê');
  });

  it('tudo decidido é a vez de publicar; parcial no ar pede o final; final é fim', () => {
    expect(callPanelStatus({ ...BASE, proposals: 2 }).nextLabel).toBe('Pronta para publicar o resultado');
    expect(callPanelStatus({ ...BASE, proposals: 2, resultState: 'PARCIAL' }).nextLabel).toMatch(/parcial no ar/);
    expect(callPanelStatus({ ...BASE, proposals: 2, resultState: 'FINAL' })).toMatchObject({
      next: 'DONE',
      actionable: false,
    });
  });

  it('despublicar uma chamada com propostas não a devolve a "rascunho a publicar"', () => {
    const status = callPanelStatus({ ...BASE, state: 'DRAFT', isPublished: false, proposals: 2, pendingDecisions: 2 });
    expect(status.next).toBe('AWAIT_DECISIONS');
  });

  it('um aviso já escrito numa chamada sem propostas mantém o editor à vista', () => {
    expect(callPanelStatus({ ...BASE, resultState: 'RASCUNHO' }).showResultEditor).toBe(true);
  });

  it('pendente é o que ainda espera o comitê: retirada e decidida não contam', () => {
    expect(['SUBMITTED', 'UNDER_REVIEW', 'REVISION_REQUESTED'].every(isPendingDecision)).toBe(true);
    expect(['ACCEPTED', 'REJECTED', 'WITHDRAWN', 'CANCELED', 'DRAFT'].some(isPendingDecision)).toBe(false);
  });
});

describe('as propostas na ordem do trabalho', () => {
  it('pendentes primeiro, depois aceitas, depois o que saiu; grupo vazio some', () => {
    const lista = [
      { id: 'a', status: 'REJECTED' },
      { id: 'b', status: 'ACCEPTED' },
      { id: 'c', status: 'UNDER_REVIEW' },
      { id: 'd', status: 'WITHDRAWN' },
    ];
    expect(groupCallProposals(lista).map((g) => [g.key, g.items.map((i) => i.id)])).toEqual([
      ['pendentes', ['c']],
      ['aceitas', ['b']],
      ['outras', ['a', 'd']],
    ]);
    expect(groupCallProposals([{ status: 'ACCEPTED' }]).map((g) => g.label)).toEqual(['Aceitas']);
    expect(countPendingDecisions(lista)).toBe(1);
  });
});

describe('filtro e resumo', () => {
  it('a situação vem da publicação e do prazo; filtro desconhecido vira "todas"', () => {
    expect(callFilterOf({ state: 'DRAFT', isPublished: false })).toBe('rascunhos');
    expect(callFilterOf({ state: 'SCHEDULED', isPublished: true })).toBe('abertas');
    expect(callFilterOf({ state: 'CLOSED', isPublished: true })).toBe('encerradas');
    expect(parseCallFilter('abertas')).toBe('abertas');
    expect(parseCallFilter('qualquer')).toBe('todas');
    expect(parseCallFilter(undefined)).toBe('todas');
  });

  it('o resumo conta o que importa e omite o que é zero', () => {
    const chamada = (input: Partial<CallPanelInput>) => {
      const full = { ...BASE, ...input };
      return { state: full.state, isPublished: full.isPublished, status: callPanelStatus(full) };
    };
    expect(
      callPanelSummary([
        chamada({ state: 'OPEN' }),
        chamada({ proposals: 2, pendingDecisions: 1 }),
        chamada({ proposals: 1, resultState: 'FINAL' }),
        chamada({ state: 'DRAFT', isPublished: false }),
      ]),
    ).toBe('4 chamadas · 1 aberta · 1 rascunho · 1 aguardando resultado · 1 com resultado final');
    expect(callPanelSummary([chamada({})])).toBe('1 chamada · 0 abertas');
  });
});

describe('o prazo curto do cartão', () => {
  const tz = 'America/Bahia';

  it('mesmo ano: o ano aparece uma vez, e a hora só no fechamento', () => {
    expect(
      callWindowShortLabel({
        opensAt: new Date('2026-11-27T12:00:00Z'),
        closesAt: new Date('2026-12-05T14:53:00Z'),
        timeZone: tz,
      }),
    ).toBe('27/11 → 05/12/2026, 11:53');
  });

  it('anos diferentes mostram os dois; sem um dos lados, a frase muda', () => {
    expect(
      callWindowShortLabel({
        opensAt: new Date('2026-12-20T12:00:00Z'),
        closesAt: new Date('2027-01-10T12:00:00Z'),
        timeZone: tz,
      }),
    ).toBe('20/12/2026 → 10/01/2027, 09:00');
    expect(callWindowShortLabel({ opensAt: null, closesAt: new Date('2027-01-10T12:00:00Z'), timeZone: tz })).toBe(
      'até 10/01/2027, 09:00',
    );
    expect(callWindowShortLabel({ opensAt: null, closesAt: null, timeZone: tz })).toBe('sem prazo definido');
  });
});
