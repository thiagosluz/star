'use client';

import { useRef, useState } from 'react';

export interface KeyedRow<T> {
  /** Identidade da linha enquanto o formulário está aberto; nunca vai para o servidor. */
  key: string;
  value: T;
}

/**
 * ─── A LINHA TEM IDENTIDADE, NÃO POSIÇÃO (FASE 198 · ADR-709) ────────────────
 *  Com `key={index}` e campos não controlados, remover a 1ª linha fazia o React
 *  descartar a ÚLTIMA: o texto digitado ficava preso ao lugar, e não à linha. As chaves
 *  iniciais derivam da posição para o servidor e o navegador concordarem na hidratação.
 */
export function useKeyedRows<T>(initial: readonly T[]) {
  const [rows, setRows] = useState<KeyedRow<T>[]>(() =>
    initial.map((value, index) => ({ key: `inicial-${index}`, value })),
  );
  const nextId = useRef(0);

  return {
    rows,
    add(value: T) {
      nextId.current += 1;
      const key = `nova-${nextId.current}`;
      setRows((current) => [...current, { key, value }]);
    },
    remove(key: string) {
      setRows((current) => current.filter((row) => row.key !== key));
    },
    update(key: string, change: (value: T) => T) {
      setRows((current) =>
        current.map((row) => (row.key === key ? { ...row, value: change(row.value) } : row)),
      );
    },
  };
}
