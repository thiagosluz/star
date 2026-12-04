/**
 * FASE 175 — a navegação rápida (Ctrl+K), usada pelo teclado.
 *
 * Substitui as buscas de texto da FASE 161 (`metaKey || event.ctrlKey`, `<dialog>`):
 * aqui o atalho abre, a busca ignora acento, as setas escolhem, o Enter navega e o
 * mesmo atalho fecha.
 */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const navegacao = vi.hoisted(() => ({ push: vi.fn(), rota: '/t/ufba/dashboard' }));

vi.mock('next/navigation', () => ({
  usePathname: () => navegacao.rota,
  useRouter: () => ({ push: navegacao.push, refresh: vi.fn(), prefetch: vi.fn() }),
}));

import { CommandPalette, openCommandPalette } from '@/components/shell/command-palette';

const DESTINOS = [
  { id: 'eventos', label: 'Eventos', href: '/t/ufba/administracao/eventos', group: 'Organização' },
  { id: 'certificados', label: 'Certificados', href: '/t/ufba/certificados', group: 'Participante' },
  { id: 'cracha', label: 'Meu crachá', href: '/t/ufba/meu-cracha', group: 'Participante' },
];

beforeAll(() => {
  // O jsdom não implementa o modal do <dialog>; o componente só precisa que ele abra e feche.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
});

beforeEach(() => {
  navegacao.push.mockClear();
  navegacao.rota = '/t/ufba/dashboard';
});

describe('F175 · navegação rápida', () => {
  it('fechada não ocupa nada; Ctrl+K abre com o foco na busca', async () => {
    render(<CommandPalette items={DESTINOS} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await userEvent.keyboard('{Control>}k{/Control}');

    expect(screen.getByRole('dialog', { name: 'Navegação rápida' })).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Buscar tela ou módulo' })).toHaveFocus();
  });

  it('a busca ignora acento e mostra só o que casa', async () => {
    render(<CommandPalette items={DESTINOS} />);
    await userEvent.keyboard('{Control>}k{/Control}');

    await userEvent.type(screen.getByRole('searchbox'), 'cracha');

    expect(screen.getAllByRole('option').map((opcao) => opcao.textContent)).toEqual([
      expect.stringContaining('Meu crachá'),
    ]);
  });

  it('as setas escolhem e o Enter navega para o destino escolhido', async () => {
    render(<CommandPalette items={DESTINOS} />);
    await userEvent.keyboard('{Control>}k{/Control}');

    await userEvent.keyboard('{ArrowDown}{Enter}');

    expect(navegacao.push).toHaveBeenCalledWith('/t/ufba/certificados');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('busca sem resultado diz o que procurou', async () => {
    render(<CommandPalette items={DESTINOS} />);
    await userEvent.keyboard('{Control>}k{/Control}');

    await userEvent.type(screen.getByRole('searchbox'), 'xyz');

    expect(screen.queryByRole('option')).not.toBeInTheDocument();
    expect(screen.getByText(/Nenhum destino encontrado para .xyz./)).toBeInTheDocument();
  });

  it('o mesmo atalho fecha, e o botão do menu também abre', async () => {
    render(<CommandPalette items={DESTINOS} />);
    await userEvent.keyboard('{Control>}k{/Control}');
    await userEvent.keyboard('{Control>}k{/Control}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    openCommandPalette();
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('no evento, os atalhos do evento entram primeiro', async () => {
    navegacao.rota = '/t/ufba/administracao/eventos/0a1b2c3d-0000-4000-8000-000000000001';
    render(<CommandPalette items={DESTINOS} />);
    await userEvent.keyboard('{Control>}k{/Control}');

    const primeira = screen.getAllByRole('option')[0]!;
    expect(primeira.getAttribute('data-href')).toContain('/administracao/eventos/0a1b2c3d-0000-4000-8000-000000000001');
  });
});
