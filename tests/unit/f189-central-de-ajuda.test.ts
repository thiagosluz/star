/**
 * FASE 189 — Central de ajuda: as regras puras (leitura, quem pode, trilha, "?" e busca).
 */
import { describe, expect, it } from 'vitest';

import { parseHelpSource, parseInlines } from '@/domain/help/help-markdown-rules';
import {
  HELP_NOT_HELPFUL_REASONS,
  helpAccess,
  helpReasonColumn,
  isHelpReason,
  helpArticlesForScreen,
  helpOpenHref,
  helpSnippet,
  helpTrail,
  helpUsefulness,
  matchesHelpScreen,
  parseHelpArticle,
  resolveHelpLink,
  rolesForHelpArticle,
  searchHelpArticles,
  whoCanLabel,
  type HelpArticle,
} from '@/domain/help/help-rules';

const CORPO = `
## O que você vai conseguir

Montar a **programação** do evento.

## Passo a passo

1. Abra o evento e clique em \`Programação\`.
   ![A tela de programação](captura:programacao-lista)
2. Clique em [Nova atividade](/t/{tenant}/administracao/eventos).
   O formulário abre em seguida.
3. Salve.

> **Atenção:** a sala precisa existir antes.
> Crie-a em Salas.

## O que acontece depois

A atividade aparece na página pública.

## Problemas comuns

- **Não salva**: confira o horário.
- Veja também [Criar evento](artigo:criar-evento).
`;

function fonte(extra: Record<string, string> = {}): string {
  const meta: Record<string, string> = {
    slug: 'programacao',
    titulo: 'Montar a programação',
    resumo: 'Atividades, salas e horários do evento.',
    perfis: '[organizador]',
    trilha: '3',
    permissoes: '[event:update]',
    abrir: '/t/{tenant}/administracao/eventos',
    telas: '[/t/*/administracao/eventos/*/programacao, /t/*/administracao/eventos/*/programacao/nova]',
    palavras: '[atividade, grade, horário, sala]',
    publico: 'nao',
    atualizado: '2026-12-07',
    ...extra,
  };
  const linhas = Object.entries(meta).map(([chave, valor]) => `${chave}: ${valor}`);
  return `---\n${linhas.join('\n')}\n---\n${CORPO}`;
}

function artigo(extra: Record<string, string> = {}): HelpArticle {
  const resultado = parseHelpArticle(extra.slug ?? 'programacao', fonte(extra));
  if (!resultado.ok) throw new Error(resultado.errors.join('; '));
  return resultado.article;
}

describe('F189 · leitura do Markdown', () => {
  it('lê cabeçalho, títulos, passos numerados com captura e continuação', () => {
    const { meta, blocks } = parseHelpSource(fonte());
    expect(meta.perfis).toEqual(['organizador']);
    expect(meta.titulo).toBe('Montar a programação');

    const lista = blocks.find((block) => block.kind === 'list' && block.ordered);
    expect(lista).toMatchObject({ kind: 'list', ordered: true, start: 1 });
    if (lista?.kind !== 'list') throw new Error('sem lista');
    expect(lista.items).toHaveLength(3);
    expect(lista.items[0]?.image).toEqual({ id: 'programacao-lista', alt: 'A tela de programação' });
    expect(lista.items[1]?.inlines.map((inline) => inline.text).join('')).toContain('O formulário abre em seguida.');
  });

  it('duas linhas de ">" seguidas são UM aviso, e "Atenção" muda o tom', () => {
    const avisos = parseHelpSource(fonte()).blocks.filter((block) => block.kind === 'callout');
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatchObject({ tone: 'atencao' });
    if (avisos[0]?.kind !== 'callout') throw new Error();
    expect(avisos[0].inlines.map((inline) => inline.text).join('')).toContain('Crie-a em Salas.');
  });

  it('marcação desconhecida vira TEXTO, nunca HTML', () => {
    const { blocks } = parseHelpSource('<script>alert(1)</script>\n\n**sem par');
    expect(blocks).toEqual([
      { kind: 'paragraph', inlines: [{ kind: 'text', text: '<script>alert(1)</script>' }] },
      { kind: 'paragraph', inlines: [{ kind: 'text', text: '**sem par' }] },
    ]);
  });

  it('negrito, código e link em linha', () => {
    expect(parseInlines('Use **Salvar**, `Ctrl+K` e [o guia](artigo:x).')).toEqual([
      { kind: 'text', text: 'Use ' },
      { kind: 'strong', text: 'Salvar' },
      { kind: 'text', text: ', ' },
      { kind: 'code', text: 'Ctrl+K' },
      { kind: 'text', text: ' e ' },
      { kind: 'link', text: 'o guia', href: 'artigo:x' },
      { kind: 'text', text: '.' },
    ]);
  });

  it('aceita fim de linha do Windows (CRLF)', () => {
    const resultado = parseHelpArticle('programacao', fonte().replace(/\n/g, '\r\n'));
    expect(resultado.ok).toBe(true);
  });
});

