/**
 * FASE 174 — empacota o worker num arquivo só (`dist/worker/index.mjs`).
 *
 * ─── Por que empacotar
 * O worker rodava `tsx` sobre `src/` e levava o `node_modules` de produção INTEIRO
 * (Next, React, AWS SDK, ferramentas de build): 1,58 GB de imagem para um processo que
 * usa ~110 arquivos de `src/` e meia dúzia de pacotes. O bundle carrega exatamente o
 * grafo que o worker importa — o que ele não importa não chega à imagem.
 *
 * ─── O que fica de fora do bundle (e por quê)
 * • `sharp`: tem binário nativo (libvips) que não se empacota; vai copiado ao lado,
 *   com as dependências dele, em `dist/worker/node_modules`.
 * • `next`: o único uso é `import('next/cache')` dentro de try/catch (invalidar o
 *   cache de página quando QUEM chama é o web). No worker a importação falha e o
 *   catch a ignora — é o comportamento certo: o worker não tem cache de página.
 * • `msgpackr-extract`: acelerador nativo OPCIONAL do BullMQ; sem ele o `msgpackr`
 *   usa a implementação em JavaScript.
 *
 * A prova de que nada mais faltou é rodar o bundle num diretório que só tem ele e
 * os pacotes copiados — o Dockerfile faz isso no build da imagem.
 */
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const saida = path.join(raiz, 'dist/worker');

/** Pacotes que vão para `dist/worker/node_modules`, como estão no `node_modules`. */
export const PACOTES_NATIVOS = ['sharp', '@img', 'detect-libc', 'semver'];

rmSync(saida, { recursive: true, force: true });
mkdirSync(saida, { recursive: true });

await build({
  absWorkingDir: raiz,
  entryPoints: ['src/workers/index.ts'],
  outfile: path.join(saida, 'index.mjs'),
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  tsconfig: 'tsconfig.json',
  external: ['sharp', 'next', 'next/*', 'msgpackr-extract'],
  // Dependências CommonJS empacotadas em ESM ainda chamam `require` — o ESM não tem.
  banner: { js: "import { createRequire as __criarRequire } from 'node:module'; const require = __criarRequire(import.meta.url);" },
  sourcemap: 'linked',
  legalComments: 'none',
  logLevel: 'warning',
});

for (const pacote of PACOTES_NATIVOS) {
  const origem = path.join(raiz, 'node_modules', pacote);
  if (!existsSync(origem)) throw new Error(`pacote nativo do worker ausente: ${pacote}`);
  cpSync(origem, path.join(saida, 'node_modules', pacote), { recursive: true, dereference: true });
}

const copiados = readdirSync(path.join(saida, 'node_modules', '@img'));
console.log(`worker empacotado em dist/worker (sharp + @img/{${copiados.join(',')}})`);
