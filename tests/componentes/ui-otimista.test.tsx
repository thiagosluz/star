/**
 * FASE 177 — a interface reage antes da resposta, e volta atrás quando o servidor
 * recusa. Cada teste segura a resposta do servidor numa promessa, olha a tela NO MEIO
 * (o estado otimista) e depois solta a resposta (o estado final).
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Resultado = { ok: true; message?: string } | { ok: false; code: string; message: string };

/** Uma resposta do servidor que o teste decide quando chega. */
function segurar<T>() {
  let soltar!: (valor: T) => void;
  let falhar!: (erro: unknown) => void;
  const promessa = new Promise<T>((resolve, reject) => {
    soltar = resolve;
    falhar = reject;
  });
  return { promessa, soltar, falhar };
}

const moverDemanda = vi.fn<(prev: unknown, formData: FormData) => Promise<Resultado>>();
const alternarFavorito = vi.fn<(formData: FormData) => Promise<void>>();
const resolverItem = vi.fn<(prev: unknown, formData: FormData) => Promise<Resultado>>();

vi.mock('@/app/actions/demand-actions', () => ({
  moveDemandAction: (prev: unknown, formData: FormData) => moverDemanda(prev, formData),
  moveDemandFormAction: vi.fn(),
}));
vi.mock('@/app/actions/agenda-actions', () => ({
  toggleFavoriteAction: (formData: FormData) => alternarFavorito(formData),
}));
vi.mock('@/app/actions/admin-actions', () => ({
  resolveConfirmationItemAction: (prev: unknown, formData: FormData) => resolverItem(prev, formData),
}));
vi.mock('next/navigation', () => ({
  usePathname: () => '/t/ufba/administracao',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  unstable_rethrow: vi.fn(),
}));

import { DemandKanbanColumns } from '@/components/demands/demand-kanban-columns';
import { OwnInbox, type InboxEntry } from '@/components/participants/own-inbox';
import { FavoriteButton } from '@/components/events/favorite-button';
import { ConfirmationItemsChecklist } from '@/components/admin/confirmation-items-checklist';
import type { DemandCard, DemandColumnView } from '@/lib/events/demand-service';

beforeEach(() => {
  moverDemanda.mockReset();
  alternarFavorito.mockReset();
  resolverItem.mockReset();
});

// ─── Quadro de demandas ──────────────────────────────────────────────────────

function cartao(id: string, titulo: string): DemandCard {
  return {
    id,
    title: titulo,
    priorityLabel: 'Média',
    dueLabel: null,
    situation: 'OPEN',
    situationLabel: 'Em aberto',
    commentCount: 0,
    teamName: null,
    assignees: [],
  } as unknown as DemandCard;
}

function colunas(): DemandColumnView[] {
  return [
    { id: 'a-fazer', name: 'A fazer', isDone: false, position: 0, totalCards: 3, cards: [cartao('d1', 'Crachás'), cartao('d2', 'Coffee'), cartao('d3', 'Som')] },
    { id: 'feito', name: 'Feito', isDone: true, position: 1, totalCards: 0, cards: [] },
  ] as DemandColumnView[];
}

function renderizarQuadro() {
  return render(
    <DemandKanbanColumns
      tenantSlug="ufba"
      eventId="e1"
      basePath="/administracao/eventos/e1/demandas"
      columns={colunas()}
      moreCardsHrefByColumnId={{}}
      canManage
      keyboardHintId="dica"
    />,
  );
}

const titulosDaColuna = (id: string) =>
  within(screen.getByTestId(`demand-column-${id}`))
    .queryAllByRole('article')
    .map((article) => article.getAttribute('data-demand-title'));

