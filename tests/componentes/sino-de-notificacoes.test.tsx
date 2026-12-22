/**
 * FASE 176 · FASE 190 — o sino de notificações, usado como a pessoa usa:
 * busca o feed por GET com store compartilhado (1 única requisição mesmo com sidebar e
 * mobile montados juntos), abrir o painel zera o selo nas duas instâncias e desfaz se o
 * servidor recusar, Esc fecha e devolve o foco.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { NotificationFeedPayload } from '@/domain/communication/notification-bell-rules';

const marcar = vi.fn<(slug: string) => Promise<{ ok: true } | { ok: false; code: string; message: string }>>();
const carregarMock = vi.fn<(slug: string) => Promise<NotificationFeedPayload>>();

vi.mock('@/app/actions/notification-actions', () => ({
  markNotificationsSeenAction: (slug: string) => marcar(slug),
}));
vi.mock('next/navigation', () => ({
  usePathname: () => '/t/ufba/dashboard',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));

import { NotificationBell } from '@/components/shell/notification-bell';
import { resetNotificationBellStoreForTests } from '@/components/shell/notification-bell-store';

const AGORA = new Date().toISOString();

function feed(newCount: number, itens = 2): NotificationFeedPayload {
  return {
    newCount,
    items: [
      { id: 'carta:1', kind: 'CARD' as const, title: 'Você ganhou a carta Pioneira', detail: null, href: '/t/ufba/cartas/pioneira', at: AGORA, isNew: newCount > 0 },
      { id: 'recado:1', kind: 'WAITLIST' as const, title: 'Você saiu da lista de espera', detail: 'Simpósio', href: '/t/ufba/minhas-mensagens', at: AGORA, isNew: false },
    ].slice(0, itens),
  };
}

const botao = () => screen.getByTestId('notification-bell-sidebar');

let fetchSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  resetNotificationBellStoreForTests();
  carregarMock.mockReset();
  marcar.mockReset();
  fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    const slugMatch = url.match(/\/api\/t\/([^/]+)\/notificacoes/);
    const slug = slugMatch ? decodeURIComponent(slugMatch[1]!) : 'ufba';
    const data = await carregarMock(slug);
    return new Response(JSON.stringify({ ok: true, ...data }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  });
});

afterEach(() => {
  resetNotificationBellStoreForTests();
  fetchSpy.mockRestore();
});

describe('F176 · sino de notificações', () => {
  it('mostra quantas novidades há — no selo e no nome do botão', async () => {
    carregarMock.mockResolvedValue(feed(3));
    render(<NotificationBell tenantSlug="ufba" placement="sidebar" />);

    await waitFor(() => expect(screen.getByTestId('notification-bell-sidebar-badge')).toHaveTextContent('3'));
    expect(botao()).toHaveAccessibleName('Notificações: 3 novas');
    expect(carregarMock).toHaveBeenCalledWith('ufba');
  });

  it('sidebar e mobile juntos fazem UMA única requisição GET e compartilham o estado', async () => {
    carregarMock.mockResolvedValue(feed(4));
    marcar.mockResolvedValue({ ok: true });

    render(
      <div>
        <NotificationBell tenantSlug="ufba" placement="sidebar" />
        <NotificationBell tenantSlug="ufba" placement="mobile" />
      </div>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('notification-bell-sidebar-badge')).toHaveTextContent('4');
      expect(screen.getByTestId('notification-bell-mobile-badge')).toHaveTextContent('4');
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0]?.[0]).toBe('/api/t/ufba/notificacoes');

    fireEvent.click(botao());

    expect(screen.queryByTestId('notification-bell-sidebar-badge')).not.toBeInTheDocument();
    expect(screen.queryByTestId('notification-bell-mobile-badge')).not.toBeInTheDocument();
    await waitFor(() => expect(marcar).toHaveBeenCalledTimes(1));
  });

  it('abrir mostra a lista, zera o selo na hora e avisa o servidor', async () => {
    carregarMock.mockResolvedValue(feed(2));
    marcar.mockResolvedValue({ ok: true });
    render(<NotificationBell tenantSlug="ufba" placement="sidebar" />);
    await waitFor(() => expect(screen.getByTestId('notification-bell-sidebar-badge')).toBeInTheDocument());

    fireEvent.click(botao());

    expect(screen.queryByTestId('notification-bell-sidebar-badge')).not.toBeInTheDocument();
    expect(botao()).toHaveAttribute('aria-expanded', 'true');
    const link = screen.getByTestId('notification-item-card');
    expect(link).toHaveAttribute('href', '/t/ufba/cartas/pioneira');
    expect(link).toHaveAccessibleName(/^Carta: Você ganhou a carta Pioneira agora · nova$/);
    /** O que era novo continua destacado enquanto o painel está aberto. */
    expect(screen.getByTestId('notification-item-card')).toHaveAttribute('data-new', 'true');
    await waitFor(() => expect(marcar).toHaveBeenCalledWith('ufba'));
  });

  it('se o servidor recusar, o selo volta ao número que tinha', async () => {
    carregarMock.mockResolvedValue(feed(2));
    marcar.mockResolvedValue({ ok: false, code: 'INTERNAL', message: 'falhou' });
    render(<NotificationBell tenantSlug="ufba" placement="sidebar" />);
    await waitFor(() => expect(screen.getByTestId('notification-bell-sidebar-badge')).toBeInTheDocument());

    fireEvent.click(botao());

    await waitFor(() => expect(screen.getByTestId('notification-bell-sidebar-badge')).toHaveTextContent('2'));
  });

  it('sem novidade, abrir não chama o servidor; Esc fecha e devolve o foco ao botão', async () => {
    carregarMock.mockResolvedValue(feed(0));
    render(<NotificationBell tenantSlug="ufba" placement="sidebar" />);
    await waitFor(() => expect(carregarMock).toHaveBeenCalled());
    await waitFor(() => expect(botao()).toHaveAccessibleName('Notificações'));

    fireEvent.click(botao());
    expect(screen.getByTestId('notification-bell-sidebar-panel')).toBeInTheDocument();
    expect(marcar).not.toHaveBeenCalled();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('notification-bell-sidebar-panel')).not.toBeInTheDocument();
    expect(botao()).toHaveFocus();
  });

  it('lista vazia diz o que costuma aparecer ali', async () => {
    carregarMock.mockResolvedValue(feed(0, 0));
    render(<NotificationBell tenantSlug="ufba" placement="sidebar" />);
    await waitFor(() => expect(carregarMock).toHaveBeenCalled());

    await act(async () => {
      fireEvent.click(botao());
    });
    expect(screen.getByTestId('notification-bell-sidebar-empty')).toHaveTextContent(/Nada de novo/);
  });

  it('a novidade que chega com a tela aberta aparece quando a janela volta ao foco', async () => {
    carregarMock.mockResolvedValueOnce(feed(0)).mockResolvedValueOnce(feed(1));
    render(<NotificationBell tenantSlug="ufba" placement="sidebar" />);
    await waitFor(() => expect(carregarMock).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('notification-bell-sidebar-badge')).not.toBeInTheDocument();

    fireEvent.focus(window);

    await waitFor(() => expect(screen.getByTestId('notification-bell-sidebar-badge')).toHaveTextContent('1'));
  });

  it('resposta HTTP de erro descarta o body stream para não prender networkidle', async () => {
    const cancel = vi.fn().mockResolvedValue(undefined);
    fetchSpy.mockResolvedValueOnce({
      ok: false,
      status: 403,
      body: { cancel } as unknown as ReadableStream<Uint8Array>,
    } as unknown as Response);

    render(<NotificationBell tenantSlug="ufba" placement="sidebar" />);

    await waitFor(() => expect(cancel).toHaveBeenCalledTimes(1));
  });
});
