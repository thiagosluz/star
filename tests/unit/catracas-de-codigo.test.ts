/**
 * FASE 175 — catracas que varrem o código inteiro, num lugar só.
 *
 * Uma catraca lê o código-fonte porque a regra que ela protege É sobre o código —
 * "ninguém mais faz X" —, não sobre o que a tela faz. Essas regras moravam espalhadas
 * nos testes das fases que as criaram, misturadas com buscas de texto que só fingiam
 * testar comportamento. Aqui ficam só as de varredura, cada uma com a regra que protege
 * e a fase que a criou. Comportamento se prova usando a tela (tests/componentes, E2E).
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

import { hasAuditEntityLabel } from '@/domain/admin/audit-presentation-rules';
import type { HelpBlock, HelpInline } from '@/domain/help/help-markdown-rules';
import { HELP_PROFILES, parseHelpArticle } from '@/domain/help/help-rules';
import {
  ROBOTS_DISALLOWED_ROOT,
  ROBOTS_DISALLOWED_TENANT,
  SITEMAP_STATIC_PAGES,
} from '@/domain/platform/crawl-rules';
import { GAMIFICATION_FACTS } from '@/domain/gamification/gamification-facts';
import { MISSION_FILTER_TRIGGERS } from '@/domain/gamification/mission-form-rules';

const RAIZ = process.cwd();

function arquivosDe(pasta: string): string[] {
  return (readdirSync(join(RAIZ, pasta), { recursive: true }) as string[])
    .map((rel) => join(pasta, rel).replace(/\\/g, '/'))
    .filter((rel) => rel.endsWith('.ts') || rel.endsWith('.tsx'));
}

const FONTES = arquivosDe('src').map((rel) => ({ rel, texto: readFileSync(join(RAIZ, rel), 'utf8') }));
const CLIENTES = FONTES.filter(({ texto }) => /^\s*['"]use client['"]/.test(texto));

// ─── O número de testes que leem o código-fonte só desce ─────────────────────────
// Ler o `.tsx` num teste é o atalho que parece prova e não é: o texto continua lá com
// a tela quebrada (FASE 175). A leitura é legítima quando a REGRA é sobre o código
// (este arquivo, listas congeladas, fonte única); para comportamento, use a tela.
// Quem tirar uma leitura baixa o teto; quem precisar de uma nova, justifica no PR.
const TETO_DE_ARQUIVOS_QUE_LEEM_SRC = 78;

function testesQueLeemSrc(): string[] {
  return ['tests/unit', 'tests/integration', 'tests/componentes']
    .flatMap((pasta) => arquivosDeTeste(pasta))
    .filter((rel) => {
      const texto = readFileSync(join(RAIZ, rel), 'utf8');
      return /readFileSync|readdirSync/.test(texto) && /['"`]src(\/|['"`])/.test(texto);
    });
}

function arquivosDeTeste(pasta: string): string[] {
  return (readdirSync(join(RAIZ, pasta), { recursive: true }) as string[])
    .map((rel) => join(pasta, rel).replace(/\\/g, '/'))
    .filter((rel) => /\.test\.tsx?$/.test(rel));
}

describe('F175 · catracas de código', () => {
  it(`no máximo ${TETO_DE_ARQUIVOS_QUE_LEEM_SRC} arquivos de teste leem o código-fonte — e nenhum de componente`, () => {
    const leem = testesQueLeemSrc();
    expect(leem.filter((rel) => rel.startsWith('tests/componentes/'))).toEqual([]);
    expect(leem.length, leem.join('\n')).toBeLessThanOrEqual(TETO_DE_ARQUIVOS_QUE_LEEM_SRC);
  });

  it('a varredura enxerga o código (sanidade: sem isto, as catracas abaixo passariam vazias)', () => {
    expect(FONTES.length).toBeGreaterThan(500);
    expect(CLIENTES.length).toBeGreaterThan(100);
  });

  // FASE 106 · ADR-437 — confirmação é o <ConfirmDialog> do sistema: o diálogo nativo
  // não tem o texto, o tom nem o foco do produto, e bloqueia a aba inteira.
  it('ninguém chama window.confirm, window.alert ou window.prompt', () => {
    const violacoes = FONTES.filter(({ texto }) => /\bwindow\.(confirm|alert|prompt)\s*\(/.test(texto)).map(
      ({ rel }) => rel,
    );
    expect(violacoes).toEqual([]);
  });

  // FASE 107 · ADR-441 — o link interno passa pelo AppLink, que acende a barra de
  // progresso; um next/link direto navega sem dar sinal de que algo está acontecendo.
  it('nenhum componente cliente além do AppLink importa next/link', () => {
    const violacoes = CLIENTES.filter(
      ({ rel, texto }) => rel !== 'src/components/ui/app-link.tsx' && /from\s+['"]next\/link['"]/.test(texto),
    ).map(({ rel }) => rel);
    expect(violacoes).toEqual([]);
  });

  // FASE 73 → 175 — HTML cru na tela é por onde texto de terceiro vira script. A F73
  // proibia na página pública da chamada, lendo UM arquivo; a lista abaixo é a de hoje,
  // congelada: só diminui. Entrar nela exige justificar no PR por que o HTML é confiável.
  it('dangerouslySetInnerHTML só nos arquivos que já o usavam (lista congelada)', () => {
    const LISTA_CONGELADA = [
      'src/app/t/[tenantSlug]/(public)/eventos/[eventSlug]/anais/[protocol]/page.tsx',
      'src/components/admin/certificate-template-create-step.tsx',
      'src/components/admin/certificate-template/template-preview-panel.tsx',
      'src/components/admin/certificate-templates-screen.tsx',
      'src/components/credentials/own-badge.tsx',
    ];
    const usam = FONTES.filter(({ texto }) => texto.includes('dangerouslySetInnerHTML')).map(({ rel }) => rel);
    expect(usam.filter((rel) => !LISTA_CONGELADA.includes(rel))).toEqual([]);
  });

  // O Google troca os arquivos das fontes sem aviso: baixá-las no build mudava o desenho das
  // letras sem ninguém tocar no código, e derrubava o build sem internet.
  it('as fontes saem do repositório, completas e com o nome que o Next publica', () => {
    const externas = FONTES.filter(({ texto }) => /from ['"]next\/font\/google['"]|fonts\.(googleapis|gstatic)\.com/.test(texto));
    expect(externas.map(({ rel }) => rel)).toEqual([]);

    const pasta = join(RAIZ, 'src/app/fontes');
    const [ts, css] = ['index.ts', 'fontes.css'].map((nome) => readFileSync(join(pasta, nome), 'utf8')) as [string, string];
    const todos = (texto: string, padrao: RegExp) => [...new Set([...texto.matchAll(padrao)].map((m) => m[1]!))].sort();

    expect(todos(ts + css, /\.\/([\w-]+\.woff2)/g)).toEqual(readdirSync(pasta).filter((nome) => nome.endsWith('.woff2')).sort());
    const familias = todos(ts, /export const (\w+) = localFont/g);
    expect(todos(css, /font-family: '([^']+)'/g)).toEqual(familias.flatMap((nome) => [nome, `${nome} Reserva`]).sort());
  });

  // FASE 163 · ADR-573 — o giro 3D do crachá tem saída para quem pediu menos movimento:
  // sem o bloco `prefers-reduced-motion`, a pessoa com vestibulopatia vê o cartão girar.
  it('o giro do crachá respeita prefers-reduced-motion', () => {
    const css = readFileSync(join(RAIZ, 'src/app/globals.css'), 'utf8');
    const blocos = css.split('@media (prefers-reduced-motion: reduce)').slice(1);
    const doCracha = blocos.find((bloco) => /^\s*\{\s*\.badge-flip-card\s*\{/.test(bloco));
    expect(doCracha, 'falta o bloco de movimento reduzido do crachá').toBeDefined();
    expect(doCracha).toMatch(/^\s*\{\s*\.badge-flip-card\s*\{[^}]*transition:\s*none/);
    expect(doCracha).toMatch(/\.badge-flip-card\[data-flipped='true'\]\s*\{[^}]*transform:\s*none/);
  });

  // FASE 178 · ADR-626 — "Pesquisa de satisfação respondida" é gatilho de missão porque a
  // pesquisa é o ÚNICO emissor de XP com a origem BONUS. Um segundo emissor faria a missão
  // "responda à pesquisa" avançar com outro fato. (O motor usa BONUS como rótulo do
  // contexto "só carta", que não avança missão — por isso ele está na lista.)
  it('só a pesquisa emite XP com a origem BONUS', () => {
    const emissores = FONTES.filter(
      ({ rel, texto }) => rel.startsWith('src/lib/') && /source:\s*'BONUS'/.test(texto),
    ).map(({ rel }) => rel);
    expect(emissores.sort()).toEqual(['src/lib/gamification/reward-engine.ts', 'src/lib/surveys/survey-service.ts']);
  });

  // FASE 178 · ADR-626 — os campos que dependem do gatilho somem por CSS (sem JavaScript).
  // A lista de gatilhos do CSS tem de ser a mesma do domínio, senão o campo aparece onde o
  // servidor o descarta (ou some onde ele valeria).
  it('o CSS dos campos condicionais usa os mesmos gatilhos do domínio', () => {
    const css = readFileSync(join(RAIZ, 'src/app/globals.css'), 'utf8').replace(/\s+/g, ' ');
    const regraDe = (campo: string) => {
      const fim = css.indexOf(`[data-mission-field='${campo}'],`, css.indexOf('display: none; } .mission-form:has('));
      const inicio = css.lastIndexOf('.mission-form:has(', fim);
      return css.slice(inicio, fim);
    };
    const gatilhosNoCss = (trecho: string) => [...trecho.matchAll(/\[value='([A-Z_]+)'\]/g)].map((m) => m[1]).sort();

    expect(gatilhosNoCss(regraDe('activity'))).toEqual([...MISSION_FILTER_TRIGGERS.activityType].sort());
    expect(gatilhosNoCss(regraDe('track'))).toEqual([...MISSION_FILTER_TRIGGERS.trackId].sort());

    for (const fato of GAMIFICATION_FACTS.filter((f) => f.condition !== null)) {
      expect(css).toContain(
        `.card-form:has(select[name='trigger'] option[value='${fato.cardTrigger}']:checked) [data-card-field='${fato.condition}']`,
      );
    }
  });
  // FASE 182 · ADR-638 — data formatada sem fuso sai no fuso do PROCESSO, e o contêiner
  // roda em UTC: "18/12/2026, 06:00" para um evento marcado às 09:00 em Salvador. Toda
  // chamada de data (`toLocaleDateString`, `toLocaleTimeString`, ou `toLocaleString` com
  // opção de data/hora) diz o fuso — o do evento, ou `PLATFORM_TIME_ZONE`.
  it('nenhuma data é formatada sem dizer o fuso', () => {
    const violacoes: string[] = [];
    for (const { rel, texto } of FONTES) {
      const chamada = /\.(toLocaleDateString|toLocaleTimeString|toLocaleString)\s*\(/g;
      for (let achado = chamada.exec(texto); achado; achado = chamada.exec(texto)) {
        const inicioDaLinha = texto.lastIndexOf('\n', achado.index) + 1;
        if (/^\s*(\*|\/\/)/.test(texto.slice(inicioDaLinha, achado.index))) continue;
        // Os argumentos, até o parêntese que fecha a chamada.
        let nivel = 1;
        let fim = chamada.lastIndex;
        while (fim < texto.length && nivel > 0) {
          if (texto[fim] === '(') nivel += 1;
          else if (texto[fim] === ')') nivel -= 1;
          fim += 1;
        }
        const argumentos = texto.slice(chamada.lastIndex, fim);
        const ehData =
          achado[1] !== 'toLocaleString' || /\b(dateStyle|timeStyle|hour|minute|day|month|weekday)\b/.test(argumentos);
        if (ehData && !/\btimeZone\b/.test(argumentos)) {
          violacoes.push(`${rel}:${texto.slice(0, achado.index).split('\n').length}`);
        }
      }
    }
    expect(violacoes).toEqual([]);
  });

  it('nenhuma página filha repete a marca no título: o modelo do layout raiz já põe "· Koveno" (F185)', () => {
    // A raiz é o único segmento em que o modelo NÃO se aplica (ele vale para os filhos).
    const raiz = new Set(['src/app/page.tsx', 'src/app/layout.tsx']);
    const repetidos = FONTES.filter(({ rel }) => /^src\/app\/.*\/(page|layout)\.tsx$/.test(rel) && !raiz.has(rel))
      .filter(({ texto }) => /title:\s*[`'"][^`'"]*·\s*Koveno[`'"]/.test(texto))
      .map(({ rel }) => rel);
    expect(repetidos).toEqual([]);
  });

  it('nenhum componente cliente importa a lista de municípios do IBGE (~140 KB no pacote, F187)', () => {
    // A tela recebe as cidades do estado escolhido pela página ou por `/api/localidades/municipios`;
    // o componente cliente só pode importar `brazil-states` (as 27 UFs, sem a lista).
    const lista = /brazil-locations|ibge-municipios\.json/;
    expect(CLIENTES.filter(({ texto }) => lista.test(texto)).map(({ rel }) => rel)).toEqual([]);
    const ufs = FONTES.find(({ rel }) => rel === 'src/domain/shared/brazil-states.ts');
    expect(ufs, 'brazil-states.ts existe').toBeDefined();
    expect(lista.test(ufs!.texto)).toBe(false);
  });

  it('todo contêiner com overflow-x-auto é posicionado (relative), senão o sr-only dentro dele alarga a página (F188)', () => {
    // O `sr-only` é `position: absolute`: o bloco que o contém é o ancestral POSICIONADO mais
    // próximo, não o que rola. Sem `relative` no contêiner, o rótulo escondido de uma coluna
    // escapa do recorte e a página inteira ganha rolagem lateral (Participantes e Panorama a
    // 375, 800 e 1024 px). A regra é sobre o código, por isso a varredura.
    const semAncora = FONTES.flatMap(({ rel, texto }) =>
      [...texto.matchAll(/(?:className=|cn\()\s*\{?\s*[`'"]([^`'"]*\boverflow-x-auto\b[^`'"]*)[`'"]/g)]
        .filter((m) => !/(^|\s)(relative|absolute|fixed|sticky)(\s|$)/.test(m[1]!))
        .map((m) => `${rel}: ${m[1]}`),
    );
    expect(semAncora).toEqual([]);
  });

  it('todo tipo de registro gravado na auditoria tem nome em português (F188 · S11)', () => {
    // O resumo da auditoria mostrava "Event api key": o rótulo é derivado do tipo quando
    // falta, e o derivado é o nome técnico. Tipo novo entra com o nome dele.
    const tipos = new Set(
      FONTES.filter(({ rel }) => !rel.startsWith('src/generated/')).flatMap(({ texto }) =>
        [...texto.matchAll(/entityType: '([A-Za-z_]+)'/g)].map((m) => m[1]!),
      ),
    );
    tipos.delete('asc');
    tipos.delete('desc');
    expect(tipos.size).toBeGreaterThan(40);
    expect([...tipos].filter((tipo) => !hasAuditEntityLabel(tipo))).toEqual([]);
  });
});

// ─── FASE 189 · a central de ajuda acompanha o sistema ─────────────────────────────
// O manual só presta se descreve o sistema de HOJE. Os artigos vivem no repositório e
// estas catracas reprovam o PR que deixa um guia apontando para tela, permissão ou
// captura que não existe — e o que cria tela nova sem guia, salvo se a declarar abaixo.
const PASTA_DA_AJUDA = 'conteudo/ajuda';
const ARTIGOS = readdirSync(join(RAIZ, PASTA_DA_AJUDA))
  .filter((arquivo) => arquivo.endsWith('.md'))
  .map((arquivo) => {
    const slug = arquivo.slice(0, -3);
    return { slug, resultado: parseHelpArticle(slug, readFileSync(join(RAIZ, PASTA_DA_AJUDA, arquivo), 'utf8')) };
  });
const VALIDOS = ARTIGOS.flatMap(({ resultado }) => (resultado.ok ? [resultado.article] : []));

/** As rotas como padrão de tela: `[param]` vira `*` e grupo `(x)` some. */
function rotasDe(pasta: string, prefixo: string): Set<string> {
  return new Set(
    (readdirSync(join(RAIZ, pasta), { recursive: true }) as string[])
      .map((rel) => rel.replace(/\\/g, '/'))
      .filter((rel) => rel.endsWith('/page.tsx') || rel === 'page.tsx')
      .map((rel) => {
        const segmentos = rel
          .replace(/\/?page\.tsx$/, '')
          .split('/')
          .filter((segmento) => segmento && !/^\(.*\)$/.test(segmento))
          .map((segmento) => (/^\[.*\]$/.test(segmento) ? '*' : segmento));
        return `${prefixo}/${segmentos.join('/')}`.replace(/\/$/, '') || '/';
      }),
  );
}
const ROTAS = rotasDe('src/app', '');
/** O painel autenticado da instituição: é dele que o "?" cuida. */
const PAINEL = rotasDe('src/app/t/[tenantSlug]/(app)', '/t/*');

