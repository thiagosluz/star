/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — O texto dos artigos da central de ajuda (FASE 189 · ADR-681)
 *
 *  Os artigos vivem em `conteudo/ajuda/*.md`, versionados com o código. Este módulo
 *  lê o cabeçalho (`---` chave: valor `---`) e um SUBCONJUNTO de Markdown e devolve
 *  uma árvore de dados. Quem desenha é o React (`HelpArticleBody`), nó por nó.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE UM SUBCONJUNTO, E NÃO UMA BIBLIOTECA DE MARKDOWN
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Uma biblioteca completa devolve HTML, e HTML pronto só entra na página por
 *  injeção de marcação crua — a porta que a CSP com nonce (ADR-593) e a lista
 *  congelada da catraca mantêm fechada. Os artigos precisam de pouco: títulos, parágrafos,
 *  listas (passos), negrito, código, links, capturas de tela e avisos. O que não está
 *  aqui vira TEXTO, nunca marcação: um artigo mal escrito sai feio, não perigoso.
 * ═══════════════════════════════════════════════════════════════════════════════
 */

export type HelpInline =
  | { kind: 'text'; text: string }
  | { kind: 'strong'; text: string }
  | { kind: 'code'; text: string }
  | { kind: 'link'; text: string; href: string };

export interface HelpListItem {
  inlines: HelpInline[];
  /** Captura de tela do passo (`![alt](captura:id)` recuada sob o item). */
  image?: { id: string; alt: string };
}

export type HelpBlock =
  | { kind: 'heading'; level: 2 | 3; text: string; id: string }
  | { kind: 'paragraph'; inlines: HelpInline[] }
  | { kind: 'list'; ordered: boolean; start: number; items: HelpListItem[] }
  | { kind: 'image'; id: string; alt: string }
  | { kind: 'callout'; tone: 'dica' | 'atencao'; inlines: HelpInline[] };

export interface ParsedHelpSource {
  meta: Record<string, string | string[]>;
  blocks: HelpBlock[];
}

