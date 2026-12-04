/**
 * FASE 175 — preparação dos testes de componente.
 *
 * `jest-dom` dá os verificadores que falam a língua de quem usa a tela
 * (`toBeVisible`, `toHaveAccessibleName`); `cleanup` desmonta o que cada teste
 * montou, para um teste não enxergar a tela do anterior.
 */
import '@testing-library/jest-dom/vitest';

import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => {
  cleanup();
});

// O jsdom não mede layout nem lê preferências do sistema; os componentes só perguntam
// "a pessoa pediu menos movimento?" e pedem para rolar até a linha — basta responder.
window.matchMedia ??= (query: string) =>
  ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }) as MediaQueryList;
Element.prototype.scrollIntoView ??= function () {};
