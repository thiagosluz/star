/**
 * FASE 195 — a tela de sorteios como o organizador a usa:
 *  • apurar pede um segundo clique, com o resumo do que vai acontecer;
 *  • a pergunta "como vai anunciar?" deixa UM botão de criar;
 *  • o telão mora no cartão do sorteio, com o interruptor no topo.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/components/gamification/celebration', () => ({ celebrate: vi.fn() }));

import { ConfirmDraw } from '@/components/raffles/confirm-draw';
import { RaffleConsole } from '@/components/raffles/raffle-console';
import { StageBlock } from '@/components/raffles/stage-link-panel';

const acao = vi.fn(async () => ({ ok: true, message: 'ok' }));

beforeEach(() => {
  // A contagem ao vivo cai para consulta periódica sem EventSource; a resposta é fixa.
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ json: async () => ({ ok: true, eligibleCount: 1, lastCheckInAt: null, sampledAt: new Date().toISOString() }) })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('F195 · apurar pede confirmação', () => {
  it('o botão que apura fica dentro do resumo, que nasce fechado', () => {
    render(
      <form>
        <ConfirmDraw label="Sortear agora" testId="draw-raffle" text="Sortear 1 vencedor. O resultado é definitivo." />
      </form>,
    );

    const detalhes = screen.getByTestId('draw-raffle-confirm');
    expect(detalhes).not.toHaveAttribute('open');
    expect(detalhes).toContainElement(screen.getByTestId('draw-raffle'));
    expect(screen.getByTestId('draw-raffle')).toHaveTextContent('Confirmar e sortear');
    expect(screen.getByTestId('draw-raffle')).toHaveAttribute('type', 'submit');
  });

  it('"Voltar" fecha o resumo sem enviar nada', () => {
    const enviar = vi.fn((event: Event) => event.preventDefault());
    render(
      <form onSubmit={(event) => enviar(event.nativeEvent)}>
        <ConfirmDraw label="Sortear agora" testId="draw-raffle" text="definitivo" />
      </form>,
    );

    const detalhes = screen.getByTestId('draw-raffle-confirm');
    detalhes.setAttribute('open', '');
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }));

    expect(detalhes).not.toHaveAttribute('open');
    expect(enviar).not.toHaveBeenCalled();
  });
});

describe('F195 · "como vai anunciar?" deixa um botão só', () => {
  function console_() {
    return render(
      <RaffleConsole
        tenantSlug="ufba"
        eventId="e1"
        activities={[{ id: 'a1', title: 'Minicurso', startsAt: '2026-12-01T12:00:00.000Z' }]}
        sponsors={[]}
        previewAction={acao}
        drawAction={acao}
        stageAction={acao}
      />,
    );
  }

  it('começa no telão: "Criar para o palco", sem "Sortear agora"', () => {
    console_();

    expect(screen.getByTestId('raffle-announce-STAGE')).toBeChecked();
    expect(screen.getByTestId('create-raffle-for-stage')).toBeInTheDocument();
    expect(screen.queryByTestId('draw-raffle-open')).not.toBeInTheDocument();
  });

  it('"Aqui, agora" troca o botão, e a confirmação repete o que foi digitado', () => {
    console_();

    fireEvent.click(screen.getByTestId('raffle-announce-NOW'));
    fireEvent.change(screen.getByLabelText('Quantos vencedores'), { target: { value: '2' } });

    expect(screen.queryByTestId('create-raffle-for-stage')).not.toBeInTheDocument();
    expect(screen.getByTestId('draw-raffle-open')).toHaveTextContent('Sortear agora');
    expect(screen.getByTestId('draw-raffle-confirm')).toHaveTextContent('Sortear 2 vencedores');
    expect(screen.getByTestId('draw-raffle-confirm')).toHaveTextContent('não dá para sortear de novo');
  });

  it('os campos de quem concorre têm nomes que se leem', () => {
    console_();

    expect(screen.getByLabelText('Quem concorre')).toBeInTheDocument();
    expect(screen.getByLabelText('Mínimo de minutos de presença')).toBeInTheDocument();
  });
});

describe('F195 · o telão no cartão do sorteio', () => {
  const telao = {
    raffleId: 'r1',
    title: 'Sorteio da abertura',
    status: 'DRAFT' as const,
    stagePath: '/t/ufba/eventos/x/sorteios/r1/palco',
    stageUrl: 'http://localhost:3000/t/ufba/eventos/x/sorteios/r1/palco',
    auditPath: '/t/ufba/eventos/x/sorteios/r1/auditoria',
    auditUrl: 'http://localhost:3000/t/ufba/eventos/x/sorteios/r1/auditoria',
    qrDataUrl: 'data:image/png;base64,AAAA',
    roundNumber: 1,
    prizeTitle: 'Caneca',
    seedCommitment: 'abc123',
    bigscreenVisible: false,
  };

  it('o interruptor vem antes dos endereços, e o endereço completo fica no title', () => {
    render(<StageBlock raffle={telao} tenantSlug="ufba" eventId="e1" bigscreenAction={vi.fn()} />);

    const bloco = screen.getByTestId('stage-link-r1');
    const interruptor = screen.getByTestId('stage-switch-r1');
    const endereco = screen.getByTestId('stage-url-r1-value');

    expect(interruptor.compareDocumentPosition(endereco) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(interruptor).toHaveTextContent('Telão desligado');
    expect(endereco).toHaveAttribute('title', telao.stageUrl);
    expect(endereco.className).toContain('truncate');
    expect(bloco).toHaveTextContent('Caneca');
  });

  it('o compromisso da rodada fica recolhido, mas continua na página', () => {
    render(<StageBlock raffle={telao} tenantSlug="ufba" eventId="e1" bigscreenAction={vi.fn()} />);

    const compromisso = screen.getByText(/compromisso da rodada 1: abc123/);
    expect(compromisso.closest('details')).not.toHaveAttribute('open');
  });
});
