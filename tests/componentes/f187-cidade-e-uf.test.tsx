/**
 * FASE 187 — o campo de estado e cidade no navegador (ADR-669/671).
 *
 *  • o estado é uma lista das 27 UFs; a cidade sugere as cidades do estado gravado
 *    sem nenhuma busca (é o que funciona sem JavaScript);
 *  • trocar o estado busca as cidades do estado novo e limpa a cidade que não existe nele;
 *  • valor antigo que não é estado é anunciado, não escondido.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CityStateFields } from '@/components/admin/city-state-fields';

function stateSelect() {
  return screen.getByRole('combobox', { name: 'Estado' }) as HTMLSelectElement;
}
function cityInput() {
  return screen.getByRole('combobox', { name: 'Cidade' }) as HTMLInputElement;
}
function suggestions() {
  return Array.from(screen.getByTestId('city-options').querySelectorAll('option')).map((option) => option.value);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('F187 · estado e cidade', () => {
  it('o estado é a lista das 27 UFs, e as cidades do estado gravado chegam sem busca', () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    render(<CityStateFields defaultState="BA" defaultCity="Salvador" initialCities={['Feira de Santana', 'Salvador']} />);

    expect(stateSelect().options).toHaveLength(28);
    expect(stateSelect().value).toBe('BA');
    expect(cityInput().value).toBe('Salvador');
    expect(cityInput().getAttribute('list')).toBe(screen.getByTestId('city-options').id);
    expect(suggestions()).toEqual(['Feira de Santana', 'Salvador']);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('trocar o estado traz as cidades dele e limpa a cidade que não existe lá', async () => {
    const fetchSpy = vi.fn(async (url: string) => {
      expect(url).toBe('/api/localidades/municipios?uf=GO');
      return new Response(JSON.stringify({ uf: 'GO', municipios: ['Goiânia', 'Jataí'] }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchSpy);

    render(<CityStateFields defaultState="BA" defaultCity="Salvador" initialCities={['Salvador']} />);
    fireEvent.change(stateSelect(), { target: { value: 'GO' } });

    await waitFor(() => expect(suggestions()).toEqual(['Goiânia', 'Jataí']));
    expect(cityInput().value).toBe('');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('a cidade que existe no estado novo (sem acento) é mantida', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ uf: 'GO', municipios: ['Goiânia'] }), { status: 200 })),
    );

    render(<CityStateFields initialCities={[]} />);
    fireEvent.change(cityInput(), { target: { value: 'goiania' } });
    fireEvent.change(stateSelect(), { target: { value: 'GO' } });

    await waitFor(() => expect(suggestions()).toEqual(['Goiânia']));
    expect(cityInput().value).toBe('goiania');
  });

  it('valor gravado que não é estado é anunciado, e o campo pede a escolha', () => {
    vi.stubGlobal('fetch', vi.fn());
    render(<CityStateFields defaultState="Gooaiss" defaultCity="" initialCities={[]} />);

    expect(stateSelect().value).toBe('');
    expect(screen.getByText('O valor gravado, "Gooaiss", não é um estado. Escolha um da lista.')).toBeTruthy();
    expect(cityInput().placeholder).toBe('Escolha o estado primeiro');
  });
});
