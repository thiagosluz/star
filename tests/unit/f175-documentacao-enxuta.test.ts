/**
 * FASE 175 — a documentação de entrada cabe numa leitura.
 *
 * O README tinha 219 KB (172 linhas de índice de fases) e as dívidas, 163 KB (a maior parte
 * era histórico do que já foi quitado). Ninguém lê isso para começar. O índice, as
 * capacidades e as limitações foram para `docs/`, e o histórico das dívidas para
 * `dividas-quitadas.md` — movidos como estavam. Estas catracas impedem a volta: o tamanho
 * tem teto, e o que saiu do README continua achável (índice completo, links vivos).
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { describe, expect, it } from 'vitest';

const RAIZ = process.cwd();
const ler = (rel: string) => readFileSync(join(RAIZ, rel), 'utf8');
const bytes = (rel: string) => Buffer.byteLength(ler(rel), 'utf8');

describe('F175 · documentação enxuta', () => {
  it('o README tem no máximo 40 KB', () => {
    expect(bytes('README.md')).toBeLessThanOrEqual(40 * 1024);
  });

  it('as dívidas técnicas têm no máximo 30 KB — só o que está aberto', () => {
    const dividas = ler('docs/dividas-tecnicas.md');
    expect(bytes('docs/dividas-tecnicas.md')).toBeLessThanOrEqual(30 * 1024);
    // Linha riscada (`| ~~X~~ |`) é item quitado: o lugar dela é o histórico.
    expect(dividas).not.toMatch(/^\| ~~/m);
  });

  it('a tabela detalhada das dívidas tem tantos itens abertos quanto o Total do resumo', () => {
    const dividas = ler('docs/dividas-tecnicas.md');
    const total = Number(dividas.match(/\| \*\*Total\*\* \| \*\*(\d+)\*\* \|/)![1]);
    const abertos = dividas.match(/^\| [A-Z]\d+ \|/gm) ?? [];
    expect(abertos).toHaveLength(total);
  });

  it('todo documento de fase está no índice (o plano de fase acompanha o próprio documento)', () => {
    const indice = ler('docs/indice.md');
    const fases = readdirSync(join(RAIZ, 'docs')).filter(
      (nome) => /^fase-.*\.md$/.test(nome) && !nome.endsWith('-plano.md'),
    );
    expect(fases.length).toBeGreaterThan(150);
    expect(fases.filter((nome) => !indice.includes(`](${nome})`))).toEqual([]);
  });

  it('o README aponta para o que saiu dele, e os links dos documentos movidos estão vivos', () => {
    const readme = ler('README.md');
    for (const destino of ['docs/indice.md', 'docs/capacidades.md', 'docs/limitacoes.md', 'docs/dividas-quitadas.md']) {
      expect(readme, destino).toContain(`](${destino})`);
    }

    const quebrados: string[] = [];
    for (const doc of ['docs/indice.md', 'docs/capacidades.md', 'docs/limitacoes.md', 'docs/dividas-tecnicas.md']) {
      for (const [, alvo] of ler(doc).matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)) {
        if (/^https?:/.test(alvo!)) continue;
        if (!existsSync(normalize(join(RAIZ, dirname(doc), alvo!)))) quebrados.push(`${doc} → ${alvo}`);
      }
    }
    expect(quebrados).toEqual([]);
  });
});
