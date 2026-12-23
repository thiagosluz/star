'use client';

import { useState } from 'react';

import { Textarea } from './form';

function parseLines(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

/**
 * Caixa "um item por linha" que devolve a LISTA (FASE 202 · ADR-736).
 *
 * O texto digitado mora aqui. Quando a caixa era montada de volta a partir da lista já
 * limpa, o Enter e o espaço no fim sumiam no mesmo instante: não dava para começar a linha
 * seguinte. Se a lista muda por fora (importar, restaurar), a caixa acompanha a lista.
 */
export function OnePerLineTextarea({
  value,
  onValueChange,
  ...props
}: Omit<React.ComponentProps<typeof Textarea>, 'value' | 'defaultValue' | 'onChange'> & {
  value: readonly string[];
  onValueChange: (next: string[]) => void;
}) {
  const [text, setText] = useState(() => value.join('\n'));
  const joined = value.join('\n');
  const shown = parseLines(text).join('\n') === joined ? text : joined;

  return (
    <Textarea
      {...props}
      value={shown}
      onChange={(event) => {
        setText(event.target.value);
        onValueChange(parseLines(event.target.value));
      }}
    />
  );
}