function comoTela(caminho: string): string {
  return caminho.split(/[?#]/)[0]!.replaceAll('{tenant}', '*').replace(/\/$/, '') || '/';
}

describe('F189 · a central de ajuda acompanha o sistema', () => {
  it('todo artigo passa na conferência (cabeçalho, perfis, permissões e as quatro seções)', () => {
    const erros = ARTIGOS.flatMap(({ slug, resultado }) =>
      resultado.ok ? [] : resultado.errors.map((erro) => `${slug}: ${erro}`),
    );
    expect(erros).toEqual([]);
    expect(VALIDOS.length).toBeGreaterThanOrEqual(41);
  });

  it('"Abrir esta tela", as telas do "?" e os links do corpo apontam para rotas que existem', () => {
    const quebrados: string[] = [];
    for (const artigo of VALIDOS) {
      if (artigo.abrir && !ROTAS.has(comoTela(artigo.abrir))) quebrados.push(`${artigo.slug}: abrir ${artigo.abrir}`);
      for (const tela of artigo.telas) if (!ROTAS.has(comoTela(tela))) quebrados.push(`${artigo.slug}: tela ${tela}`);
      for (const link of artigo.blocks.flatMap(linksDoBloco)) {
        if (link.startsWith('artigo:') && !VALIDOS.some((outro) => outro.slug === link.slice(7))) {
          quebrados.push(`${artigo.slug}: ${link}`);
        }
        if (link.startsWith('/') && !ROTAS.has(comoTela(link))) quebrados.push(`${artigo.slug}: link ${link}`);
      }
      for (const relacionado of artigo.relacionados) {
        if (!VALIDOS.some((outro) => outro.slug === relacionado)) quebrados.push(`${artigo.slug}: relacionado ${relacionado}`);
      }
    }
    expect(quebrados).toEqual([]);
  });

  it('toda captura citada está no registro E tem o arquivo gerado (npm run ajuda:capturas)', () => {
    const registro = JSON.parse(readFileSync(join(RAIZ, PASTA_DA_AJUDA, 'capturas.json'), 'utf8')) as { id: string }[];
    const ids = new Set(registro.map((entrada) => entrada.id));
    const arquivos = new Set(readdirSync(join(RAIZ, 'public/ajuda/capturas')));
    const citadas = VALIDOS.flatMap((artigo) => artigo.blocks.flatMap(capturasDoBloco));

    expect(citadas.filter((id) => !ids.has(id)), 'citada fora do registro').toEqual([]);
    expect([...ids].filter((id) => !arquivos.has(`${id}.jpg`)), 'registrada sem arquivo').toEqual([]);
    expect([...ids].filter((id) => !citadas.includes(id)), 'registrada e não usada').toEqual([]);
  });

  // ─── Até o fechamento da F189 havia uma lista de 28 telas sem guia que "só descia".
  // Ela chegou a zero, e a regra virou absoluta: tela nova do painel nasce com guia
  // (o protocolo de fase pede o artigo junto com o código), sem lista de exceção.
  it('toda tela do painel tem guia', () => {
    const cobertas = new Set(VALIDOS.flatMap((artigo) => artigo.telas));
    expect([...PAINEL].filter((rota) => !cobertas.has(rota)), 'tela do painel sem guia').toEqual([]);
  });

  // ─── Listar a tela em `telas:` garante o "?", não a explicação. A auditoria de dezembro
  // achou três telas que só estavam no cabeçalho (o telão do autocredenciamento, o Panorama
  // e Meus compartilhamentos — esta, aliás, num guia que falava de outra coisa). A regra:
  // o trecho do endereço que dá nome à tela aparece no texto do guia, sem acento. Os
  // trechos que não são nome (`editar`, `nova`, o `*`) são pulados; quando o nome na tela
  // difere do endereço, o apelido vai na tabela — curta, e só com o que a tela mostra.
  it('toda tela que o "?" oferece aparece no texto do guia', () => {
    const SEM_NOME = new Set(['*', 'editar', 'nova', 'novo']);
    const APELIDOS: Record<string, readonly string[]> = {
      dashboard: ['painel'],
      previa: ['pre-visualizar'],
      midia: ['biblioteca de midia', 'acervo'],
      midiakit: ['midia kit'],
      telao: ['modo telao'],
      'cracha-verso': ['verso do cracha'],
      financeiro: ['financas'],
      explorar: ['eventos'],
    };
    const semAcento = (texto: string) =>
      texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/-/g, ' ');
    const ausentes: string[] = [];
    for (const artigo of VALIDOS) {
      const texto = semAcento(`${artigo.titulo} ${artigo.plainText}`);
      for (const tela of artigo.telas) {
        const nome = tela.split('/').filter((trecho) => trecho && !SEM_NOME.has(trecho)).at(-1);
        if (!nome || nome === 't') continue;
        const formas = [nome, ...(APELIDOS[nome] ?? [])].map(semAcento);
        if (!formas.some((forma) => texto.includes(forma))) ausentes.push(`${artigo.slug}: ${tela} («${nome}»)`);
      }
    }
    expect(ausentes, 'tela no "?" sem explicação no texto do guia').toEqual([]);
  });

  it('cada perfil tem guia, e a ordem da trilha não se repete dentro do perfil', () => {
    for (const perfil of HELP_PROFILES) {
      const trilha = VALIDOS.filter((artigo) => artigo.perfis.includes(perfil.key));
      expect(trilha.length, `perfil sem guia: ${perfil.key}`).toBeGreaterThan(0);
      const posicoes = trilha.map((artigo) => artigo.trilha).filter((posicao) => posicao !== null);
      expect(new Set(posicoes).size, `posição repetida na trilha ${perfil.key}`).toBe(posicoes.length);
    }
  });

  it('a imagem do contêiner leva os artigos (sem a linha, a central sobe vazia)', () => {
    expect(readFileSync(join(RAIZ, 'Dockerfile'), 'utf8')).toContain('COPY --from=builder --chown=nextjs:nodejs /app/conteudo ./conteudo');
  });
});

function linksDoBloco(bloco: HelpBlock): string[] {
  const deInlines = (inlines: readonly HelpInline[]) =>
    inlines.flatMap((inline) => (inline.kind === 'link' ? [inline.href] : []));
  if (bloco.kind === 'paragraph' || bloco.kind === 'callout') return deInlines(bloco.inlines);
  if (bloco.kind === 'list') return bloco.items.flatMap((item) => deInlines(item.inlines));
  return [];
}

function capturasDoBloco(bloco: HelpBlock): string[] {
  if (bloco.kind === 'image') return [bloco.id];
  if (bloco.kind === 'list') return bloco.items.flatMap((item) => (item.image ? [item.image.id] : []));
  return [];
}

/** Nomes das funções do projeto que DEVOLVEM um endereço de API (`exportDownloadPath`…). */
function funcoesDeApi(fontes: readonly string[]): string[] {
  return fontes.flatMap((fonte) =>
    fonte
      .split(/(?=\bfunction \w+)/)
      .filter((trecho) => /return\s+[`'"]\/api\//.test(trecho))
      .map((trecho) => /^function (\w+)/.exec(trecho)?.[1] ?? '')
      .filter(Boolean),
  );
}

/**
 * Os `<Link>`/`<AppLink>` que apontam para `/api/`: direto, por variável, por função ou por
 * variável que GUARDA o resultado da função (`const path = exportDownloadPath(…)`).
 */
function linksParaApi(fonte: string, funcoes: readonly string[] = []): string[] {
  const guardam = funcoes.flatMap((nome) =>
    [...fonte.matchAll(new RegExp(`(\\w+)\\s*=\\s*${nome}\\(`, 'g'))].map((m) => m[1]!),
  );
  const variaveis = [
    ...funcoes,
    ...guardam,
    ...[...fonte.matchAll(/(\w+)\s*[:=]\s*(?:[^;`'"]{0,120})[`'"]\/api\//g)].map((m) => m[1]!),
  ];
  return [...fonte.matchAll(/<(?:Link|AppLink)\b(?:[^>]|=>)*>/g)]
    .map((m) => /href=(\{(?:[^{}]|\{[^{}]*\})*\}|"[^"]*")/.exec(m[0])?.[1] ?? '')
    .filter(
      (href) =>
        href.includes('/api/') || variaveis.some((nome) => new RegExp(`\\b${nome}\\b`).test(href)),
    );
}

describe('F198 · arquivo gerado e corpo das ações', () => {
  it('a catraca de links reconhece o defeito, direto, por variável e por função', () => {
    expect(linksParaApi('const p = baixar(id); <Link href={p}>x</Link>', ['baixar'])).toHaveLength(1);
    expect(linksParaApi('<Link href={baixar(id)}>x</Link>', ['baixar'])).toHaveLength(1);
    expect(linksParaApi('<Link href={`/api/t/${s}/folha`}>x</Link>')).toHaveLength(1);
    expect(linksParaApi('const folha = `/api/t/${s}/folha`; <AppLink href={folha}>x</AppLink>')).toHaveLength(1);
    expect(linksParaApi('const folha = `/api/t/${s}/folha`; <a href={folha}>x</a>')).toHaveLength(0);
  });

  // ADR-708 — o Next busca o destino do <Link> ANTES do clique, e a rota de arquivo grava
  // impressão de crachá e exportação na auditoria: destino em /api/ é <a>.
  it('nenhuma tela pré-carrega uma rota de API', () => {
    const fontes = FONTES.filter(({ rel }) => !rel.startsWith('src/generated/'));
    const funcoes = funcoesDeApi(fontes.map(({ texto }) => texto));
    expect(funcoes).toContain('exportDownloadPath');

    const achados = fontes
      .filter(({ rel }) => rel.endsWith('.tsx'))
      .flatMap(({ rel, texto }) => linksParaApi(texto, funcoes).map((href) => `${rel}: ${href}`));
    expect(achados).toEqual([]);
  });

  // ADR-712 — o corpo da ação é lido antes de o código conferir quem pediu. Arquivo tem
  // rota própria, com limite próprio.
  it('o teto global das ações é pequeno e nenhuma ação lê File', () => {
    expect(readFileSync(join(RAIZ, 'next.config.ts'), 'utf8')).toContain("bodySizeLimit: '2mb'");
    const comArquivo = FONTES.filter(
      ({ rel, texto }) => rel.startsWith('src/app/actions/') && texto.includes('instanceof File'),
    ).map(({ rel }) => rel);
    expect(comArquivo).toEqual([]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
//  F199 · o papel em um evento vale NAQUELE evento
// ─────────────────────────────────────────────────────────────────────────────
//  `can(..., { scope: 'EVENT' })` sem dizer o evento responde "sim" para quem tem o
//  papel em QUALQUER um. A tela e a ação precisam dizer de qual evento falam — e, nas
//  ações, quem diz de qual evento é cada item é o banco.
describe('F199 · acesso por evento', () => {
  const semComentario = (texto: string) =>
    texto.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('toda tela de um evento usa a guarda que recebe o evento', () => {
    const telas = FONTES.filter(({ rel }) =>
      /administracao\/eventos\/\[eventId\]\/(?:.*\/)?page\.tsx$/.test(rel),
    );
    expect(telas.length).toBeGreaterThan(35);

    const semGuarda = telas
      .filter(({ texto }) => {
        const guarda = /requireEventPage\(\{([\s\S]*?)\}\)/.exec(semComentario(texto))?.[1];
        return !guarda || !/\beventId\b/.test(guarda);
      })
      .map(({ rel }) => rel);
    expect(semGuarda).toEqual([]);
  });

  it('ação que aceita papel por evento diz de qual evento e de qual item', () => {
    const chamada = /guardEventAction(?:<[^(]*>)?\(\{([\s\S]*?)\n\s*\}\)/g;
    const vagas: string[] = [];
    let total = 0;

    for (const { rel, texto } of FONTES) {
      if (rel === 'src/lib/auth/guard-action.ts') continue;
      for (const [, corpo] of semComentario(texto).matchAll(chamada)) {
        total += 1;
        if (!/\b(?:eventId|refs)\b/.test(corpo!)) vagas.push(rel);
      }
    }

    expect(total).toBeGreaterThan(70);
    expect(vagas).toEqual([]);
  });

  /**
   * O id do item no formulário (`raffleId`, `tierId`…) e a guarda que só conhece o
   * evento é o defeito que a fase encontrou em duas telas. Aqui a função exportada que
   * LÊ um desses ids precisa declarar `refs`.
   */
  it('ação de evento que lê o id de um item o declara para a guarda', () => {
    const IDS =
      /formData\.get\('(?:roomId|trackId|callId|raffleId|roundId|winnerId|tierId|sponsorId|sponsorUserId|blockId|assetId|versionId|materialId|entryId|registrationId|certificateId)'\)/;
    const violacoes: string[] = [];

    for (const { rel, texto } of FONTES) {
      if (!rel.startsWith('src/app/actions/')) continue;
      for (const trecho of semComentario(texto).split(/(?=\n(?:export )?(?:async )?function )/)) {
        if (!trecho.includes('guardEventAction') || !IDS.test(trecho)) continue;
        if (!/\brefs\b/.test(trecho)) {
          violacoes.push(`${rel}: ${/function (\w+)/.exec(trecho)?.[1] ?? '?'}`);
        }
      }
    }
    expect(violacoes).toEqual([]);
  });
});

// ─── F200 · acessibilidade e tipos dos testes ────────────────────────────────────
const CONTROLES = new Set(['Input', 'Textarea', 'Select', 'input', 'textarea', 'select']);

/**
 * Campos que o leitor de tela anuncia sem nome. Tem nome quem traz `id` (o `Field` liga o
 * rótulo por ele), `aria-label`, `aria-labelledby`, um spread (`fieldAria`) ou está dentro
 * de um `<label>`. O `placeholder` não conta: some quando a pessoa digita.
 */
function camposSemNome(rel: string, texto: string): string[] {
  const fonte = ts.createSourceFile(rel, texto, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const achados: string[] = [];
  const visitar = (no: ts.Node, dentroDeLabel: boolean): void => {
    let rotulado = dentroDeLabel;
    if (ts.isJsxElement(no) || ts.isJsxSelfClosingElement(no)) {
      const abertura = ts.isJsxElement(no) ? no.openingElement : no;
      const nome = abertura.tagName.getText();
      const atributos = new Map<string, string>();
      let temSpread = false;
      for (const atributo of abertura.attributes.properties) {
        if (ts.isJsxAttribute(atributo)) atributos.set(atributo.name.getText(), atributo.initializer?.getText() ?? 'true');
        else temSpread = true;
      }
      if (CONTROLES.has(nome)) {
        const escondido = /hidden|submit/.test(atributos.get('type') ?? '') || atributos.has('aria-hidden');
        const nomeado =
          temSpread || rotulado || ['id', 'aria-label', 'aria-labelledby'].some((chave) => atributos.has(chave));
        if (!escondido && !nomeado) {
          achados.push(`${rel}:${fonte.getLineAndCharacterOfPosition(no.getStart()).line + 1} <${nome}>`);
        }
      }
      if (nome === 'label' || nome === 'Label') rotulado = true;
    }
    ts.forEachChild(no, (filho) => visitar(filho, rotulado));
  };
  visitar(fonte, false);
  return achados;
}

describe('F200 · acessibilidade e tipos dos testes', () => {
  const TELAS = FONTES.filter(({ rel }) => rel.endsWith('.tsx'));

  it('a varredura de campos reconhece o defeito e os quatro jeitos de dar nome', () => {
    const ruim = '<Field label="Nome" name="nome"><Input name="nome" placeholder="Nome" /></Field>';
    expect(camposSemNome('a.tsx', ruim)).toEqual(['a.tsx:1 <Input>']);
    for (const bom of [
      '<Input {...fieldAria("nome", {})} />',
      '<input aria-label="Buscar" />',
      '<label>Nome<input name="nome" /></label>',
      '<input id="nome" />',
      '<input type="hidden" name="nome" />',
    ]) {
      expect(camposSemNome('a.tsx', bom), bom).toEqual([]);
    }
  });

  it('todo campo tem nome acessível (placeholder não é nome)', () => {
    expect(TELAS.flatMap(({ rel, texto }) => camposSemNome(rel, texto))).toEqual([]);
  });

  it('quem declara role="tablist" tem abas dentro: filtro por link é <nav> com aria-current', () => {
    const semAbas = TELAS.filter(({ texto }) => /role="tablist"/.test(texto) && !/role="tab"/.test(texto));
    expect(semAbas.map(({ rel }) => rel)).toEqual([]);
  });

  it('texto não é esmaecido por opacidade de 65% ou menos (só ícone decorativo e estado)', () => {
    const achados = TELAS.flatMap(({ rel, texto }) =>
      texto
        .split('\n')
        .map((linha, indice) => ({ linha, onde: `${rel}:${indice + 1}` }))
        .filter(({ linha }) => /<(p|span|li|dd|dt|h[1-6]|small|time|code)\b[^>]*["'\s]opacity-([1-5]\d|60|65)\b/.test(linha))
        .filter(({ linha }) => !/aria-hidden|\/>\s*$/.test(linha))
        .map(({ onde }) => onde),
    );
    expect(achados).toEqual([]);
  });

  it('os testes passam pela checagem de tipos, no mesmo comando que o CI roda', () => {
    const { scripts } = JSON.parse(readFileSync(join(RAIZ, 'package.json'), 'utf8')) as { scripts: Record<string, string> };
    expect(scripts.typecheck).toContain('-p tsconfig.tests.json');
    expect(readFileSync(join(RAIZ, '.github/workflows/ci.yml'), 'utf8')).toMatch(/run: npm run typecheck\r?$/m);

    const calados = ['tests/unit', 'tests/integration', 'tests/componentes', 'tests/e2e']
      .flatMap((pasta) => arquivosDe(pasta))
      .filter((rel) => /^\s*(\/\/|\/\*)\s*@ts-(ignore|nocheck)/m.test(readFileSync(join(RAIZ, rel), 'utf8')));
    expect(calados).toEqual([]);
  });
});

// ─── FASE 201 · telas longas, larguras e caminho de volta ────────────────────────
function fonteDe(rel: string): string {
  const achada = FONTES.find((fonte) => fonte.rel === rel);
  if (!achada) throw new Error(`fonte não encontrada: ${rel}`);
  return achada.texto;
}

const TELAS_APP = 'src/app/t/[tenantSlug]/(app)';

const TELAS_DO_PAINEL = FONTES.filter(({ rel }) => rel.startsWith(`${TELAS_APP}/`) && rel.endsWith('/page.tsx'));

/** Cada `<main …>` escrito nas páginas do painel. */
const MAINS = TELAS_DO_PAINEL.flatMap(({ rel, texto }) =>
  [...texto.matchAll(/<main\b[^>]*>/g)].map((m) => ({ arquivo: rel, tag: m[0] })),
);

/** Telas de BANCADA: o conteúdo é um plano de trabalho, e não texto, formulário ou tabela. */
const BANCADA = [
  'administracao/certificados/modelos/[templateId]/editar',
  'administracao/eventos/[eventId]/certificados/modelos/[templateId]/editar',
  'administracao/eventos/[eventId]/demandas',
  'administracao/eventos/[eventId]/midiakit',
].map((rota) => `${TELAS_APP}/${rota}/page.tsx`);

/** O telão é projetado numa parede: centrado de propósito, fora da régua do painel. */
const FORA_DA_REGUA = [`${TELAS_APP}/credenciamento/telao/[pointId]/page.tsx`];

describe('F201 · três larguras com nome (ADR-723)', () => {
  const medidas = MAINS.filter(({ arquivo }) => !FORA_DA_REGUA.includes(arquivo));

  it('encontra as telas do painel', () => {
    expect(medidas.length).toBeGreaterThan(80);
  });

  it('toda tela usa uma largura com nome, e nenhuma volta a escolher a sua', () => {
    const semNome = medidas.filter(
      ({ tag }) => !/\bpage-(leitura|formulario|tabela|bancada)\b/.test(tag) || /max-w-|mx-auto/.test(tag),
    );
    expect(semNome.map(({ arquivo }) => arquivo)).toEqual([]);
  });

  it('a bancada é exceção declarada', () => {
    const usam = medidas.filter(({ tag }) => tag.includes('page-bancada')).map(({ arquivo }) => arquivo);
    expect([...new Set(usam)].sort()).toEqual([...BANCADA].sort());
  });
});

describe('F201 · um caminho de volta por vez (ADR-722)', () => {
  it('a trilha é do computador, e o link de volta é do celular', () => {
    const fonte = fonteDe('src/components/ui/page-header.tsx');
    expect(fonte).toContain("parent ? 'hidden sm:block' : undefined");
    expect(fonte).toMatch(/sm:hidden/);
  });

  it('nenhuma tela do painel escreve uma terceira volta à mão', () => {
    const infratores = TELAS_DO_PAINEL.filter(({ texto }) =>
      /<ArrowLeft\b[^>]*\/>\s*Voltar para/.test(texto),
    );
    expect(infratores.map(({ rel }) => rel)).toEqual([]);
  });
});

describe('F201 · uma ação principal por tela (ADR-728)', () => {
  it('modelo pronto e envio de imagem são ações secundárias', () => {
    const modelos = fonteDe('src/components/admin/certificate-templates-screen.tsx');
    const criar = modelos.slice(modelos.indexOf('buildTemplateCreateHref(basePath, item.id)'));
    expect(criar.slice(0, 260)).not.toContain('bg-primary');
    expect(fonteDe('src/components/admin/asset-uploader.tsx')).toMatch(
      /<Button type="submit" size="sm" variant="outline"/,
    );
  });
});

// ─── FASE 202 ────────────────────────────────────────────────────────────────────
const APP = join(RAIZ, 'src/app');
const ler = (rel: string) => readFileSync(join(RAIZ, rel), 'utf8');

/** As pastas de rota logo abaixo de `dir`, atravessando os grupos `(assim)`. */
function rotas(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => (/^\(.+\)$/.test(entry.name) ? rotas(join(dir, entry.name)) : [entry.name]));
}

function paginas(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? paginas(join(dir, entry.name))
      : entry.name === 'page.tsx'
        ? [join(dir, entry.name)]
        : [],
  );
}

describe('F202 · robots e mapa do site conferem com as pastas de rota (ADR-730)', () => {
  const raiz = rotas(APP);
  const painel = rotas(join(APP, 't/[tenantSlug]/(app)'));
  const publico = rotas(join(APP, 't/[tenantSlug]/(public)'));

  it('não bloqueia rota que não existe', () => {
    expect(ROBOTS_DISALLOWED_ROOT.filter((path) => !raiz.includes(path.slice(1)))).toEqual([]);
    expect(ROBOTS_DISALLOWED_TENANT.filter((s) => ![...painel, ...publico].includes(s))).toEqual([]);
  });

  it('toda tela do painel está bloqueada', () => {
    expect(painel.filter((segment) => !(ROBOTS_DISALLOWED_TENANT as readonly string[]).includes(segment))).toEqual([]);
  });

  it('as páginas fixas do mapa existem', () => {
    for (const { path } of SITEMAP_STATIC_PAGES) {
      if (path) expect(raiz, path).toContain(path.slice(1));
    }
  });
});

describe('F202 · desempenho, SEO e manutenção', () => {
  it('toda página tem título, menos as que só redirecionam', () => {
    const semTitulo = paginas(APP)
      .filter((file) => {
        const fonte = readFileSync(file, 'utf8');
        if (/export (const metadata|async function generateMetadata|function generateMetadata)/.test(fonte)) return false;
        return !/\b(permanentRedirect|redirect)\(/.test(fonte) || /return\s*\(\s*</.test(fonte);
      })
      .map((file) => file.slice(APP.length + 1).replace(/\\/g, '/'));
    expect(semTitulo).toEqual([]);
  });

  it('a tela não embute a arte, e o documento emitido não depende de endereço', () => {
    expect(ler('src/components/admin/certificate-templates-screen.tsx')).not.toMatch(/data:image|readTemplateBackground/);
    expect(ler('src/lib/certificates/certificate-service.ts')).not.toContain('backgroundHref');
  });

  it('as ações do CI são presas por impressão, não por etiqueta', () => {
    const usos = [...ler('.github/workflows/ci.yml').matchAll(/uses:\s*(\S+)/g)].map((m) => m[1]!);
    expect(usos.length).toBeGreaterThan(0);
    expect(usos.filter((uso) => !uso.startsWith('./') && !/@[0-9a-f]{40}$/.test(uso))).toEqual([]);
  });

  it('nenhuma senha de teste em texto claro no guia de contas', () => {
    expect(ler('docs/contas-de-teste.md')).not.toMatch(/\(hoje:/);
  });

  it('arquivo na lista de exceção da chave por posição ainda existe', () => {
    const bloco = ler('eslint.config.mjs').match(/POSITION_IS_IDENTITY = \[([\s\S]*?)\n\];/)![1]!;
    const arquivos = [...bloco.matchAll(/'([^']+)'/g)].map((m) => m[1]!.replace(/\\/g, ''));
    expect(arquivos.length).toBeLessThanOrEqual(15);
    expect(arquivos.filter((file) => !existsSync(join(RAIZ, file)))).toEqual([]);
  });

  it('a tela pública não cita o número de uma fase', () => {
    const citam = paginas(join(APP, 't/[tenantSlug]')).filter((file) =>
      /(['"`>])[^'"`<>\n]*\bFASE \d+[^'"`<>\n]*(['"`<])/.test(
        readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''),
      ),
    );
    expect(citam).toEqual([]);
  });
});
