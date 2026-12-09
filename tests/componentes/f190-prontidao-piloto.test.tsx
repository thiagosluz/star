/**
 * F190 — testes de comportamento de componente:
 *   1. Painel "?" minimizado livra a MobileBottomNav e Enter sem acerto local envia a busca completa.
 *   2. Formulário de resgate de 2FA abre diálogo de confirmação com os dados preenchidos.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
});

const pushMock = vi.fn();
vi.mock('next/navigation', () => ({
  usePathname: () => '/t/ufba/administracao/eventos/novo',
  useRouter: () => ({ push: pushMock, refresh: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const resetActionMock = vi.fn(async () => ({
  ok: true,
  message: 'Segundo fator desativado para pessoa@ufba.br (1 sessão encerrada).',
}));

vi.mock('@/app/actions/platform-actions', () => ({
  resetUserTwoFactorAction: (...args: unknown[]) => resetActionMock(...args),
  grantSuperAdminAction: vi.fn(async () => ({ ok: true, message: 'ok' })),
  revokeSuperAdminAction: vi.fn(async () => ({ ok: true, message: 'ok' })),
  provisionTenantAction: vi.fn(async () => ({ ok: true, message: 'ok' })),
  updateTenantProfileAction: vi.fn(async () => ({ ok: true, message: 'ok' })),
  setTenantStatusAction: vi.fn(async () => ({ ok: true, message: 'ok' })),
  updateTenantPlanAction: vi.fn(async () => ({ ok: true, message: 'ok' })),
  addTenantMemberAction: vi.fn(async () => ({ ok: true, message: 'ok' })),
}));

import { HelpContextButton } from '@/components/help/help-context-button';
import { TwoFactorRecoveryForm } from '@/components/platform/forms/two-factor-recovery-form';
import type { HelpIndexEntry } from '@/domain/help/help-rules';

const ENTRIES: HelpIndexEntry[] = [
  {
    slug: 'criar-evento',
    titulo: 'Criar um evento',
    resumo: 'Escolha um template e cadastre seu evento.',
    telas: ['/t/*/administracao/eventos/novo'],
    palavras: ['evento', 'template', 'rascunho'],
    perfis: ['organizador'],
    trilha: 1,
    abrir: '/t/{tenant}/administracao/eventos/novo',
  },
];

describe('F190 · componentes da prontidão de piloto', () => {
  it('HelpContextButton posiciona pílula minimizada acima da barra móvel e envia busca sem acerto no índice', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          slug: 'criar-evento',
          titulo: 'Criar um evento',
          resumo: 'Escolha um template.',
          passos: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(
      <HelpContextButton
        homeHref="/t/ufba/ajuda"
        tenantSlug="ufba"
        entries={ENTRIES}
        placement="mobile"
      />,
    );

    fireEvent.click(screen.getByTestId('help-context-trigger-mobile'));
    await waitFor(() => expect(screen.getByTestId('help-panel')).toBeVisible());

    fireEvent.click(screen.getByTestId('help-panel-minimize'));
    const pill = screen.getByTestId('help-panel-restore');
    expect(pill.className).toContain('bottom-20');
    expect(pill.className).toContain('lg:bottom-4');

    fireEvent.click(pill);
    const searchInput = screen.getByTestId('help-panel-search');
    const searchForm = searchInput.closest('form')!;

    // Termo ausente do índice: o submit NÃO deve ser cancelado, seguindo para a busca completa via GET.
    fireEvent.change(searchInput, { target: { value: 'certificado-termo-interno' } });
    const noMatchEvent = new Event('submit', { bubbles: true, cancelable: true });
    searchForm.dispatchEvent(noMatchEvent);
    expect(noMatchEvent.defaultPrevented).toBe(false);

    // Termo presente no índice: cancela o submit nativo e abre o guia no painel.
    fireEvent.change(searchInput, { target: { value: 'template' } });
    const matchEvent = new Event('submit', { bubbles: true, cancelable: true });
    searchForm.dispatchEvent(matchEvent);
    expect(matchEvent.defaultPrevented).toBe(true);

    fetchSpy.mockRestore();
  });

  it('TwoFactorRecoveryForm abre confirmação explícita antes de enviar ao suporte', async () => {
    resetActionMock.mockClear();
    render(<TwoFactorRecoveryForm />);

    fireEvent.change(screen.getByTestId('reset-2fa-email'), {
      target: { value: 'pessoa@ufba.br' },
    });
    fireEvent.change(screen.getByTestId('reset-2fa-reason'), {
      target: { value: 'Validado presencialmente pela coordenação' },
    });

    fireEvent.submit(screen.getByTestId('reset-2fa-form'));
    expect(resetActionMock).not.toHaveBeenCalled();

    const dialog = screen.getByTestId('reset-2fa-confirm');
    expect(dialog).toBeVisible();
    expect(dialog).toHaveTextContent('pessoa@ufba.br');

    fireEvent.click(screen.getByTestId('reset-2fa-confirm-confirm'));
    await waitFor(() => expect(resetActionMock).toHaveBeenCalledTimes(1));
  });
});
