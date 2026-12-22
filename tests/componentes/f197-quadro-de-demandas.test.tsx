/** FASE 197 — escolher pessoas com um clique, e o cartão que diz cada coisa uma vez. */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/app/actions/demand-actions', () => ({ moveDemandAction: vi.fn(), moveDemandFormAction: vi.fn() }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/t/ufba',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  unstable_rethrow: vi.fn(),
}));

import { DemandKanbanColumns } from '@/components/demands/demand-kanban-columns';
import { PeopleCheckboxes } from '@/components/demands/people-checkboxes';
import type { DemandCard, DemandColumnView } from '@/lib/events/demand-service';

const PESSOAS = ['Ana', 'Bia', 'Caio', 'Davi', 'Érica', 'Fábio', 'Gil', 'Hugo', 'Íris', 'João'].map((name) => ({
  id: name.toLowerCase(),
  name,
}));

describe('F197 · escolha de pessoas', () => {
  it('marcar a segunda pessoa não desmarca a primeira, e quem já estava vem no topo', () => {
    const { container } = render(
      <form>
        <PeopleCheckboxes legend="Responsáveis" name="p" people={PESSOAS} selectedIds={['joão']} testId="x" />
      </form>,
    );
    expect(screen.getAllByRole('checkbox')[0]).toHaveAttribute('value', 'joão');
    fireEvent.click(screen.getByLabelText('Ana'));
    fireEvent.click(screen.getByLabelText('Bia'));
    expect(new FormData(container.querySelector('form')!).getAll('p').sort()).toEqual(['ana', 'bia', 'joão']);
  });

  it('procurar ignora acento, não envia o formulário e mantém no envio quem ficou escondido', () => {
    const { container } = render(
      <form>
        <PeopleCheckboxes legend="Responsáveis" name="p" people={PESSOAS} selectedIds={['ana']} testId="x" />
      </form>,
    );
    const busca = screen.getByTestId('x-search');
    fireEvent.change(busca, { target: { value: 'eric' } });
    expect(screen.getByLabelText('Érica').closest('label')).not.toHaveClass('hidden');
    expect(screen.getByLabelText('Ana').closest('label')).toHaveClass('hidden');
    expect(fireEvent.keyDown(busca, { key: 'Enter' })).toBe(false);
    expect(new FormData(container.querySelector('form')!).getAll('p')).toEqual(['ana']);
  });

  it('com poucas pessoas não há campo de busca', () => {
    render(<PeopleCheckboxes legend="R" name="p" people={PESSOAS.slice(0, 3)} testId="x" />);
    expect(screen.queryByTestId('x-search')).toBeNull();
  });
});

describe('F197 · o cartão', () => {
  const cartao = (dados: Partial<DemandCard>) =>
    ({
      id: 'd1', title: 'Som', priority: 'NORMAL', priorityLabel: 'Normal', dueLabel: null, situation: 'OPEN',
      situationLabel: 'No prazo', commentCount: 0, teamName: 'Palco', assignees: [], ...dados,
    }) as unknown as DemandCard;

  const quadro = (card: DemandCard, extra: { showTeam?: boolean; totalCards?: number } = {}) =>
    render(
      <DemandKanbanColumns
        tenantSlug="ufba" eventId="e1" basePath="/x"
        columns={[
          { id: 'a', name: 'A fazer', isDone: false, position: 0, totalCards: extra.totalCards ?? 1, cards: [card] },
          { id: 'z', name: 'Feito', isDone: true, position: 1, totalCards: 0, cards: [] },
        ] as unknown as DemandColumnView[]}
        moreCardsHrefByColumnId={{}} canManage keyboardHintId="dica" showTeam={extra.showTeam}
      />,
    );

  it('o cartão comum mostra título e pessoas, e o mover fica recolhido', () => {
    quadro(cartao({}));
    expect(screen.queryByTestId('demand-card-priority-d1')).toBeNull();
    expect(screen.getByTestId('demand-card-people-d1')).toHaveTextContent('Sem responsável');
    expect(screen.queryByText(/Palco/)).toBeNull();
    const mover = screen.getByTestId('demand-move-d1') as HTMLDetailsElement;
    expect(mover.open).toBe(false);
    expect(within(mover).getByTestId('demand-move-select-d1')).toHaveValue('a');
  });

  it('urgente e atrasada aparecem; a equipe só quando há mais de uma', () => {
    quadro(cartao({ priority: 'URGENT', priorityLabel: 'Urgente', dueLabel: 'atrasada há 2 dias', situation: 'OVERDUE' }), { showTeam: true });
    expect(screen.getByTestId('demand-card-priority-d1')).toHaveTextContent('Urgente');
    expect(screen.getByTestId('demand-card-due-d1')).toHaveTextContent('atrasada há 2 dias');
    expect(screen.getByTestId('demand-card-people-d1')).toHaveTextContent('Palco');
  });

  it('a coluna conta tudo o que tem, e não só o que coube na janela', () => {
    quadro(cartao({}), { totalCards: 73 });
    expect(screen.getByTestId('demand-column-count-a')).toHaveTextContent('73');
  });
});
