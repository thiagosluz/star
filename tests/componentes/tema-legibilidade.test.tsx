/**
 * FASE 175 — o aviso de legibilidade do tema, usado como o organizador usa.
 *
 * Antes, a única prova era o E2E da página inteira e uma busca do texto
 * `theme-legibility-warning` no `.tsx`. Aqui o componente é montado, a pessoa
 * digita as cores e o aviso aparece — ou some — pelo que ela fez.
 */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { LandingThemeFields } from '@/components/admin/landing-theme-fields';

const TEMA_LEGIVEL = {
  primaryColor: '#1d4ed8',
  secondaryColor: '',
  accentColor: '',
  backgroundColor: '#ffffff',
  textColor: '#111318',
  colorMode: 'light',
  radius: 8,
  fontFamily: 'system',
  spacing: 'comfortable',
  heroStyle: 'gradient',
  animation: 'none',
};

async function trocar(campo: string, valor: string) {
  const entrada = screen.getByLabelText(campo, { selector: 'input[type="text"], input:not([type])' });
  await userEvent.clear(entrada);
  await userEvent.type(entrada, valor);
}

describe('F175 · aviso de legibilidade do tema', () => {
  it('tema legível: nenhum aviso', () => {
    render(<LandingThemeFields theme={TEMA_LEGIVEL} />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('texto claro sobre fundo claro: o aviso aparece com a medida, enquanto a pessoa digita', async () => {
    render(<LandingThemeFields theme={TEMA_LEGIVEL} />);

    await trocar('Texto', '#eeeeee');

    const aviso = screen.getByRole('status');
    expect(aviso).toHaveTextContent(/:1/);
  });

  it('corrigir a cor tira o aviso', async () => {
    render(<LandingThemeFields theme={{ ...TEMA_LEGIVEL, textColor: '#eeeeee' }} />);
    expect(screen.getByRole('status')).toBeInTheDocument();

    await trocar('Texto', '#111318');

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
