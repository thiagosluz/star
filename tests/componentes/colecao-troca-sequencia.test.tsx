/**
 * FASE 180 — o que a pessoa vê e usa:
 *  • a coleção do evento no álbum diz quanto tem, o prêmio e o que falta pelo nome;
 *  • a troca de repetidas só oferece os botões quando há 3 repetidas além da
 *    primeira, manda o modo escolhido, mostra o nível e a resposta do servidor;
 *  • a missão travada diz o que a libera e não oferece "ir fazer";
 *  • o formulário de missão tem "Libera depois de", com a anterior gravada marcada.
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  usePathname: () => '/t/ufba/cartas',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock('@/components/gamification/celebration', () => ({ celebrate: vi.fn() }));

import { AlbumCollections } from '@/components/gamification/album-collections';
import { CardTradeSection } from '@/components/gamification/card-trade-section';
import { MissionList, type MissionItem } from '@/components/gamification/mission-list';
import { MissionFormFields } from '@/components/gamification/mission-form-fields';
import type { AlbumCollection } from '@/lib/gamification/card-service';
import type { AdminMissionRow } from '@/lib/admin/gamification-admin-service';

const COLECAO: AlbumCollection = {
  eventId: 'e1',
  eventTitle: 'Congresso de Saúde',
  progress: { owned: 4, total: 6, complete: false, missing: ['Plenária'], missingSecret: 1 },
  missingLabel: 'Faltam 2: Plenária e 1 carta secreta',
  bonusNames: ['Colecionador do Congresso'],
  bonusOwned: false,
};

describe('F180 · coleção no álbum', () => {
  it('mostra 4 de 6, a barra com o valor, o prêmio e o que falta', () => {
    render(<AlbumCollections collections={[COLECAO]} />);
    const card = screen.getByTestId('album-collection-e1');
    expect(within(card).getByTestId('collection-count')).toHaveTextContent('4 de 6');
    const bar = within(card).getByRole('progressbar');
    expect(bar).toHaveAttribute('value', '4');
    expect(bar).toHaveAttribute('max', '6');
    expect(within(card).getByTestId('collection-missing')).toHaveTextContent(
      'Complete para ganhar Colecionador do Congresso. Faltam 2: Plenária e 1 carta secreta.',
    );
  });

  it('completa com o bônus diz que ganhou; sem coleções não desenha nada', () => {
    const { container, rerender } = render(<AlbumCollections collections={[]} />);
    expect(container).toBeEmptyDOMElement();
    rerender(
      <AlbumCollections
        collections={[{ ...COLECAO, progress: { ...COLECAO.progress, owned: 6, complete: true }, missingLabel: null, bonusOwned: true }]}
      />,
    );
    expect(screen.getByTestId('collection-done')).toHaveTextContent('Coleção completa — você ganhou Colecionador do Congresso.');
  });
});

describe('F180 · troca de repetidas', () => {
  function section(plainQuantity: number, level = 1, action = vi.fn(async () => ({ ok: true as const, message: 'Trocado.' }))) {
    render(
      <CardTradeSection
        tenantSlug="ufba"
        cardSlug="abertura"
        userCardId="uc1"
        plainQuantity={plainQuantity}
        level={level}
        xp={30}
        action={action}
      />,
    );
    return action;
  }

  it('com 3 cópias não há botão: diz quanto falta (a primeira nunca entra)', () => {
    section(3);
    expect(screen.queryByTestId('trade-for-xp')).toBeNull();
    expect(screen.getByTestId('trade-missing')).toHaveTextContent('Falta 1 repetida para trocar');
    expect(screen.getByTestId('card-duplicates')).toHaveTextContent('2 cópias repetidas.');
  });

  it('com 4 cópias envia o modo escolhido e mostra a resposta; o nível aparece', async () => {
    const action = section(4, 2);
    expect(screen.getByTestId('card-level')).toHaveTextContent('Nv. 2');
    fireEvent.click(screen.getByTestId('trade-for-foil'));
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    const form = (action.mock.calls[0] as unknown as [unknown, FormData])[1];
    expect(form.get('mode')).toBe('FOIL');
    expect(form.get('userCardId')).toBe('uc1');
    expect(await screen.findByTestId('trade-feedback')).toHaveTextContent('Trocado.');
  });

  it('no nível máximo a etiqueta diz que não sobe mais', () => {
    section(7, 5);
    expect(screen.getByTestId('card-level')).toHaveTextContent('Nv. 5 (máx.)');
    expect(screen.getByText(/Dá para trocar 2 vezes/)).toBeInTheDocument();
  });
});

describe('F180 · missão travada', () => {
  const BASE: MissionItem = {
    taskDefinitionId: 't2',
    name: 'Três presenças',
    description: null,
    kindLabel: 'Única',
    triggerLabel: 'Registre presença em 3 atividades',
    xpReward: 50,
    rewardCardSlug: null,
    destination: { label: 'Ver a programação', href: '/t/ufba/eventos' },
    progress: 0,
    target: 3,
    ratio: 0,
    status: 'NOT_STARTED',
    claimable: false,
    statusLabel: 'Não iniciada',
  };

  it('diz o que a libera e esconde o "ir fazer"; destravada volta ao normal', () => {
    const action = vi.fn();
    const { rerender } = render(
      <MissionList missions={[{ ...BASE, lockedLabel: 'Libera ao concluir “Primeira presença”' }]} tenantSlug="ufba" action={action} />,
    );
    expect(screen.getByTestId('mission-t2')).toHaveAttribute('data-locked', 'true');
    expect(screen.getByTestId('mission-locked-t2')).toHaveTextContent('Libera ao concluir “Primeira presença”');
    expect(screen.queryByTestId('mission-destination-t2')).toBeNull();

    rerender(<MissionList missions={[BASE]} tenantSlug="ufba" action={action} />);
    expect(screen.getByTestId('mission-t2')).not.toHaveAttribute('data-locked');
    expect(screen.getByTestId('mission-destination-t2')).toBeInTheDocument();
  });
});

describe('F180 · "Libera depois de" no formulário', () => {
  it('lista as missões e marca a anterior gravada; sem anterior, "Nenhuma"', () => {
    const { rerender } = render(
      <form>
        <MissionFormFields
          eventOptions={[]}
          cardOptions={[]}
          trackOptions={[]}
          prerequisiteOptions={[{ value: 'm1', label: 'Primeira presença' }]}
          timezone="America/Bahia"
          mission={{ id: 'm2', prerequisiteTaskId: 'm1', target: { count: 3 }, trigger: 'ACTIVITY_ATTENDANCE', kind: 'ONE_OFF' } as unknown as AdminMissionRow}
        />
      </form>,
    );
    const select = screen.getByLabelText(/Libera depois de/) as HTMLSelectElement;
    expect(select.name).toBe('prerequisiteTaskId');
    expect(select.value).toBe('m1');

    rerender(
      <form>
        <MissionFormFields eventOptions={[]} cardOptions={[]} trackOptions={[]} timezone="America/Bahia" />
      </form>,
    );
    expect((screen.getByLabelText(/Libera depois de/) as HTMLSelectElement).value).toBe('');
  });
});
