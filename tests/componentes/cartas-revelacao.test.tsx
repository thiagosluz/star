/**
 * Cartas · Fase 3 — a revelação em tela cheia:
 *  • a carta chega virada e gira sozinha depois da espera da raridade;
 *  • "Próxima" avança; a última fecha e registra TODAS como vistas, uma vez;
 *  • pular e Esc também registram todas; com movimento reduzido, a frente vem direto.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CardReveal, type RevealCard } from '@/components/gamification/card-reveal';
import { REVEAL_SUSPENSE_MS } from '@/domain/gamification/card-reveal';

vi.mock('@/components/gamification/celebration', () => ({ celebrate: vi.fn() }));

const PALETA = { primary: '#7c3aed', secondary: '#3b0764', glow: '#c084fc', text: '#faf5ff' };

function carta(templateId: string, rarity: RevealCard['rarity'], extra: Partial<RevealCard> = {}): RevealCard {
  return {
    templateId,
    name: `Carta ${templateId}`,
    rarity,
    palette: PALETA,
    imageUrl: null,
    animation: 'none',
    level: 1,
    collectorNumber: 1,
    collectionTotal: 8,
    quantity: 1,
    copies: 1,
    isFoil: false,
    isNew: true,
    ...extra,
  };
}

function reducedMotion(on: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockImplementation((query: string) => ({
      matches: on && query.includes('reduce'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  reducedMotion(false);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Revelação de cartas', () => {
  it('chega virada, gira após a espera e revela da menos à mais rara', () => {
    const onDone = vi.fn();
    render(<CardReveal cards={[carta('b', 'EPIC'), carta('a', 'COMMON', { isNew: false, copies: 2 })]} onDone={onDone} />);

    const dialog = screen.getByRole('dialog', { name: 'Você ganhou 3 cartas!' });
    expect(dialog.getAttribute('data-phase')).toBe('charging');
    expect(dialog.getAttribute('data-rarity')).toBe('COMMON');
    expect(screen.getByTestId('card-reveal-step').textContent).toBe('1 de 2');

    act(() => vi.advanceTimersByTime(REVEAL_SUSPENSE_MS.COMMON));
    expect(dialog.getAttribute('data-phase')).toBe('revealed');
    expect(screen.getByTestId('card-reveal-badge').textContent).toBe('Repetida ×2 · Comum');

    fireEvent.click(screen.getByTestId('card-reveal-next'));
    expect(dialog.getAttribute('data-rarity')).toBe('EPIC');
    expect(dialog.getAttribute('data-phase')).toBe('charging');
    expect(screen.queryByTestId('card-reveal-skip')).toBeNull();

    // Tocar na carta vira antes da espera acabar.
    fireEvent.click(screen.getByTestId('card-reveal-stage'));
    expect(dialog.getAttribute('data-phase')).toBe('revealed');
    expect(screen.getByTestId('card-reveal-next').textContent).toBe('Ver no álbum');

    fireEvent.click(screen.getByTestId('card-reveal-next'));
    expect(screen.queryByTestId('card-reveal')).toBeNull();
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledWith(['a', 'b']);
  });

  it('pular ou Esc fecham e registram todas como vistas', () => {
    const onSkip = vi.fn();
    const { unmount } = render(<CardReveal cards={[carta('a', 'COMMON'), carta('b', 'RARE')]} onDone={onSkip} />);
    fireEvent.click(screen.getByTestId('card-reveal-skip'));
    expect(onSkip).toHaveBeenCalledWith(['a', 'b']);
    unmount();

    const onEsc = vi.fn();
    render(<CardReveal cards={[carta('c', 'MYTHIC')]} onDone={onEsc} />);
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onEsc).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('card-reveal')).toBeNull();
  });

  it('com movimento reduzido, a frente aparece sem espera', () => {
    reducedMotion(true);
    render(<CardReveal cards={[carta('a', 'MYTHIC', { isFoil: true })]} onDone={vi.fn()} />);
    act(() => vi.advanceTimersByTime(0));
    expect(screen.getByTestId('card-reveal').getAttribute('data-phase')).toBe('revealed');
    expect(screen.getByTestId('card-reveal-badge').textContent).toBe('Nova · Mítica · Holográfica');
  });

  it('sem cartas, não abre', () => {
    render(<CardReveal cards={[]} onDone={vi.fn()} />);
    expect(screen.queryByTestId('card-reveal')).toBeNull();
  });
});
