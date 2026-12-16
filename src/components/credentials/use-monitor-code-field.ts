'use client';

import { useCallback, useRef, useState } from 'react';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  O CAMPO DO CÓDIGO NO BALCÃO — só esvazia se ninguém mexeu nele depois do envio
 *
 *  A resposta da leitura chega dezenas de milissegundos depois do envio — e nesse
 *  intervalo o operador (ou o leitor USB, que "digita" sozinho) já pode ter posto o
 *  PRÓXIMO código no campo. Esvaziar sem olhar apagava esse código em silêncio: a pessoa
 *  seguinte ficava sem registro. O critério é EDIÇÃO, não valor: reler o mesmo crachá (a
 *  saída logo depois da entrada) também é intenção nova. Era isto que derrubava o E2E do
 *  credenciamento de vez em quando: o código da saída sumia antes do clique.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export function useMonitorCodeField() {
  const [code, setCode] = useState('');
  const editsRef = useRef(0);
  const editsAtSubmitRef = useRef(0);

  /** Digitação ou bip do leitor: conta como edição da pessoa. */
  const editCode = useCallback((value: string) => {
    editsRef.current += 1;
    setCode(value);
  }, []);

  /** Marca o envio do formulário; a resposta compara com este instante. */
  const markSubmitted = useCallback(() => {
    editsAtSubmitRef.current = editsRef.current;
  }, []);

  const editsNow = useCallback(() => editsRef.current, []);
  const editsAtSubmit = useCallback(() => editsAtSubmitRef.current, []);

  const clearIfUntouched = useCallback((editsWhenSent: number) => {
    if (editsRef.current === editsWhenSent) setCode('');
  }, []);

  return { code, setCode, editCode, markSubmitted, editsNow, editsAtSubmit, clearIfUntouched };
}
