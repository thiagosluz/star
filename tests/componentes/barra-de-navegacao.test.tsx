/**
 * FASE 175 — a barra fina de progresso que aparece ao navegar.
 *
 * Substitui as buscas de texto da FASE 100 (`addEventListener('click', …, true)`,
 * `data-no-progress`): aqui um clique em link interno acende a barra, e os casos em
 * que ela NÃO pode acender (link externo, nova aba, âncora, a mesma página, Ctrl+clique,
 * `data-no-progress`) continuam apagados. A troca de rota completa a barra.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const rota = vi.hoisted(() => ({ atual: '/t/ufba/dashboard' }));

vi.mock('next/navigation', () => ({
  usePathname: () => rota.atual,
  useSearchParams: () => new URLSearchParams(),
}));

import {
  NavigationProgressBar,
  cancelNavigationProgress,
  startNavigationProgress,
} from '@/components/ui/navigation-progress-bar';

function link(props: Record<string, string>, texto = 'ir') {
  return (
    <a {...props} onClick={(e) => e.preventDefault()}>
      {texto}
    </a>
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  rota.atual = '/t/ufba/dashboard';
  window.history.replaceState(null, '', '/t/ufba/dashboard');
});

afterEach(() => {
  vi.useRealTimers();
});

const barra = () => screen.queryByTestId('navigation-progress-bar');

describe('F175 · barra de progresso da navegação', () => {
  it('clique em link interno acende a barra', () => {
    render(
      <>
        <NavigationProgressBar />
        {link({ href: '/t/ufba/eventos' }, 'Eventos')}
      </>,
    );
    expect(barra()).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('Eventos'));

    expect(barra()).toBeInTheDocument();
  });

  it.each([
    ['link externo', { href: 'https://exemplo.org/x' }],
    ['nova aba', { href: '/t/ufba/eventos', target: '_blank' }],
    ['âncora', { href: '#secao' }],
    ['a mesma página', { href: '/t/ufba/dashboard' }],
    ['download', { href: '/t/ufba/arquivo.csv', download: '' }],
    ['marcado data-no-progress', { href: '/t/ufba/eventos', 'data-no-progress': '' }],
    ['e-mail', { href: 'mailto:alguem@exemplo.org' }],
  ])('não acende: %s', (_caso, props) => {
    render(
      <>
        <NavigationProgressBar />
        {link(props as Record<string, string>)}
      </>,
    );

    fireEvent.click(screen.getByText('ir'));

    expect(barra()).not.toBeInTheDocument();
  });

  it('não acende com Ctrl+clique (a pessoa abriu em outra aba)', () => {
    render(
      <>
        <NavigationProgressBar />
        {link({ href: '/t/ufba/eventos' })}
      </>,
    );

    fireEvent.click(screen.getByText('ir'), { ctrlKey: true });

    expect(barra()).not.toBeInTheDocument();
  });

  it('a troca de rota completa a barra, que depois some', () => {
    const tela = render(<NavigationProgressBar />);
    act(() => startNavigationProgress());
    expect(barra()).toBeInTheDocument();

    rota.atual = '/t/ufba/eventos';
    tela.rerender(<NavigationProgressBar />);
    act(() => vi.advanceTimersByTime(50));
    act(() => vi.advanceTimersByTime(300));

    expect(barra()).not.toBeInTheDocument();
  });

  it('cancelar (navegação desistida) apaga na hora', () => {
    render(<NavigationProgressBar />);
    act(() => startNavigationProgress());

    act(() => cancelNavigationProgress());

    expect(barra()).not.toBeInTheDocument();
  });
});
