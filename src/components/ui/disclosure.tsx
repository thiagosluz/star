'use client';

import { useState } from 'react';

/**
 * `<details>` cujo estado ABERTO é de quem usa a tela, depois do primeiro desenho.
 *
 * Um `<details open={cálculo}>` renderizado pelo servidor é REESCRITO a cada
 * revalidação: criar o QR muda o "próximo passo", o cálculo vira `false` e o bloco
 * fecha sozinho — com a mensagem de sucesso dentro. Aqui o cálculo só decide como a
 * tela NASCE; depois vale o clique. Continua sendo `<details>`: abre e fecha sem
 * JavaScript.
 */
export function Disclosure({
  initialOpen,
  summary,
  children,
  className,
  summaryClassName,
  testId,
  dataAttributes,
}: {
  initialOpen: boolean;
  summary: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  summaryClassName?: string;
  testId?: string;
  dataAttributes?: Record<`data-${string}`, string>;
}) {
  const [open, setOpen] = useState(initialOpen);
  return (
    <details
      className={className}
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      // Campo inválido dentro de um bloco fechado travaria o envio sem dizer onde: abre.
      onInvalidCapture={() => setOpen(true)}
      data-testid={testId}
      {...dataAttributes}
    >
      <summary className={`cursor-pointer list-none [&::-webkit-details-marker]:hidden ${summaryClassName ?? ''}`}>
        {summary}
      </summary>
      {children}
    </details>
  );
}
