'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Palette } from 'lucide-react';

import { colorFieldMessage, isPaintableColor, toPickerHex, type ColorSuggestion } from '@/domain/ui/color-field-rules';
import { Input } from './form';

/**
 * Campo de cor: amostra clicável (abre o seletor visual), texto livre e, se houver,
 * sugestões prontas. O valor ENVIADO é o do texto — regras em `color-field-rules.ts`.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE O CAMPO DISPARA `change` QUANDO A COR VEM DO SELETOR OU DA SUGESTÃO
 * ─────────────────────────────────────────────────────────────────────────────
 *  Mudar o `value` pelo estado do React não gera evento no DOM, e quem escuta o
 *  formulário (a prévia ao vivo da carta, o aviso de alterações não salvas) só
 *  saberia da cor nova na próxima tecla. O evento sai DEPOIS do render, quando o
 *  campo de texto já tem o valor — antes disso a prévia leria a cor antiga.
 */
export function ColorField({
  label,
  name,
  defaultValue,
  placeholder,
  hint,
  suggestions = [],
  testId,
  value: controlled,
  onValueChange,
  clearLabel,
  inputTestId,
}: {
  label: string;
  name: string;
  defaultValue?: string | null;
  /** O exemplo do campo e a cor em que o seletor abre quando o campo está vazio. */
  placeholder: string;
  hint?: string;
  suggestions?: readonly ColorSuggestion[];
  /** Prefixo dos `data-testid`; o padrão é o `name`. */
  testId?: string;
  /** Controlado: quem está fora também usa a cor (a prévia da cota, a categoria que a sugere). */
  value?: string;
  onValueChange?: (value: string) => void;
  /** Rótulo do botão que esvazia o campo ("sem cor"); sem ele, o botão não aparece. */
  clearLabel?: string;
  /** `data-testid` do campo de texto (o padrão é `<prefixo>-text`). */
  inputTestId?: string;
}) {
  const id = useId();
  const prefix = testId ?? `color-${name}`;
  const [own, setOwn] = useState(defaultValue ?? '');
  const value = controlled ?? own;
  const setValue = (next: string) => {
    if (controlled === undefined) setOwn(next);
    onValueChange?.(next);
  };
  const textRef = useRef<HTMLInputElement>(null);
  const announce = useRef(false);

  useEffect(() => {
    if (!announce.current) return;
    announce.current = false;
    textRef.current?.dispatchEvent(new Event('change', { bubbles: true }));
  }, [value]);

  function pick(next: string) {
    announce.current = true;
    setValue(next);
  }

  const paintable = isPaintableColor(value);
  const message = colorFieldMessage(value, hint);

  return (
    <div className="space-y-1.5 text-sm font-medium text-foreground" data-testid={prefix}>
      <label htmlFor={id} className="block">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <label
          title="Clique para escolher a cor"
          data-testid={`${prefix}-swatch`}
          className={`relative flex size-9 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-sm border transition hover:ring-2 hover:ring-ring/40 ${
            paintable ? 'border-border' : 'border-dashed border-muted-foreground/50 bg-muted text-muted-foreground'
          }`}
          style={{ backgroundColor: paintable ? value.trim() : undefined }}
          data-empty={paintable ? undefined : 'true'}
        >
          {/**
           * Sem cor válida o quadrado ficava em branco e parecia um campo quebrado.
           * Tracejado com a paleta diz "nenhuma cor escolhida — vale o padrão".
           */}
          {paintable ? null : <Palette className="size-4" aria-hidden />}
          <input
            type="color"
            aria-label="Escolher no seletor visual"
            data-testid={`${prefix}-picker`}
            value={toPickerHex(value, placeholder)}
            onChange={(event) => pick(event.target.value)}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
          />
        </label>
        <Input
          ref={textRef}
          id={id}
          name={name}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder={placeholder}
          aria-invalid={message !== hint || undefined}
          data-testid={inputTestId ?? `${prefix}-text`}
          className="h-9"
        />
      </div>
      {suggestions.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5" data-testid={`${prefix}-suggestions`}>
          {suggestions.map((suggestion) => {
            const selected = value.trim().toLowerCase() === suggestion.value.toLowerCase();
            return (
              <button
                key={`${suggestion.label}-${suggestion.value}`}
                type="button"
                title={`${suggestion.label} (${suggestion.value})`}
                aria-label={`Usar a cor ${suggestion.label}`}
                aria-pressed={selected}
                onClick={() => pick(suggestion.value)}
                className={`size-5 rounded-full border transition hover:scale-110 focus-visible:ring-2 focus-visible:ring-ring ${
                  selected ? 'border-foreground ring-2 ring-ring/50' : 'border-border'
                }`}
                style={{ backgroundColor: suggestion.value }}
                data-testid={`${prefix}-swatch-${suggestion.label.toLowerCase()}`}
              />
            );
          })}
          {clearLabel ? (
            <button
              type="button"
              onClick={() => pick('')}
              className="rounded-sm border border-border px-2 py-0.5 text-xs font-normal text-muted-foreground hover:bg-accent"
              data-testid={`${inputTestId ?? prefix}-clear`}
            >
              {clearLabel}
            </button>
          ) : null}
        </div>
      ) : null}
      {message ? <p className="text-xs font-normal text-muted-foreground">{message}</p> : null}
    </div>
  );
}
