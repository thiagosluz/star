/**
 * FASE 188 · S17 — escolher o estado sugere o fuso, sem passar por cima da pessoa.
 *
 *  • no formulário com o campo de fuso, trocar o estado ajusta o fuso para o da capital
 *    e diz o que fez;
 *  • se a pessoa já escolheu o fuso à mão, o estado não o troca;
 *  • no formulário sem campo de fuso (perfil da instituição), nada acontece.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CityStateFields } from '@/components/admin/city-state-fields';
import { BRAZIL_TIME_ZONES } from '@/domain/shared/time-zone-options';

function Formulario({ fuso = 'America/Sao_Paulo', comFuso = true }: { fuso?: string; comFuso?: boolean }) {
  return (
    <form>
      {comFuso ? (
        <label>
          Fuso horário
          <select name="timezone" defaultValue={fuso}>
            {BRAZIL_TIME_ZONES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <CityStateFields initialCities={[]} />
    </form>
  );
}

const estado = () => screen.getByRole('combobox', { name: /^Estado/ }) as HTMLSelectElement;
const fuso = () => screen.getByRole('combobox', { name: 'Fuso horário' }) as HTMLSelectElement;

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ municipios: [] }), { status: 200 })));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('F188 · S17 · o fuso pelo estado', () => {
  it('trocar o estado ajusta o fuso para o da capital e avisa', () => {
    render(<Formulario />);
    fireEvent.change(estado(), { target: { value: 'AC' } });
    expect(fuso().value).toBe('America/Rio_Branco');
    expect(screen.getByText(/Fuso ajustado para o horário de Rio Branco/)).toBeInTheDocument();
  });

  it('o fuso escolhido à mão não é trocado pelo estado', () => {
    render(<Formulario />);
    fireEvent.change(fuso(), { target: { value: 'America/Noronha' } });
    fireEvent.change(estado(), { target: { value: 'BA' } });
    expect(fuso().value).toBe('America/Noronha');
    expect(screen.queryByText(/Fuso ajustado/)).not.toBeInTheDocument();
  });

  it('sem campo de fuso no formulário, o estado só traz as cidades', () => {
    render(<Formulario comFuso={false} />);
    fireEvent.change(estado(), { target: { value: 'AC' } });
    expect(screen.queryByText(/Fuso ajustado/)).not.toBeInTheDocument();
  });
});