describe('F177 · quadro de demandas otimista', () => {
  it('Alt + ↓ troca a ordem na hora; a confirmação do servidor mantém', async () => {
    const resposta = segurar<Resultado>();
    moverDemanda.mockReturnValue(resposta.promessa);
    renderizarQuadro();

    fireEvent.keyDown(screen.getByTestId('demand-card-d1'), { key: 'ArrowDown', altKey: true });

    await waitFor(() => expect(titulosDaColuna('a-fazer')).toEqual(['Coffee', 'Crachás', 'Som']));
    expect(screen.getByTestId('demand-card-d1')).toHaveAttribute('data-pending', 'true');
    expect(screen.getByTestId('demand-card-saving-d1')).toHaveTextContent('salvando');

    const enviado = moverDemanda.mock.calls[0]![1];
    expect(Object.fromEntries(enviado)).toMatchObject({ demandId: 'd1', fromColumnId: 'a-fazer', toColumnId: 'a-fazer', toIndex: '1' });

    await act(async () => resposta.soltar({ ok: true, message: 'Demanda movida.' }));
    expect(screen.getByTestId('demand-board-announce')).toHaveTextContent(/2ª/);
    expect(screen.getByTestId('demand-card-d1')).not.toHaveAttribute('data-pending');
  });

  it('arrastar para outra coluna move o cartão e as contagens na hora', async () => {
    const resposta = segurar<Resultado>();
    moverDemanda.mockReturnValue(resposta.promessa);
    renderizarQuadro();
    const dataTransfer = { setData: vi.fn(), effectAllowed: '', dropEffect: '' };

    fireEvent.dragStart(screen.getByTestId('demand-card-d2'), { dataTransfer });
    fireEvent.dragOver(screen.getByTestId('demand-column-feito'), { dataTransfer });
    fireEvent.drop(screen.getByTestId('demand-column-feito'), { dataTransfer });

    await waitFor(() => expect(titulosDaColuna('feito')).toEqual(['Coffee']));
    expect(titulosDaColuna('a-fazer')).toEqual(['Crachás', 'Som']);
    expect(screen.getByTestId('demand-column-count-feito')).toHaveTextContent('1');
    expect(screen.getByTestId('demand-column-count-a-fazer')).toHaveTextContent('2');

    await act(async () => resposta.soltar({ ok: true, message: 'Demanda movida.' }));
  });

  it('se outra pessoa já moveu, o cartão volta ao lugar e a razão aparece', async () => {
    const resposta = segurar<Resultado>();
    moverDemanda.mockReturnValue(resposta.promessa);
    renderizarQuadro();

    fireEvent.keyDown(screen.getByTestId('demand-card-d1'), { key: 'ArrowDown', altKey: true });
    await waitFor(() => expect(titulosDaColuna('a-fazer')).toEqual(['Coffee', 'Crachás', 'Som']));

    await act(async () =>
      resposta.soltar({ ok: false, code: 'ALREADY_MOVED', message: 'Esta demanda já foi movida por outra pessoa.' }),
    );

    expect(titulosDaColuna('a-fazer')).toEqual(['Crachás', 'Coffee', 'Som']);
    expect(screen.getByRole('alert')).toHaveTextContent('já foi movida por outra pessoa');
  });
});

// ─── Recados ─────────────────────────────────────────────────────────────────

const RECADO: InboxEntry = {
  id: 'm1',
  subject: 'Retirada do kit',
  body: 'Você já retirou o kit?',
  sentAtLabel: '3 de dez.',
  readAtLabel: null,
  eventTitle: 'Simpósio',
  sentByName: 'Organização',
  replies: [],
  unread: true,
  canReply: true,
  stateLabel: 'Aberta',
  stateShort: null,
  lastSnippet: 'Você já retirou o kit?',
  lastActivityLabel: '03/12/2026',
};

function renderizarCaixa(acoes: {
  marcar?: (prev: unknown, formData: FormData) => Promise<Resultado>;
  responder?: (prev: unknown, formData: FormData) => Promise<Resultado>;
}) {
  return render(
    <OwnInbox
      entries={[RECADO]}
      tenantSlug="ufba"
      action={acoes.marcar ?? vi.fn(async () => ({ ok: true as const }))}
      replyAction={acoes.responder ?? vi.fn(async () => ({ ok: true as const }))}
    />,
  );
}

describe('F177 · recados otimistas', () => {
  it('a resposta entra na conversa na hora, marcada "enviando…"', async () => {
    const resposta = segurar<Resultado>();
    renderizarCaixa({ responder: () => resposta.promessa });

    fireEvent.change(screen.getByTestId('inbox-reply-body-m1'), { target: { value: 'Retirei na terça.' } });
    fireEvent.click(screen.getByTestId('inbox-reply-submit-m1'));

    const pendente = await screen.findByTestId('inbox-reply-pending-m1');
    expect(pendente).toHaveTextContent('Você · enviando…');
    expect(pendente).toHaveTextContent('Retirei na terça.');

    await act(async () => resposta.soltar({ ok: true, message: 'Resposta enviada.' }));
    expect(screen.getByTestId('inbox-reply-result-m1')).toHaveTextContent('Resposta enviada.');
  });

  it('recusada, a resposta sai da conversa e o texto volta para a caixa', async () => {
    const resposta = segurar<Resultado>();
    renderizarCaixa({ responder: () => resposta.promessa });

    fireEvent.change(screen.getByTestId('inbox-reply-body-m1'), { target: { value: 'Retirei na terça.' } });
    fireEvent.click(screen.getByTestId('inbox-reply-submit-m1'));
    await screen.findByTestId('inbox-reply-pending-m1');

    await act(async () => resposta.soltar({ ok: false, code: 'VALIDATION', message: 'Não foi possível enviar.' }));

    expect(screen.queryByTestId('inbox-reply-pending-m1')).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível enviar.');
    expect(screen.getByTestId('inbox-reply-body-m1')).toHaveValue('Retirei na terça.');
  });

  it('marcar como lida tira o destaque na hora e devolve se o servidor recusar', async () => {
    const resposta = segurar<Resultado>();
    renderizarCaixa({ marcar: () => resposta.promessa });

    fireEvent.click(screen.getByTestId('inbox-mark-m1'));

    expect(await screen.findByTestId('inbox-read-m1')).toHaveTextContent('lida agora');
    expect(screen.getByTestId('inbox-message-m1')).toHaveAttribute('data-read', '1');
    expect(screen.queryByLabelText('Não lida')).not.toBeInTheDocument();

    await act(async () => resposta.soltar({ ok: false, code: 'NOT_FOUND', message: 'Recado não encontrado.' }));

    expect(screen.getByLabelText('Não lida')).toBeInTheDocument();
    expect(screen.getByTestId('inbox-mark-error-m1')).toHaveTextContent('Recado não encontrado.');
  });
});

