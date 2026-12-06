/**
 * FASE 182 (P0-12) — o rascunho do trabalho científico diz ao autor que falta trilha.
 *
 * Antes: chamada de artigo sem trilha cadastrada, o seletor simplesmente sumia, o
 * envio ficava desabilitado e ninguém dizia por quê. Com trilhas, a opção vazia se
 * oferecia como "Sem trilha (a classificação fica com o comitê)" enquanto o aviso
 * exigia trilha.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/app/actions/review-actions', () => ({}));

import { SubmissionDraftForm } from '@/components/review/submission-draft-form';

const initial = { title: 'Trabalho', abstract: 'Resumo', keywords: [], language: 'pt-BR', trackId: null };
const action = vi.fn(async () => ({ ok: true as const }));

function desenhar(props: { tracks: { id: string; name: string }[]; trackRequired: boolean }) {
  return render(
    <SubmissionDraftForm
      tenantSlug="ufba"
      submissionId="s-1"
      initial={initial}
      canChangeTrack
      action={action as never}
      {...props}
    />,
  );
}

describe('a trilha no rascunho', () => {
  it('científico sem trilha cadastrada: o aviso explica e não há seletor vazio', () => {
    desenhar({ tracks: [], trackRequired: true });
    expect(screen.getByTestId('draft-track-missing')).toHaveTextContent(/precisa de uma trilha/);
    expect(screen.queryByTestId('draft-track')).toBeNull();
  });

  it('científico com trilhas: a opção vazia não se oferece como "sem trilha"', () => {
    desenhar({ tracks: [{ id: 't1', name: 'Educação' }], trackRequired: true });
    expect(screen.getByText('Trilha (obrigatória)')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Escolha a trilha do trabalho' })).toBeInTheDocument();
    expect(screen.queryByText(/Sem trilha/)).toBeNull();
  });

  it('não científico: "Sem trilha" continua uma escolha válida e não há aviso', () => {
    desenhar({ tracks: [{ id: 't1', name: 'Educação' }], trackRequired: false });
    expect(screen.getByRole('option', { name: /Sem trilha/ })).toBeInTheDocument();
    expect(screen.queryByTestId('draft-track-missing')).toBeNull();
  });
});
