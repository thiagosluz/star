/**
 * FASE 175 — a barra de filtros do comitê, usada como o chair usa.
 *
 * Substitui as buscas de texto das FASES 99, 100 e 101 (`useTransition`, `setTimeout`,
 * `e.key === '/'`, `targetUrl === currentUrl`): aqui a busca espera a pessoa parar de
 * digitar, o select filtra na hora, "/" leva à busca, Esc limpa, e a URL igual à
 * atual não navega de novo.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const navegacao = vi.hoisted(() => ({ replace: vi.fn(), busca: '' }));

vi.mock('next/navigation', () => ({
  usePathname: () => '/t/ufba/comite',
  useSearchParams: () => new URLSearchParams(navegacao.busca),
  useRouter: () => ({ replace: navegacao.replace, push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));

import { ComiteFilterBar } from '@/components/review/comite-filter-bar';

const EVENTOS = [
  { id: 'ev-1', title: 'Simpósio' },
  { id: 'ev-2', title: 'Congresso' },
];

function montar(extra: Partial<Parameters<typeof ComiteFilterBar>[0]> = {}) {
  return render(
    <>
      <ComiteFilterBar
        tenantSlug="ufba"
        events={EVENTOS}
        initialBusca=""
        initialEvento=""
        initialStatus=""
        hasActiveFilters={false}
        {...extra}
      />
      <p>fora</p>
    </>,
  );
}

const busca = () => screen.getByTestId('comite-search-input');

beforeEach(() => {
  vi.useFakeTimers();
  navegacao.replace.mockClear();
  navegacao.busca = '';
});

afterEach(() => {
  vi.useRealTimers();
});

describe('F175 · filtros do comitê', () => {
  it('a busca só navega quando a pessoa para de digitar', () => {
    montar();

    fireEvent.change(busca(), { target: { value: 'ma' } });
    act(() => vi.advanceTimersByTime(100));
    fireEvent.change(busca(), { target: { value: 'malária' } });
    act(() => vi.advanceTimersByTime(299));
    expect(navegacao.replace).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(1));
    expect(navegacao.replace).toHaveBeenCalledTimes(1);
    expect(navegacao.replace).toHaveBeenCalledWith('/t/ufba/comite?busca=mal%C3%A1ria', { scroll: false });
  });

  it('trocar o evento ou a situação filtra na hora, guardando o outro filtro', () => {
    navegacao.busca = 'status=READY';
    montar({ initialStatus: 'READY' });

    fireEvent.change(screen.getByTestId('comite-event-filter'), { target: { value: 'ev-2' } });

    expect(navegacao.replace).toHaveBeenCalledWith('/t/ufba/comite?status=READY&evento=ev-2', { scroll: false });
  });

  it('a URL igual à atual não navega de novo', () => {
    navegacao.busca = 'evento=ev-1';
    montar({ initialEvento: 'ev-1' });

    fireEvent.submit(busca().closest('form')!);

    expect(navegacao.replace).not.toHaveBeenCalled();
  });

  it('"/" leva o foco à busca; Esc com texto limpa e navega', () => {
    navegacao.busca = 'busca=x';
    montar({ initialBusca: 'x' });

    fireEvent.keyDown(window, { key: '/' });
    expect(busca()).toHaveFocus();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(busca()).toHaveValue('');
    expect(navegacao.replace).toHaveBeenCalledWith('/t/ufba/comite', { scroll: false });
  });

  it('"/" digitado dentro de um campo não rouba o foco', () => {
    montar();
    const evento = screen.getByTestId('comite-event-filter');
    evento.focus();

    fireEvent.keyDown(window, { key: '/' });

    expect(evento).toHaveFocus();
  });

  it('com filtro ativo, oferece "Limpar filtros" de volta à fila inteira', () => {
    montar({ hasActiveFilters: true });

    expect(screen.getByRole('link', { name: /Limpar filtros/ })).toHaveAttribute('href', '/t/ufba/comite');
  });
});