const IMAGE_LINE = /^!\[([^\]]*)\]\(captura:([a-z0-9-]+)\)$/;
const ORDERED_ITEM = /^(\d+)\.\s+(.*)$/;
const UNORDERED_ITEM = /^[-*]\s+(.*)$/;
const HEADING = /^(#{2,3})\s+(.*)$/;

/** Âncora estável do título: sem acento, minúscula, hífen no lugar do resto. */
export function headingAnchor(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Cabeçalho entre `---`. Valor entre colchetes vira lista (`[a, b]`); o resto é texto.
 * Sem YAML de verdade de propósito: aninhamento e tipos implícitos (`no` → falso)
 * são as armadilhas que um cabeçalho de quinze chaves não precisa carregar.
 */
function parseFrontmatter(lines: string[]): { meta: ParsedHelpSource['meta']; rest: string[] } {
  const meta: ParsedHelpSource['meta'] = {};
  if (lines[0]?.trim() !== '---') return { meta, rest: lines };
  const end = lines.findIndex((line, index) => index > 0 && line.trim() === '---');
  if (end < 0) return { meta, rest: lines };

  for (const line of lines.slice(1, end)) {
    const separator = line.indexOf(':');
    if (separator <= 0) continue;
    const key = line.slice(0, separator).trim();
    const raw = line.slice(separator + 1).trim();
    if (raw.startsWith('[') && raw.endsWith(']')) {
      meta[key] = raw
        .slice(1, -1)
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
    } else {
      meta[key] = raw.replace(/^"(.*)"$/, '$1');
    }
  }
  return { meta, rest: lines.slice(end + 1) };
}

/**
 * Trechos em linha: `**negrito**`, `` `código` `` e `[rótulo](destino)`. Marca sem par
 * fica como texto — o leitor vê o asterisco, e não some uma frase inteira.
 */
export function parseInlines(source: string): HelpInline[] {
  const result: HelpInline[] = [];
  const pattern = /\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let cursor = 0;
  for (const match of source.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > cursor) result.push({ kind: 'text', text: source.slice(cursor, index) });
    if (match[1] !== undefined) result.push({ kind: 'strong', text: match[1] });
    else if (match[2] !== undefined) result.push({ kind: 'code', text: match[2] });
    else result.push({ kind: 'link', text: match[3] ?? '', href: match[4] ?? '' });
    cursor = index + match[0].length;
  }
  if (cursor < source.length) result.push({ kind: 'text', text: source.slice(cursor) });
  return result;
}

export function parseHelpSource(source: string): ParsedHelpSource {
  const { meta, rest } = parseFrontmatter(source.replace(/\r\n?/g, '\n').split('\n'));
  const blocks: HelpBlock[] = [];
  let paragraph: string[] = [];
  let list: Extract<HelpBlock, { kind: 'list' }> | null = null;
  let inCallout = false;

  const flushParagraph = () => {
    if (paragraph.length) blocks.push({ kind: 'paragraph', inlines: parseInlines(paragraph.join(' ')) });
    paragraph = [];
  };
  const flushList = () => {
    if (list) blocks.push(list);
    list = null;
  };

  for (const rawLine of rest) {
    const indented = /^\s{2,}\S/.test(rawLine);
    const line = rawLine.trim();

    const continuesCallout = inCallout;
    inCallout = false;
    if (!line) {
      flushParagraph();
      continue;
    }

    // Linha recuada sob um item da lista: captura do passo ou continuação do texto.
    if (indented && list) {
      const current: HelpListItem | undefined = (list as Extract<HelpBlock, { kind: 'list' }>).items.at(-1);
      const image = IMAGE_LINE.exec(line);
      if (current && image) current.image = { alt: image[1] ?? '', id: image[2] ?? '' };
      else if (current) current.inlines.push(...parseInlines(` ${line}`));
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      flushParagraph();
      flushList();
      const text = (heading[2] ?? '').trim();
      blocks.push({ kind: 'heading', level: heading[1] === '##' ? 2 : 3, text, id: headingAnchor(text) });
      continue;
    }

    const image = IMAGE_LINE.exec(line);
    if (image) {
      flushParagraph();
      flushList();
      blocks.push({ kind: 'image', alt: image[1] ?? '', id: image[2] ?? '' });
      continue;
    }

    if (line.startsWith('>')) {
      flushParagraph();
      flushList();
      const text = line.replace(/^>\s?/, '');
      const previous = blocks.at(-1);
      // Duas linhas seguidas de `>` são o MESMO aviso, como no Markdown comum.
      inCallout = true;
      if (continuesCallout && previous?.kind === 'callout') {
        previous.inlines.push(...parseInlines(` ${text}`));
      } else {
        const tone = /^\*\*aten[cç][aã]o/i.test(text) ? 'atencao' : 'dica';
        blocks.push({ kind: 'callout', tone, inlines: parseInlines(text) });
      }
      continue;
    }

    const ordered = ORDERED_ITEM.exec(line);
    const unordered = ordered ? null : UNORDERED_ITEM.exec(line);
    if (ordered || unordered) {
      flushParagraph();
      const isOrdered = Boolean(ordered);
      if (!list || list.ordered !== isOrdered) {
        flushList();
        list = {
          kind: 'list',
          ordered: isOrdered,
          start: ordered ? Number(ordered[1]) : 1,
          items: [],
        };
      }
      list.items.push({ inlines: parseInlines((ordered ? ordered[2] : unordered?.[1]) ?? '') });
      continue;
    }

    flushList();
    paragraph.push(line);
  }

  flushParagraph();
  flushList();
  return { meta, blocks };
}

/** Texto corrido do artigo, para a busca e para o trecho mostrado no resultado. */
export function helpBlocksToPlainText(blocks: readonly HelpBlock[]): string {
  const inlineText = (inlines: readonly HelpInline[]) => inlines.map((inline) => inline.text).join('');
  return blocks
    .map((block) => {
      switch (block.kind) {
        case 'heading':
          return block.text;
        case 'paragraph':
        case 'callout':
          return inlineText(block.inlines);
        case 'list':
          return block.items.map((item) => inlineText(item.inlines)).join(' ');
        case 'image':
          return block.alt;
      }
    })
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}
