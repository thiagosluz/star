/**
 * FASE 179 — o que o organizador vê e usa:
 *  • a opção "Resgatar sozinha ao concluir" aparece no formulário da missão, marcada
 *    conforme o que está gravado, e o servidor sabe que a caixa existia mesmo
 *    desmarcada (caixa desmarcada não vai no formulário);
 *  • o pacote pronto diz o que cria ANTES do clique e deixa escolher o evento.
 */
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  usePathname: () => '/t/ufba/administracao/missoes',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock('@/app/actions/gamification-pack-actions', () => ({
  applyGamificationPackAction: vi.fn(async () => ({ ok: true, message: 'ok' })),
}));

import { MissionFormFields } from '@/components/gamification/mission-form-fields';
import { GamificationPackSection } from '@/components/gamification/gamification-pack-section';
import { GAMIFICATION_PACKS } from '@/domain/gamification/gamification-packs';
import type { AdminMissionRow } from '@/lib/admin/gamification-admin-service';

function campos(mission?: Partial<AdminMissionRow>) {
  return render(
    <form>
      <MissionFormFields
        eventOptions={[]}
        cardOptions={[]}
        trackOptions={[]}
        timezone="America/Bahia"
        mission={mission as AdminMissionRow | undefined}
      />
    </form>,
  );
}

const MISSAO: Partial<AdminMissionRow> = {
  id: 'm1',
  slug: 'marco',
  name: 'Marco',
  description: null,
  kind: 'ONE_OFF',
  trigger: 'CHECKIN',
  target: { count: 1 },
  xpReward: 10,
  repeatEveryHours: 0,
  startsAt: null,
  endsAt: null,
  isActive: true,
  isVisible: true,
  displayOrder: 0,
  eventId: null,
  rewardCardTemplateId: null,
};

describe('F179 · resgate automático no formulário da missão', () => {
  it('nova missão: a caixa vem desmarcada — o resgate explícito é o padrão', () => {
    const { container } = campos();
    expect(screen.getByLabelText(/Resgatar sozinha ao concluir/)).not.toBeChecked();
    expect(container.querySelector('input[type="hidden"][name="autoClaimField"]')).not.toBeNull();
  });

  it('missão gravada com a opção: a caixa vem marcada', () => {
    campos({ ...MISSAO, autoClaim: true });
    expect(screen.getByLabelText(/Resgatar sozinha ao concluir/)).toBeChecked();
  });

  it('missão gravada sem a opção: desmarcada', () => {
    campos({ ...MISSAO, autoClaim: false });
    expect(screen.getByLabelText(/Resgatar sozinha ao concluir/)).not.toBeChecked();
  });
});

describe('F179 · pacote pronto', () => {
  it('diz o que cada pacote cria e deixa escolher a instituição ou um evento', () => {
    render(<GamificationPackSection tenantSlug="ufba" events={[{ id: 'e1', title: 'Congresso' }]} open />);

    for (const pack of GAMIFICATION_PACKS) {
      const cartao = screen.getByTestId(`gamification-pack-${pack.id}`);
      expect(cartao).toHaveTextContent(pack.label);
      expect(cartao).toHaveTextContent(`${pack.missions.length} missões`);
      expect(cartao).toHaveTextContent(pack.missions[0]!.name);
    }

    const evento = screen.getByLabelText('Vale para');
    expect(within(evento).getByRole('option', { name: 'Toda a instituição' })).toHaveValue('');
    expect(within(evento).getByRole('option', { name: 'Congresso' })).toHaveValue('e1');
    expect(screen.getByRole('button', { name: 'Aplicar pacote' })).toBeInTheDocument();
  });

  it('aberto quando o catálogo está vazio, recolhido quando já há missões', () => {
    const { rerender } = render(<GamificationPackSection tenantSlug="ufba" events={[]} open />);
    expect(screen.getByTestId('gamification-pack-section')).toHaveAttribute('open');
    rerender(<GamificationPackSection tenantSlug="ufba" events={[]} open={false} />);
    expect(screen.getByTestId('gamification-pack-section')).not.toHaveAttribute('open');
  });
});
