/**
 * As fontes do produto, guardadas no repositório.
 *
 * O `next/font/google` baixava as duas a cada build, e o Google não devolve sempre os mesmos
 * arquivos: o desenho das letras mudava sem ninguém tocar no código (e a regressão visual
 * reprovava), e sem internet o build caía. Atualizar a fonte agora é uma decisão: trocar os
 * arquivos e regravar as imagens do `f62`.
 *
 * O nome da constante É o nome da família que o Next publica: `fontes.css` usa os mesmos, para
 * os outros alfabetos completarem a mesma fonte.
 *
 * Licença: SIL Open Font License 1.1 (`*-OFL.txt`, ao lado).
 */
import localFont from 'next/font/local';

import './fontes.css';

export const inter = localFont({
  src: './inter-latin.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  variable: '--font-inter',
  adjustFontFallback: false,
  fallback: ['inter Reserva'],
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+??, U+131, U+152-153, U+2BB-2BC, U+2C6, U+2DA, U+2DC, U+304, U+308, U+329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    },
  ],
});

export const plusJakarta = localFont({
  src: './plus-jakarta-sans-latin.woff2',
  weight: '600 700',
  style: 'normal',
  display: 'swap',
  variable: '--font-jakarta',
  adjustFontFallback: false,
  fallback: ['plusJakarta Reserva'],
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+??, U+131, U+152-153, U+2BB-2BC, U+2C6, U+2DA, U+2DC, U+304, U+308, U+329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    },
  ],
});
