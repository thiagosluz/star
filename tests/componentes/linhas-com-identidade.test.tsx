/**
 * FASE 198 — remover uma linha remove AQUELA linha, e a miniatura diz quando o arquivo sumiu.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { FaqBlockFields } from '@/components/admin/block-fields/faq-block-fields';
import { MediaThumbnail } from '@/components/admin/media-thumbnail';
import { MediaKitPeriodNotice } from '@/components/sponsors/media-kit/media-kit-period-notice';

describe('perguntas frequentes', () => {
  it('remover a primeira preserva o texto digitado nas outras', async () => {
    const user = userEvent.setup();
    render(<FaqBlockFields initialFaq={[{ question: 'Primeira', answer: 'A' }]} />);

    await user.click(screen.getByTestId('add-faq-row'));
    await user.type(screen.getByLabelText('Pergunta 2'), 'Segunda');
    await user.click(screen.getByTestId('add-faq-row'));
    await user.type(screen.getByLabelText('Pergunta 3'), 'Terceira');

    await user.click(screen.getByRole('button', { name: 'Remover pergunta 1' }));

    expect(screen.getByLabelText('Pergunta 1')).toHaveValue('Segunda');
    expect(screen.getByLabelText('Pergunta 2')).toHaveValue('Terceira');
    expect(screen.queryByLabelText('Pergunta 3')).toBeNull();
  });
});

describe('miniatura do acervo', () => {
  it('troca a imagem quebrada pelo aviso', () => {
    render(<MediaThumbnail src="/api/t/ufba/midia/x/miniatura" alt="capa.png" />);
    fireEvent.error(screen.getByRole('img', { name: 'capa.png' }));
    expect(screen.getByTestId('media-thumbnail-missing')).toHaveTextContent('Arquivo indisponível');
  });
});

describe('período do Mídia Kit', () => {
  it('avisa a diferença e aplica a data do evento só no clique', async () => {
    const usar = vi.fn();
    render(<MediaKitPeriodNotice written="10 de outubro" current="3 de novembro" onUseCurrent={usar} />);
    expect(screen.getByTestId('mediakit-period-stale')).toHaveTextContent('3 de novembro');
    expect(usar).not.toHaveBeenCalled();
    await userEvent.click(screen.getByTestId('mediakit-period-update'));
    expect(usar).toHaveBeenCalledWith('3 de novembro');
  });
});
