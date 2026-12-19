/** Avisos no navegador: o convite do sino e a opção em Minha conta, como a pessoa usa. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { BrowserAlertView } from '@/components/notifications/browser-alerts-client';

const lib = vi.hoisted(() => ({
  readBrowserAlerts: vi.fn(),
  enableBrowserAlerts: vi.fn(),
  disableBrowserAlerts: vi.fn(),
  dismissPrompt: vi.fn(),
  isPromptDismissed: vi.fn(() => false),
}));
vi.mock('@/components/notifications/browser-alerts-client', () => lib);

import { BrowserAlertPrompt, BrowserAlertSetting } from '@/components/notifications/browser-alerts';

const off: BrowserAlertView = { state: 'off', publicKey: 'k', person: 'p', appActive: false };

beforeEach(() => {
  vi.clearAllMocks();
  lib.isPromptDismissed.mockReturnValue(false);
  lib.readBrowserAlerts.mockResolvedValue(off);
});

describe('convite no sino', () => {
  it('liga no clique e confirma', async () => {
    lib.enableBrowserAlerts.mockResolvedValue('on');
    render(<BrowserAlertPrompt />);
    const button = await screen.findByRole('button', { name: 'Receber avisos' });
    expect(lib.enableBrowserAlerts).not.toHaveBeenCalled();
    fireEvent.click(button);
    expect(await screen.findByText(/vão chegar neste navegador/)).toBeInTheDocument();
  });

  it('permissão recusada explica como desfazer', async () => {
    lib.enableBrowserAlerts.mockResolvedValue('blocked');
    render(<BrowserAlertPrompt />);
    fireEvent.click(await screen.findByRole('button', { name: 'Receber avisos' }));
    expect(await screen.findByText(/está bloqueando os avisos/)).toBeInTheDocument();
  });

  it('"Agora não" some e fica guardado', async () => {
    render(<BrowserAlertPrompt />);
    fireEvent.click(await screen.findByRole('button', { name: 'Agora não' }));
    expect(screen.queryByTestId('browser-alert-prompt')).toBeNull();
    expect(lib.dismissPrompt).toHaveBeenCalledTimes(1);
  });

  it.each<BrowserAlertView>([
    { ...off, state: 'on' },
    { ...off, appActive: true },
    { state: 'blocked' },
    { state: 'unavailable' },
  ])('não aparece com %o', async (view) => {
    lib.readBrowserAlerts.mockResolvedValue(view);
    render(<BrowserAlertPrompt />);
    await waitFor(() => expect(lib.readBrowserAlerts).toHaveBeenCalled());
    await Promise.resolve();
    expect(screen.queryByTestId('browser-alert-prompt')).toBeNull();
  });

  it('no iPhone, ensina a pôr na Tela de Início', async () => {
    lib.readBrowserAlerts.mockResolvedValue({ state: 'needs-install' });
    render(<BrowserAlertPrompt />);
    expect(await screen.findByText(/Adicionar à Tela de Início/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Receber avisos' })).toBeNull();
  });
});

describe('opção em Minha conta', () => {
  it('desliga e volta a oferecer', async () => {
    lib.readBrowserAlerts.mockResolvedValue({ ...off, state: 'on' });
    lib.disableBrowserAlerts.mockResolvedValue(true);
    render(<BrowserAlertSetting />);
    fireEvent.click(await screen.findByRole('button', { name: 'Desligar avisos' }));
    expect(await screen.findByRole('button', { name: 'Receber avisos' })).toBeInTheDocument();
  });

  it('falha ao desligar não finge que desligou', async () => {
    lib.readBrowserAlerts.mockResolvedValue({ ...off, state: 'on' });
    lib.disableBrowserAlerts.mockResolvedValue(false);
    render(<BrowserAlertSetting />);
    fireEvent.click(await screen.findByRole('button', { name: 'Desligar avisos' }));
    expect(await screen.findByText(/Não foi possível desligar/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Desligar avisos' })).toBeInTheDocument();
  });

  it('diz a quem usa o app por que o navegador fica quieto', async () => {
    lib.readBrowserAlerts.mockResolvedValue({ ...off, appActive: true });
    render(<BrowserAlertSetting />);
    expect(await screen.findByText(/já recebe no aplicativo/)).toBeInTheDocument();
  });
});