describe('F189 · conferência do artigo', () => {
  it('artigo completo passa', () => {
    expect(artigo().permissoes).toEqual(['event:update']);
  });

  it('acusa todos os problemas de uma vez', () => {
    const resultado = parseHelpArticle(
      'outro-nome',
      fonte({ perfis: '[organizador, astronauta]', permissoes: '[event:voar]', publico: 'talvez', atualizado: 'ontem' }),
    );
    expect(resultado.ok).toBe(false);
    if (resultado.ok) return;
    expect(resultado.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('difere do nome do arquivo'),
        expect.stringContaining('perfil desconhecido "astronauta"'),
        expect.stringContaining('permissão inexistente "event:voar"'),
        expect.stringContaining('"publico"'),
        expect.stringContaining('"atualizado"'),
      ]),
    );
  });

  it('exige as quatro seções, na ordem', () => {
    const semProblemas = fonte().replace('## Problemas comuns', '## Outra coisa');
    const resultado = parseHelpArticle('programacao', semProblemas);
    expect(resultado.ok).toBe(false);
    if (!resultado.ok) expect(resultado.errors).toContain('falta a seção "## Problemas comuns"');

    const trocada = fonte()
      .replace('## O que acontece depois', '## TEMP')
      .replace('## Passo a passo', '## O que acontece depois')
      .replace('## TEMP', '## Passo a passo');
    const fora = parseHelpArticle('programacao', trocada);
    expect(fora.ok).toBe(false);
  });
});

describe('F189 · quem pode', () => {
  it('é derivado do catálogo de papéis, sem a administração da plataforma', () => {
    const papeis = rolesForHelpArticle({ permissoes: ['event:update'] });
    expect(papeis).toContain('OWNER');
    expect(papeis).toContain('ORGANIZER');
    expect(papeis).not.toContain('PARTICIPANT');
    expect(papeis).not.toContain('SUPERADMIN');
    expect(whoCanLabel({ permissoes: ['event:update'] })).toContain('Organizador(a)');
    expect(whoCanLabel({ permissoes: [] })).toBe('Qualquer pessoa com conta na instituição.');
  });

  it('basta uma das permissões; sem nenhuma, diz qual papel daria acesso', () => {
    const regra = { permissoes: ['review:submit:own', 'submission:decide'] };
    expect(helpAccess(regra, new Set(['review:submit:own'])).allowed).toBe(true);
    const negado = helpAccess(regra, new Set(['registration:create']));
    expect(negado.allowed).toBe(false);
    expect(negado.roles).toContain('REVIEWER');
    expect(helpAccess({ permissoes: [] }, new Set()).allowed).toBe(true);
  });
});

