/**
 * FASE 175 — o guardião de rascunho, do jeito que a pessoa esbarra nele.
 *
 * Substitui as buscas de texto das FASES 105, 106 e 107 (`e.metaKey || e.ctrlKey…`,
 * `anchor.href === window.location.href`, `allowNextPopstate`): aqui, com o rascunho
 * sujo, o clique num link interno é segurado e vira pedido de confirmação; Ctrl+clique,
 * nova aba, âncora e a mesma página passam; o rascunho limpo não segura nada; e o
 * "Voltar" do navegador também é segurado.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  KOVENO_UNSAVED_LEAVE_REQUEST_EVENT,
  allowNextPopstate,
  useUnsavedChanges,
  type UnsavedLeaveRequestDetail,
} from '@/hooks/use-unsaved-changes';

function Rascunho({ sujo, links }: { sujo: boolean; links: Record<string, string>[] }) {
  useUnsavedChanges(sujo);
  return (
    <>
      {links.map((props, i) => (
        <a key={i} {...props}>
          {`link ${i}`}
        </a>
      ))}
    </>
  );
}

let pedidos: UnsavedLeaveRequestDetail[] = [];
const ouvir = (e: Event) => pedidos.push((e as CustomEvent<UnsavedLeaveRequestDetail>).detail);

beforeEach(() => {
  pedidos = [];
  window.history.replaceState(null, '', '/t/ufba/submissoes/s-1');
  window.addEventListener(KOVENO_UNSAVED_LEAVE_REQUEST_EVENT, ouvir);
});

afterEach(() => {
  window.removeEventListener(KOVENO_UNSAVED_LEAVE_REQUEST_EVENT, ouvir);
});

/** Devolve se o clique chegou ao navegador (true) ou foi segurado pelo guardião (false). */
function clicar(texto: string, init: MouseEventInit = {}) {
  return fireEvent.click(screen.getByText(texto), init);
}

describe('F175 · guardião de rascunho', () => {
  it('rascunho sujo: o link interno é segurado e vira pedido de confirmação', () => {
    render(<Rascunho sujo links={[{ href: '/t/ufba/eventos' }]} />);

    const passou = clicar('link 0');

    expect(passou).toBe(false);
    expect(pedidos).toEqual([
      expect.objectContaining({ href: 'http://localhost:3000/t/ufba/eventos', mode: 'navigate' }),
    ]);
  });

  it('rascunho limpo: nada é segurado', () => {
    render(<Rascunho sujo={false} links={[{ href: '/t/ufba/eventos' }]} />);

    expect(clicar('link 0')).toBe(true);
    expect(pedidos).toHaveLength(0);
  });

  it.each([
    ['Ctrl+clique', { href: '/t/ufba/eventos' }, { ctrlKey: true }],
    ['botão do meio', { href: '/t/ufba/eventos' }, { button: 1 }],
    ['nova aba', { href: '/t/ufba/eventos', target: '_blank' }, {}],
    ['âncora', { href: '#autores' }, {}],
    ['a mesma página', { href: '/t/ufba/submissoes/s-1' }, {}],
    ['download', { href: '/t/ufba/arquivo.pdf', download: '' }, {}],
    ['marcado para passar', { href: '/t/ufba/eventos', 'data-bypass-unsaved-guard': '' }, {}],
  ])('rascunho sujo, mas %s não descarta nada: passa', (_caso, props, init) => {
    render(<Rascunho sujo links={[props as Record<string, string>]} />);

    clicar('link 0', init as MouseEventInit);

    expect(pedidos).toHaveLength(0);
  });

  it('o "Voltar" do navegador é segurado e a página continua onde estava', () => {
    render(<Rascunho sujo links={[]} />);
    const empilhar = vi.spyOn(window.history, 'pushState');

    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });

    expect(empilhar).toHaveBeenCalledWith(null, '', 'http://localhost:3000/t/ufba/submissoes/s-1');
    expect(pedidos).toEqual([expect.objectContaining({ mode: 'history-back' })]);
    empilhar.mockRestore();
  });

  it('depois de a pessoa confirmar, o próximo "Voltar" passa', () => {
    render(<Rascunho sujo links={[]} />);

    allowNextPopstate();
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });

    expect(pedidos).toHaveLength(0);
  });
});
