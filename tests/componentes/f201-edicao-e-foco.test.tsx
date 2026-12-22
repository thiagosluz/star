/**
 * FASE 201 — o que a pessoa faz na tela: escolher o foco, editar e mover.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { AdminForm, Field } from '@/components/admin/admin-form';
import { CoverFocusField } from '@/components/admin/cover-focus-field';
import { InlineActionForm } from '@/components/admin/inline-action-form';
import { useUnsavedChanges } from '@/hooks/use-unsaved-changes';

describe('ponto de foco da capa', () => {
  it('o clique na imagem move o marcador, a amostra e as réguas; salvar envia os números', async () => {
    const action = vi.fn(async (_prev: unknown, _form: FormData) => ({ ok: true as const, message: 'Ponto de foco salvo.' }));
    render(
      <CoverFocusField tenantSlug="ufba" eventId="e1" coverUrl="/capa.webp" initialX={50} initialY={50} action={action} />,
    );

    const imagem = screen.getByTestId('cover-focus-picker');
    imagem.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100 }) as DOMRect;
    fireEvent.click(imagem, { clientX: 20, clientY: 80 });

    expect(screen.getByTestId('cover-focus-preview')).toHaveStyle({ objectPosition: '10% 80%' });
    expect(screen.getByTestId('cover-focus-x')).toHaveValue('10');
    expect(screen.getByRole('slider', { name: /De cima para baixo/ })).toHaveValue('80');

    await userEvent.click(screen.getByTestId('admin-submit'));
    await waitFor(() => expect(action).toHaveBeenCalled());
    const enviado = action.mock.calls[0]![1];
    expect([enviado.get('focalX'), enviado.get('focalY')]).toEqual(['10', '80']);
  });
});

describe('a marca de alteração por salvar', () => {
  it('nasce ao digitar e some depois de salvar', async () => {
    const user = userEvent.setup();
    render(
      <AdminForm action={async () => ({ ok: true, message: 'Salvo.' })} submitLabel="Salvar" testId="sala">
        <Field label="Nome" name="name" />
      </AdminForm>,
    );
    const form = screen.getByTestId('sala');
    expect(form).not.toHaveAttribute('data-dirty');

    await user.type(screen.getByLabelText('Nome'), 'Sala 1');
    expect(form).toHaveAttribute('data-dirty', 'true');

    await user.click(screen.getByTestId('admin-submit'));
    await waitFor(() => expect(form).not.toHaveAttribute('data-dirty'));
  });

  it('com dois editores abertos, só sai do corpo quando o último é salvo', () => {
    function Editor({ sujo }: { sujo: boolean }) {
      useUnsavedChanges(sujo);
      return null;
    }
    const tela = (a: boolean, b: boolean) => (
      <>
        <Editor sujo={a} />
        <Editor sujo={b} />
      </>
    );
    const { rerender, unmount } = render(tela(true, true));
    expect(document.body.dataset.unsaved).toBe('true');
    rerender(tela(false, true));
    expect(document.body.dataset.unsaved).toBe('true');
    rerender(tela(false, false));
    expect(document.body.dataset.unsaved).toBeUndefined();
    unmount();
  });
});

describe('botões repetidos', () => {
  it('dizem em qual item mexem', () => {
    render(
      <InlineActionForm action={async () => ({ ok: true, message: '' })} submitLabel="Mover para antes" submitContext="a coluna A fazer" testId="mover">
        <input type="hidden" name="direction" value="up" />
      </InlineActionForm>,
    );
    expect(screen.getByRole('button', { name: 'Mover para antes a coluna A fazer' })).toBeInTheDocument();
  });
});