describe('F189 · trilha, "?" por tela e links', () => {
  const a = { perfis: ['organizador'], trilha: 2, titulo: 'B', telas: ['/t/*/administracao/eventos/*'] };
  const b = { perfis: ['organizador'], trilha: 1, titulo: 'C', telas: ['/t/*/administracao/eventos/*/programacao'] };
  const c = { perfis: ['organizador', 'participante'], trilha: null, titulo: 'A', telas: ['/t/*/dashboard'] };

  it('a trilha segue a posição e deixa o sem posição no fim', () => {
    expect(helpTrail([a, b, c] as HelpArticle[], 'organizador').map((item) => item.titulo)).toEqual(['C', 'B', 'A']);
    expect(helpTrail([a, b, c] as HelpArticle[], 'participante').map((item) => item.titulo)).toEqual(['A']);
  });

  it('"*" casa um trecho só; a consulta e a barra final não atrapalham', () => {
    expect(matchesHelpScreen('/t/*/administracao/eventos/*', '/t/ufba/administracao/eventos/123/?aba=1')).toBe(true);
    expect(matchesHelpScreen('/t/*/administracao/eventos/*', '/t/ufba/administracao/eventos/123/programacao')).toBe(false);
    expect(matchesHelpScreen('/t/*/dashboard', '/t/ufba/dashboard')).toBe(true);
  });

  it('a tela oferece o artigo mais específico primeiro', () => {
    const tela = '/t/ufba/administracao/eventos/123/programacao';
    const comGenerico = { ...a, telas: ['/t/*/administracao/eventos/*/*'] };
    expect(helpArticlesForScreen([comGenerico, b] as HelpArticle[], tela).map((item) => item.titulo)).toEqual(['C', 'B']);
  });

  it('"Abrir esta tela" e os links do corpo usam a instituição da pessoa', () => {
    expect(helpOpenHref({ abrir: '/t/{tenant}/minha-agenda' }, 'ufba-demo')).toBe('/t/ufba-demo/minha-agenda');
    expect(helpOpenHref({ abrir: null }, 'ufba-demo')).toBeNull();
    const contexto = { articleHref: (slug: string) => `/ajuda/${slug}`, tenantSlug: null };
    expect(resolveHelpLink('artigo:criar-evento', contexto)).toBe('/ajuda/criar-evento');
    expect(resolveHelpLink('/t/{tenant}/dashboard', contexto)).toBeNull();
    expect(resolveHelpLink('/t/{tenant}/dashboard', { ...contexto, tenantSlug: 'x' })).toBe('/t/x/dashboard');
    expect(resolveHelpLink('javascript:alert(1)', contexto)).toBeNull();
  });
});

describe('F189 · busca', () => {
  const programacao = artigo();
  const certificado = artigo({
    slug: 'certificados',
    titulo: 'Emitir certificados',
    resumo: 'Gerar e enviar os certificados de participação.',
    palavras: '[pdf, emissão]',
  });

  it('ignora acento e maiúscula, e todos os termos precisam aparecer', () => {
    // O corpo de exemplo é o mesmo nos dois; o título decide quem vem primeiro.
    expect(searchHelpArticles([certificado, programacao], 'PROGRAMACAO')[0]?.article.slug).toBe('programacao');
    expect(searchHelpArticles([programacao, certificado], 'emissao').map((hit) => hit.article.slug)).toEqual(['certificados']);
    expect(searchHelpArticles([programacao, certificado], 'programação inexistente')).toEqual([]);
    expect(searchHelpArticles([programacao], 'a')).toEqual([]);
  });

  it('o título pesa mais que o corpo', () => {
    const citaNoCorpo = { ...certificado, slug: 'outro', titulo: 'Outro assunto', plainText: 'fala de programação no meio' };
    const hits = searchHelpArticles([citaNoCorpo, programacao], 'programação');
    expect(hits.map((hit) => hit.article.slug)).toEqual(['programacao', 'outro']);
  });

  it('o trecho destaca a palavra no lugar certo, mesmo com acento antes dela', () => {
    const texto = 'Na atenção à inscrição, confira a programação do evento.';
    const trecho = helpSnippet(texto, ['programacao']);
    expect(trecho).not.toBeNull();
    const destaque = trecho!.highlights[0]!;
    expect(trecho!.text.slice(destaque.start, destaque.end)).toBe('programação');
  });

  it('"Isto ajudou?" sem resposta é null, não zero', () => {
    expect(helpUsefulness({ sim: 0, nao: 0 })).toBeNull();
    expect(helpUsefulness({ sim: 3, nao: 1 })).toBe(0.75);
  });
});

describe('F189 · motivo do "Não" (complemento)', () => {
  it('só os três valores fechados são motivo; o resto é recusado', () => {
    expect(HELP_NOT_HELPFUL_REASONS.map((reason) => reason.key)).toEqual(['tela', 'caso', 'diferente']);
    expect(['tela', 'caso', 'diferente'].every(isHelpReason)).toBe(true);
    for (const forjado of ['', 'TELA', 'outro', 'reasonNotFound', null, 3]) expect(isHelpReason(forjado)).toBe(false);
  });

  it('cada motivo tem o seu contador, sem repetir coluna', () => {
    const colunas = HELP_NOT_HELPFUL_REASONS.map((reason) => helpReasonColumn(reason.key));
    expect(colunas).toEqual(['reasonNotFound', 'reasonMissingCase', 'reasonDidNotWork']);
    expect(new Set(colunas).size).toBe(colunas.length);
  });
});