// ─── Favoritos ───────────────────────────────────────────────────────────────

function renderizarFavorito(favorited = false) {
  return render(
    <FavoriteButton
      tenantSlug="ufba"
      eventId="e1"
      eventSlug="simposio"
      activityId="a1"
      activityTitle="Oficina de Python"
      favorited={favorited}
      origem="PROGRAMACAO"
      variant="painel"
    />,
  );
}

describe('F177 · favorito otimista', () => {
  it('o coração marca na hora e leva a intenção certa para o servidor', async () => {
    const resposta = segurar<void>();
    alternarFavorito.mockReturnValue(resposta.promessa);
    renderizarFavorito(false);

    fireEvent.click(screen.getByRole('button', { name: 'Adicionar à minha agenda: Oficina de Python' }));

    const botao = await screen.findByRole('button', { name: 'Remover da minha agenda: Oficina de Python' });
    expect(botao).toHaveAttribute('aria-pressed', 'true');
    expect(alternarFavorito.mock.calls[0]![0].get('intencao')).toBe('adicionar');

    await act(async () => resposta.soltar());
  });

  it('se a gravação falhar, o coração volta e o aviso aparece', async () => {
    const resposta = segurar<void>();
    alternarFavorito.mockReturnValue(resposta.promessa);
    renderizarFavorito(false);

    fireEvent.click(screen.getByRole('button', { name: /Adicionar à minha agenda/ }));
    await screen.findByRole('button', { name: /Remover da minha agenda/ });

    await act(async () => resposta.falhar(new Error('rede')));

    expect(screen.getByRole('button', { name: /Adicionar à minha agenda/ })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível atualizar a agenda');
  });
});

// ─── Checklist de confirmação ────────────────────────────────────────────────

function renderizarChecklist() {
  return render(
    <ConfirmationItemsChecklist
      tenantSlug="ufba"
      eventId="e1"
      registrationId="r1"
      itemsSummary="0 de 2 itens"
      items={[
        { id: 'i1', position: 1, label: 'Comprovante de taxa', required: true, status: 'PENDING' },
        { id: 'i2', position: 2, label: 'Doação de alimento', required: false, status: 'PENDING' },
      ]}
    />,
  );
}

describe('F177 · checklist de confirmação otimista', () => {
  it('o item fica recebido e o resumo conta na hora', async () => {
    const resposta = segurar<Resultado>();
    resolverItem.mockReturnValue(resposta.promessa);
    renderizarChecklist();

    fireEvent.submit(screen.getByTestId('receive-item-r1-1'));

    await waitFor(() =>
      expect(screen.getByTestId('confirmation-item-r1-1')).toHaveAttribute('data-item-status', 'RECEIVED'),
    );
    expect(screen.getByTestId('items-summary-r1')).toHaveTextContent('1 de 2 itens');
    expect(resolverItem.mock.calls[0]![1].get('status')).toBe('RECEIVED');

    await act(async () => resposta.soltar({ ok: true }));
  });

  it('recusado, o item volta a pendente e a razão aparece', async () => {
    const resposta = segurar<Resultado>();
    resolverItem.mockReturnValue(resposta.promessa);
    renderizarChecklist();

    fireEvent.submit(screen.getByTestId('waive-item-r1-1'));
    await waitFor(() =>
      expect(screen.getByTestId('confirmation-item-r1-1')).toHaveAttribute('data-item-status', 'WAIVED'),
    );

    await act(async () => resposta.soltar({ ok: false, code: 'FORBIDDEN', message: 'A inscrição já venceu.' }));

    expect(screen.getByTestId('confirmation-item-r1-1')).toHaveAttribute('data-item-status', 'PENDING');
    expect(screen.getByTestId('items-summary-r1')).toHaveTextContent('0 de 2 itens');
    expect(screen.getByRole('alert')).toHaveTextContent('A inscrição já venceu.');
  });
});
