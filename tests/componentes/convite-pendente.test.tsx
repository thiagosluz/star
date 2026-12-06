/**
 * FASE 184 — o convite pendente no seletor de instituição (ADR-652).
 *
 * A linha do convite mostrava "Entrar" desabilitado e nenhum caminho. Agora ela diz
 * onde está o link e oferece pedir o e-mail de novo; a resposta do servidor (envio
 * ou recusa com o tempo de espera) aparece na própria linha.
 */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

const reenvio = vi.hoisted(() => ({ resposta: { ok: true, message: 'Enviamos um convite novo.' } as { ok: boolean; message: string } }));

vi.mock('@/app/actions/context-actions', () => ({
  switchTenantAction: vi.fn(async () => null),
}));
vi.mock('@/app/actions/communication-actions', () => ({
  resendOwnInvitationAction: vi.fn(async () => reenvio.resposta),
}));

import { TenantSwitcher, type TenantOption } from '@/components/tenancy/tenant-switcher';

const OPCOES: TenantOption[] = [
  { tenantId: 't-1', tenantSlug: 'ufba', tenantName: 'UFBA', tenantLogoUrl: null, status: 'ACTIVE', roles: ['PARTICIPANT'], isPrivileged: false },
  { tenantId: 't-2', tenantSlug: 'ufrb', tenantName: 'UFRB', tenantLogoUrl: null, status: 'INVITED', roles: ['REVIEWER'], isPrivileged: false },
];

function linha(nome: string) {
  return screen.getByText(nome).closest('li') as HTMLElement;
}

describe('convite pendente no seletor', () => {
  it('a linha do convite explica o caminho e não oferece "Entrar"', () => {
    render(<TenantSwitcher options={OPCOES} currentSlug={null} redirectTo="/" />);

    const convite = linha('UFRB');
    expect(convite).toHaveTextContent('Convite pendente — abra o link do e-mail para aceitar.');
    expect(convite.querySelector('[data-testid="tenant-invite-resend"]')).not.toBeNull();
    expect(convite).not.toHaveTextContent('Entrar');

    // A instituição ativa continua com o botão de entrar.
    expect(linha('UFBA').querySelector('[data-testid="tenant-invite-resend"]')).toBeNull();
  });

  it('pedir o convite de novo mostra a resposta do servidor na própria linha', async () => {
    render(<TenantSwitcher options={OPCOES} currentSlug={null} redirectTo="/" />);
    await userEvent.click(screen.getByTestId('tenant-invite-resend'));
    expect(await screen.findByTestId('tenant-invite-resend-feedback')).toHaveTextContent('Enviamos um convite novo.');
  });

  it('a recusa por intervalo aparece como alerta', async () => {
    reenvio.resposta = { ok: false, message: 'O convite acabou de ser enviado. Peça de novo em 9 min.' };
    render(<TenantSwitcher options={OPCOES} currentSlug={null} redirectTo="/" />);
    await userEvent.click(screen.getByTestId('tenant-invite-resend'));
    const aviso = await screen.findByTestId('tenant-invite-resend-feedback');
    expect(aviso).toHaveAttribute('role', 'alert');
    expect(aviso).toHaveTextContent('9 min');
  });
});
