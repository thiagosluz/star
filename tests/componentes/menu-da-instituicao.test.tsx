/**
 * FASE 175 — o menu de troca de instituição, usado pelo teclado e pelo ponteiro.
 *
 * Substitui a prova da FASE 108, que procurava `"Escape"`, `pointerdown` e
 * `usePathname` no texto do `.tsx`: um texto que continua lá mesmo quando o
 * fechamento quebra. Aqui o menu abre, fecha com Esc devolvendo o foco, fecha
 * com clique fora e fecha quando a rota muda.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const rota = vi.hoisted(() => ({ atual: '/t/ufba/dashboard' }));

vi.mock('next/navigation', () => ({
  usePathname: () => rota.atual,
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock('@/app/actions/context-actions', () => ({
  switchTenantAction: vi.fn(async () => null),
}));

import { TenantMenu, type MembershipSummary } from '@/components/tenancy/tenant-menu';

const VINCULOS: MembershipSummary[] = [
  { tenantId: 't-1', tenantSlug: 'ufba', tenantName: 'UFBA', status: 'ACTIVE', roles: ['OWNER'] },
  { tenantId: 't-2', tenantSlug: 'fiocruz', tenantName: 'Fiocruz', status: 'ACTIVE', roles: ['ADMIN'] },
  { tenantId: 't-3', tenantSlug: 'ufrb', tenantName: 'UFRB', status: 'INVITED', roles: ['REVIEWER'] },
];

function montar() {
  const tela = render(
    <div>
      <TenantMenu memberships={VINCULOS} currentSlug="ufba" label="Trocar de instituição">
        <span>Conta Demo</span>
      </TenantMenu>
      <button type="button">Fora do menu</button>
    </div>,
  );
  const gatilho = screen.getByTestId('account-tenant-menu');
  const menu = gatilho.closest('details')!;
  return { tela, gatilho, menu };
}

async function abrir(gatilho: HTMLElement) {
  await userEvent.click(gatilho);
  await waitFor(() => expect(gatilho).toHaveAttribute('aria-expanded', 'true'));
}

describe('F175 · menu da instituição', () => {
  beforeEach(() => {
    rota.atual = '/t/ufba/dashboard';
  });

  it('abre pelo gatilho e mostra cada instituição com o papel pelo NOME', async () => {
    const { gatilho, menu } = montar();
    expect(menu.open).toBe(false);

    await abrir(gatilho);

    expect(menu.open).toBe(true);
    expect(screen.getByText('Fiocruz')).toBeVisible();
    expect(screen.getByText('Administrador(a)')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Minha conta' })).toHaveAttribute('href', '/conta');
  });

  it('a instituição atual e o convite pendente não são clicáveis; as outras são', async () => {
    const { gatilho } = montar();
    await abrir(gatilho);

    expect(screen.getByRole('button', { name: /UFBA/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /UFRB.*convite pendente/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Fiocruz/ })).toBeEnabled();
  });

  it('Esc fecha e devolve o foco ao gatilho', async () => {
    const { gatilho, menu } = montar();
    await abrir(gatilho);

    await userEvent.keyboard('{Escape}');

    await waitFor(() => expect(menu.open).toBe(false));
    expect(gatilho).toHaveFocus();
  });

  it('clicar fora fecha; clicar dentro não', async () => {
    const { gatilho, menu } = montar();
    await abrir(gatilho);

    fireEvent.pointerDown(screen.getByText('Trocar de instituição', { selector: 'p' }));
    expect(menu.open).toBe(true);

    fireEvent.pointerDown(screen.getByRole('button', { name: 'Fora do menu' }));
    await waitFor(() => expect(menu.open).toBe(false));
  });

  it('mudar de rota fecha o menu aberto', async () => {
    const { tela, gatilho, menu } = montar();
    await abrir(gatilho);

    rota.atual = '/t/ufba/eventos';
    act(() => {
      tela.rerender(
        <div>
          <TenantMenu memberships={VINCULOS} currentSlug="ufba" label="Trocar de instituição">
            <span>Conta Demo</span>
          </TenantMenu>
          <button type="button">Fora do menu</button>
        </div>,
      );
    });

    await waitFor(() => expect(menu.open).toBe(false));
  });
});
