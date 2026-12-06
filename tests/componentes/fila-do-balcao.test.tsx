/**
 * FASE 175 — a fila do balcão de credenciamento, operada pelo teclado e pelo clique.
 *
 * Substitui as buscas de texto das FASES 99, 100, 101 e 115 (`useOptimistic`,
 * `disabled={busy}`, `role={state.ok ? 'status' : 'alert'}`): aqui o clique muda a
 * linha na hora, o erro do servidor desfaz a mudança e aparece como alerta, as setas
 * escolhem a linha e o Enter credencia, e a troca de contexto do monitor muda o alvo.
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  usePathname: () => '/t/ufba/credenciamento',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock('@/components/gamification/celebration', () => ({ celebrate: vi.fn() }));
// A fila ouve o canal do balcão (checkin-context-channel) — o monitor não entra aqui.

import type { AttendanceActionState } from '@/app/actions/attendance-actions';
import {
  anunciarContextoDoBalcao,
  esquecerContextoDoBalcao,
} from '@/components/credentials/checkin-context-channel';
import { CheckinQueue, type QueueEntry } from '@/components/gamification/checkin-queue';

type Acao = (prev: AttendanceActionState | null, formData: FormData) => Promise<AttendanceActionState>;

const ANA: QueueEntry = {
  registrationId: 'r-ana',
  userName: 'Ana',
  userEmail: 'a***@exemplo.org',
  activityTitle: null,
  isInside: false,
  checkedInAtLabel: null,
};
const BRUNO: QueueEntry = { ...ANA, registrationId: 'r-bruno', userName: 'Bruno' };

function adiado() {
  let resolver!: (estado: AttendanceActionState) => void;
  const promessa = new Promise<AttendanceActionState>((r) => (resolver = r));
  return { promessa, resolver };
}

function montar(checkIn: Acao, entries: QueueEntry[] = [ANA, BRUNO], extra: { activities?: Parameters<typeof CheckinQueue>[0]['activities'] } = {}) {
  const checkOut: Acao = vi.fn(async () => ({ ok: true, message: 'Saída registrada.' }) as AttendanceActionState);
  return render(
    <CheckinQueue entries={entries} tenantSlug="ufba" checkInAction={checkIn} checkOutAction={checkOut} {...extra} />,
  );
}

const linha = (id: string) => screen.getByTestId(`queue-${id}`);

describe('F175 · fila do balcão', () => {
  it('o clique muda a linha na hora, antes do servidor responder', async () => {
    const resposta = adiado();
    const checkIn = vi.fn<Acao>(() => resposta.promessa);
    montar(checkIn);

    fireEvent.click(within(linha('r-ana')).getByTestId('checkin-button'));

    await waitFor(() => expect(linha('r-ana')).toHaveAttribute('data-inside', 'true'));
    expect(within(linha('r-ana')).getByRole('button')).toBeDisabled();
    expect(checkIn.mock.calls[0]![1].get('registrationId')).toBe('r-ana');

    await act(async () => resposta.resolver({ ok: true, message: 'Credenciada.' } as AttendanceActionState));
  });

  it('o erro do servidor desfaz a mudança e aparece como alerta', async () => {
    const checkIn = vi.fn<Acao>(async () => ({ ok: false, code: 'X', message: 'Inscrição cancelada.' }) as AttendanceActionState);
    montar(checkIn);

    fireEvent.click(within(linha('r-ana')).getByTestId('checkin-button'));

    expect(await within(linha('r-ana')).findByRole('alert')).toHaveTextContent('Inscrição cancelada.');
    expect(linha('r-ana')).toHaveAttribute('data-inside', 'false');
    expect(within(linha('r-ana')).getByRole('button')).toBeEnabled();
  });

  it('as setas escolhem a linha, o leitor de tela ouve o nome, e o Enter credencia', async () => {
    const checkIn = vi.fn<Acao>(async () => ({ ok: true, message: 'Credenciado.' }) as AttendanceActionState);
    montar(checkIn);

    fireEvent.keyDown(window, { key: 'ArrowDown' });
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    expect(linha('r-bruno')).toHaveAttribute('data-active-row', 'true');
    expect(screen.getByTestId('queue-live-region')).toHaveTextContent('Selecionado para credenciamento: Bruno');

    fireEvent.keyDown(window, { key: 'Enter' });

    await waitFor(() => expect(checkIn).toHaveBeenCalledTimes(1));
    expect(checkIn.mock.calls[0]![1].get('registrationId')).toBe('r-bruno');
  });

  it('fila vazia diz o que fazer e oferece limpar a busca', () => {
    render(
      <CheckinQueue entries={[]} tenantSlug="ufba" checkInAction={vi.fn()} checkOutAction={vi.fn()} clearSearchHref="/t/ufba/credenciamento" />,
    );

    expect(screen.getByTestId('queue-empty')).toHaveTextContent('Nenhuma inscrição confirmada');
    expect(screen.getByRole('link', { name: 'Limpar busca' })).toHaveAttribute('href', '/t/ufba/credenciamento');
  });

  it('a troca de contexto no monitor muda o alvo do registro', () => {
    const atividades = [{ id: 'at-1', title: 'Minicurso de R', requiresRegistration: true, isNow: false }];
    montar(vi.fn(), [ANA], { activities: atividades });
    expect(screen.getByTestId('queue-context-banner')).toHaveAttribute('data-context-kind', 'EVENT');

    act(() => {
      window.dispatchEvent(new CustomEvent('ef:checkin-context', { detail: { kind: 'ACTIVITY', activityId: 'at-1' } }));
    });

    const faixa = screen.getByTestId('queue-context-banner');
    expect(faixa).toHaveAttribute('data-context-kind', 'ACTIVITY');
    expect(faixa).toHaveTextContent('Minicurso de R');
    expect(within(linha('r-ana')).getByRole('button')).toHaveTextContent('Credenciar na atividade');
  });

  // F182: sob carga a fila hidratava DEPOIS do anúncio do monitor e ficava em "Portaria"
  // enquanto o monitor lia na atividade. Quem chega tarde lê o último contexto anunciado.
  it('a fila que monta depois da troca no monitor já nasce no contexto escolhido', () => {
    const atividades = [{ id: 'at-1', title: 'Minicurso de R', requiresRegistration: true, isNow: false }];
    anunciarContextoDoBalcao({ kind: 'ACTIVITY', activityId: 'at-1' });
    try {
      montar(vi.fn(), [ANA], { activities: atividades });
      const faixa = screen.getByTestId('queue-context-banner');
      expect(faixa).toHaveAttribute('data-context-kind', 'ACTIVITY');
      expect(faixa).toHaveTextContent('Minicurso de R');
    } finally {
      esquecerContextoDoBalcao();
    }
  });
});
