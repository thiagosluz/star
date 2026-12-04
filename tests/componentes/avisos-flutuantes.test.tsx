/**
 * FASE 175 — os avisos flutuantes (toast), vistos por quem usa e por quem ouve.
 *
 * Substitui as buscas de texto da FASE 160 (`aria-live="polite"`,
 * `useSyncExternalStore`): aqui o aviso aparece numa região que o leitor de tela
 * anuncia, o erro é `alert`, o mesmo aviso repetido não empilha, passar o mouse
 * segura o aviso e o botão fecha.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Toaster, toast } from '@/components/ui/toast';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  act(() => toast.clear());
  vi.useRealTimers();
});

describe('F175 · avisos flutuantes', () => {
  it('o aviso aparece numa região anunciada; sucesso é status, erro é alerta', () => {
    render(<Toaster />);
    const regiao = screen.getByTestId('koveno-toaster');
    expect(regiao).toHaveAttribute('aria-live', 'polite');

    act(() => {
      toast.success('Link copiado');
      toast.error('Não foi possível salvar', { description: 'Tente de novo.' });
    });

    expect(within(regiao).getByRole('status')).toHaveTextContent('Link copiado');
    expect(within(regiao).getByRole('alert')).toHaveTextContent('Não foi possível salvarTente de novo.');
  });

  it('o mesmo aviso disparado duas vezes seguidas aparece uma vez só', () => {
    render(<Toaster />);

    act(() => {
      toast.success('Link copiado');
      toast.success('Link copiado');
    });

    expect(screen.getAllByTestId('koveno-toast')).toHaveLength(1);
  });

  it('no máximo quatro ao mesmo tempo: o mais antigo sai', () => {
    render(<Toaster />);

    act(() => {
      for (const n of [1, 2, 3, 4, 5]) toast.info(`Aviso ${n}`);
    });

    const textos = screen.getAllByTestId('koveno-toast').map((aviso) => aviso.textContent);
    expect(textos).toHaveLength(4);
    expect(textos.join(' ')).not.toContain('Aviso 1');
  });

  it('some sozinho, mas não enquanto o mouse está em cima', () => {
    render(<Toaster />);
    act(() => {
      toast.info('Salvo', { durationMs: 3_000 });
    });
    const aviso = screen.getByTestId('koveno-toast');

    fireEvent.mouseEnter(aviso);
    act(() => vi.advanceTimersByTime(10_000));
    expect(screen.getByTestId('koveno-toast')).toBeInTheDocument();

    fireEvent.mouseLeave(aviso);
    act(() => vi.advanceTimersByTime(3_000));
    expect(screen.queryByTestId('koveno-toast')).not.toBeInTheDocument();
  });

  it('o botão de fechar tira o aviso na hora', () => {
    render(<Toaster />);
    act(() => {
      toast.warning('Prazo amanhã');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Fechar notificação' }));

    expect(screen.queryByTestId('koveno-toast')).not.toBeInTheDocument();
  });
});
