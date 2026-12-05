/**
 * O campo de cor, usado como a pessoa usa: escolher no seletor visual ou numa
 * sugestão preenche o campo ENVIADO (o de texto), o formulário fica sabendo na hora
 * (é assim que a prévia da carta acompanha) e vazio continua vazio — o seletor nativo
 * não inventa `#000000`.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ColorField } from '@/components/ui/color-field';
import { cardPaletteSuggestions } from '@/domain/gamification/card-rules';
import { toPickerHex } from '@/domain/ui/color-field-rules';

function montar(defaultValue?: string) {
  const ouvinte = vi.fn<(valor: string) => void>();
  const { container } = render(
    <form>
      <ColorField
        label="Cor de brilho"
        name="paletteGlow"
        placeholder="#c084fc"
        defaultValue={defaultValue}
        suggestions={cardPaletteSuggestions('glow')}
      />
    </form>,
  );
  const form = container.querySelector('form')!;
  /** Ouvinte NATIVO, como o da prévia da carta: o `onChange` do React não o representa. */
  form.addEventListener('change', (event) => {
    const alvo = event.target as HTMLInputElement;
    if (alvo.name) ouvinte(alvo.value);
  });
  return { form, ouvinte, texto: screen.getByLabelText('Cor de brilho') as HTMLInputElement };
}

describe('campo de cor', () => {
  it('o seletor visual preenche o campo de texto, que é o enviado', () => {
    const { form, ouvinte, texto } = montar();
    fireEvent.change(screen.getByTestId('color-paletteGlow-picker'), { target: { value: '#123456' } });
    expect(texto.value).toBe('#123456');
    expect(new FormData(form).get('paletteGlow')).toBe('#123456');
    expect(ouvinte).toHaveBeenCalledWith('#123456');
  });

  it('a sugestão preenche, marca-se como escolhida e avisa o formulário', () => {
    const { ouvinte, texto } = montar();
    const epica = screen.getByRole('button', { name: 'Usar a cor Épica' });
    fireEvent.click(epica);
    expect(texto.value).toBe('#c084fc');
    expect(epica).toHaveAttribute('aria-pressed', 'true');
    expect(ouvinte).toHaveBeenCalledWith('#c084fc');
  });

  it('vazio continua vazio: o seletor abre no exemplo, mas nada é enviado', () => {
    const { form } = montar();
    expect(new FormData(form).get('paletteGlow')).toBe('');
    expect((screen.getByTestId('color-paletteGlow-picker') as HTMLInputElement).value).toBe('#c084fc');
    /** Só o campo de texto tem `name`: o seletor nativo nunca vai para o servidor. */
    expect([...new FormData(form).keys()]).toEqual(['paletteGlow']);
  });

  it('digitar continua valendo, e o valor inválido diz o motivo', () => {
    const { texto } = montar('#7c3aed');
    fireEvent.change(texto, { target: { value: 'roxo' } });
    expect(screen.getByText('Valor inválido: use #rrggbb ou oklch(…)')).toBeInTheDocument();
    fireEvent.change(texto, { target: { value: 'oklch(0.6 0.2 300)' } });
    expect(screen.queryByText(/Valor inválido/)).not.toBeInTheDocument();
  });

  it('o seletor nativo só recebe #rrggbb', () => {
    expect(toPickerHex('#ABC', '#000000')).toBe('#aabbcc');
    expect(toPickerHex('oklch(0.6 0.2 300)', '#c084fc')).toBe('#c084fc');
    expect(toPickerHex('', 'inválido')).toBe('#000000');
  });
});
