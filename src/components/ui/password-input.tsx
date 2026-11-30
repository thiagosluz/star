'use client';

import { Eye, EyeOff } from 'lucide-react';
import { useState, type ComponentProps } from 'react';

import { fieldControlClasses } from '@/components/ui/form';
import { cn } from '@/lib/utils/cn';

/**
 * Campo de senha com alternância acessível de visibilidade ("olhinho").
 *
 * Usa os mesmos tokens de `Input` (`fieldControlClasses` + `h-11`) e reserva
 * espaço à direita (`pr-11`) para que o botão nunca sobreponha o texto nem
 * conflite com a área clicável.
 */
export function PasswordInput({
  className,
  toggleTestId,
  ...props
}: Omit<ComponentProps<'input'>, 'type'> & {
  toggleTestId?: string;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <input
        {...props}
        type={visible ? 'text' : 'password'}
        className={cn(fieldControlClasses, 'h-11 pr-11', className)}
      />
      <button
        type="button"
        onClick={() => setVisible((current) => !current)}
        aria-label={visible ? 'Ocultar caracteres' : 'Exibir caracteres'}
        aria-pressed={visible}
        title={visible ? 'Ocultar caracteres' : 'Exibir caracteres'}
        data-testid={toggleTestId}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-sm text-on-surface-variant transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {visible ? (
          <EyeOff className="size-4" aria-hidden />
        ) : (
          <Eye className="size-4" aria-hidden />
        )}
      </button>
    </div>
  );
}
