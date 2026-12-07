/**
 * FASE 188 · S8 — o bloco de chamadas diz o que a lista É hoje.
 *
 * Com todas as chamadas encerradas, a página do Congresso dizia "Chamadas abertas" e
 * "envie sua proposta": o visitante procurava um formulário que não aceita mais nada.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CallsBlock } from '@/components/events/block-calls-section';
import type { CallView } from '@/lib/proposals/call-service';

function chamada(id: string, state: CallView['state']): CallView {
  return {
    id,
    slug: id,
    title: `Chamada ${id}`,
    kindLabel: 'Palestra',
    summary: null,
    windowLabel: '1 a 30 de outubro de 2026',
    countdown: null,
    state,
    resultState: null,
  } as unknown as CallView;
}

function renderizar(calls: CallView[], content: unknown = { includeClosed: true }) {
  return render(<CallsBlock calls={calls} content={content} tenantSlug="ufba-demo" eventSlug="congresso-2026" />);
}

describe('F188 · S8 — chamadas pela situação', () => {
  it('só encerradas: sobretítulo e texto não convidam a enviar', () => {
    renderizar([chamada('a', 'CLOSED'), chamada('b', 'CLOSED')]);
    expect(screen.getByText('Chamadas encerradas')).toBeTruthy();
    expect(screen.queryByText(/envie sua proposta/)).toBeNull();
    expect(screen.getByText(/O prazo de envio terminou/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Enviar proposta/ })).toBeNull();
  });

  it('com uma aberta: convida a enviar', () => {
    renderizar([chamada('a', 'CLOSED'), chamada('b', 'OPEN')]);
    expect(screen.getByText('Chamadas abertas')).toBeTruthy();
    expect(screen.getByText(/envie sua proposta/)).toBeTruthy();
  });

  it('só agendada: "em breve" e o envio abre na data', () => {
    renderizar([chamada('a', 'SCHEDULED')]);
    expect(screen.getByText('Chamadas em breve')).toBeTruthy();
    expect(screen.getByText(/o envio abre na data indicada/)).toBeTruthy();
  });

  it('o texto escrito pelo organizador continua valendo', () => {
    renderizar([chamada('a', 'CLOSED')], { includeClosed: true, description: 'Texto do organizador.' });
    expect(screen.getByText('Texto do organizador.')).toBeTruthy();
  });
});
