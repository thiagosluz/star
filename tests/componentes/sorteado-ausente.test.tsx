/** FASE 196 — o cartão do sorteio quando o sorteado não está na sala. */
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { OpenPrizeForm } from '@/components/raffles/open-prize-form';
import type { RaffleItem, RaffleRoundItem, RaffleWinnerItemData } from '@/components/raffles/raffle-history-types';
import { RaffleWinnerItem } from '@/components/raffles/raffle-winner-item';

const nada = vi.fn();

function posicao(dados: Partial<RaffleWinnerItemData>, prizeRedrawn = false) {
  render(
    <RaffleWinnerItem
      winner={{
        id: 'p1',
        position: 1,
        roundNumber: 1,
        userId: 'u1',
        userName: 'Marina',
        minutes: 60,
        kind: 'WINNER',
        deliveredAtLabel: null,
        deliveredByName: null,
        deliveryNote: null,
        situation: 'WINNER',
        absentAtLabel: null,
        absentByName: null,
        ...dados,
      }}
      raffleId="r1"
      raffleStatus="DRAWN"
      tenantSlug="ufba"
      eventId="e1"
      roundPrizeLabel={null}
      showRoundBadge={false}
      deliverFormAction={nada}
      reverseFormAction={nada}
      absentFormAction={nada}
      presentFormAction={nada}
      prizeRedrawn={prizeRedrawn}
    />,
  );
}

describe('F196 · a linha do sorteado', () => {
  it('quem está com o prêmio pode receber ou ser marcado ausente', () => {
    posicao({});
    expect(screen.getByRole('button', { name: 'Marina não está presente' })).toBeInTheDocument();
    expect(screen.getByTestId('deliver-p1')).toBeInTheDocument();
  });

  it('suplente que não foi chamado não tem ação nenhuma', () => {
    posicao({ kind: 'ALTERNATE', situation: 'RESERVE' });
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('suplente')).toBeInTheDocument();
  });

  it('suplente chamado ganha as ações e diz que assumiu', () => {
    posicao({ kind: 'ALTERNATE', situation: 'CALLED' });
    expect(screen.getByText('assumiu o prêmio')).toBeInTheDocument();
    expect(screen.getByTestId('deliver-p1')).toBeInTheDocument();
  });

  it('ausente mostra quando e por quem, e só oferece desfazer', () => {
    posicao({ situation: 'ABSENT', absentAtLabel: '21/12 15:00', absentByName: 'Bruno' });
    expect(screen.getByTestId('absent-p1')).toHaveTextContent('ausente desde 21/12 15:00 · Bruno');
    expect(screen.getByTestId('undo-absent-p1')).toHaveTextContent('Apareceu');
    expect(screen.queryByTestId('deliver-p1')).toBeNull();
  });
});

describe('F196 · prêmio já sorteado de novo', () => {
  it('a ausência continua contada, sem oferecer o que seria recusado', () => {
    posicao({ situation: 'ABSENT', absentAtLabel: '21/12 15:00' }, true);
    expect(screen.getByTestId('absent-p1')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('F196 · o prêmio sem ninguém', () => {
  function vaga(estado: 'DRAWN' | 'PREPARED') {
    const round = { id: 'rd1', roundNumber: 1, prizeTitle: 'Fone', openPrizes: 1, state: 'DRAWN' } as RaffleRoundItem;
    const raffle = {
      id: 'r1',
      rounds: [round, { ...round, id: 'rd2', roundNumber: 2, openPrizes: 0, state: estado }],
    } as unknown as RaffleItem;
    render(<OpenPrizeForm raffle={raffle} round={round} tenantSlug="ufba" eventId="e1" formAction={nada} />);
  }

  it('pede só a confirmação, com o mesmo prêmio', () => {
    vaga('DRAWN');
    expect(screen.getByTestId('open-prize-1')).toHaveTextContent('Fone: 1 prêmio sem ninguém para receber.');
    expect(screen.getByTestId('replace-round-1-confirm')).toHaveTextContent('Sortear 1 vencedor');
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('com rodada preparada, manda apurá-la primeiro', () => {
    vaga('PREPARED');
    expect(screen.getByTestId('open-prize-1')).toHaveTextContent('Apure a rodada 2');
    expect(screen.queryByTestId('replace-round-1')).toBeNull();
  });
});
