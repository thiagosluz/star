/**
 * FASE 202 — remover um critério remove AQUELE critério, e a caixa "um por linha" aceita Enter.
 */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { RubricEditor } from '@/components/admin/rubric-editor';
import { AuthorEditor } from '@/components/review/author-editor';
import { OnePerLineTextarea } from '@/components/ui';

const criterio = (key: string, label: string, weight: number) => ({ key, label, weight, maxScore: 10 });

describe('rubrica', () => {
  it('remover o primeiro preserva os outros, com a chave de cada um', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <RubricEditor
        scopeLabel="Trilha X"
        criteria={[criterio('a', 'Originalidade', 3), criterio('b', 'Clareza', 2), criterio('c', 'Método', 5)] as never}
      />,
    );
    const peso = screen.getByLabelText('Trilha X: peso do critério 2');
    await user.clear(peso);
    await user.type(peso, '4');
    expect(screen.getByTestId('rubric-weight-sum')).toHaveTextContent('13');

    await user.click(screen.getByRole('button', { name: 'Trilha X: remover o critério 1' }));

    expect(screen.getByLabelText('Trilha X: rótulo do critério 1')).toHaveValue('Clareza');
    expect(screen.getByLabelText('Trilha X: rótulo do critério 2')).toHaveValue('Método');
    expect(screen.getByLabelText('Trilha X: peso do critério 1')).toHaveValue(4);
    const chaves = [...container.querySelectorAll<HTMLInputElement>('input[name="rubricKey"]')].map((i) => i.value);
    expect(chaves.slice(0, 2)).toEqual(['b', 'c']);
    expect(screen.getByTestId('rubric-weight-sum')).toHaveTextContent('10');
  });
});

describe('um item por linha', () => {
  function Caixa({ inicial }: { inicial: string[] }) {
    const [lista, setLista] = useState(inicial);
    return (
      <>
        <OnePerLineTextarea aria-label="Opções" value={lista} onValueChange={setLista} />
        <button type="button" onClick={() => setLista(['Importado'])}>
          Importar
        </button>
        <output>{lista.join('|')}</output>
      </>
    );
  }

  it('Enter e espaço ficam na caixa, e a lista sai limpa', async () => {
    const user = userEvent.setup();
    render(<Caixa inicial={['Um']} />);
    await user.type(screen.getByLabelText('Opções'), '{Enter}Muito bom{Enter}');
    expect(screen.getByLabelText('Opções')).toHaveValue('Um\nMuito bom\n');
    expect(screen.getByRole('status')).toHaveTextContent('Um|Muito bom');
  });

  it('acompanha a lista que muda por fora', async () => {
    const user = userEvent.setup();
    render(<Caixa inicial={['Um']} />);
    await user.click(screen.getByRole('button', { name: 'Importar' }));
    expect(screen.getByLabelText('Opções')).toHaveValue('Importado');
  });
});

describe('autoria', () => {
  it('mover um autor leva junto o foco do teclado', async () => {
    const user = userEvent.setup();
    const autor = (name: string, isCorresponding = false) => ({
      userId: null, name, email: null, institution: null, orcidId: null, isCorresponding,
    });
    render(
      <AuthorEditor
        tenantSlug="x"
        submissionId="s"
        authors={[autor('Ana', true), autor('Bia'), autor('Caio')]}
        action={async () => ({ ok: true, message: 'ok' })}
        editable
      />,
    );
    const subir = screen.getByRole('button', { name: 'Mover Caio para cima' });
    subir.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByLabelText('Nome do autor 2')).toHaveValue('Caio');
    expect(screen.getByRole('button', { name: 'Mover Caio para cima' })).toHaveFocus();
  });
});
