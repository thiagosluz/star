/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Central de ajuda: artigos, perfis, busca e "?" por tela (FASE 189)
 *
 *  Regras puras sobre os artigos já lidos (`help-markdown-rules.ts`). Nada aqui sabe
 *  de arquivo, sessão ou React: a página, o painel "?" e a busca do `Ctrl+K` chamam
 *  as MESMAS funções, e o teste prova cada uma sem navegador.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import {
  isAssignmentActive,
  isMembershipOperational,
  type Principal,
} from '@/domain/rbac/authorization';
import {
  ALL_PERMISSIONS,
  ROLE_KEYS,
  isPermission,
  permissionsForRole,
  roleLabel,
  type RoleKey,
} from '@/domain/rbac/permissions';
import { stripDiacritics } from '@/domain/shared/text-rules';

import { helpBlocksToPlainText, parseHelpSource, type HelpBlock } from './help-markdown-rules';

// ─── Perfis ─────────────────────────────────────────────────────────────────────
/**
 * Os perfis são a porta de entrada ("O que você faz aqui?"), não o controle de
 * acesso: quem decide se o artigo aparece são as PERMISSÕES dele. Perfil é como a
 * pessoa se reconhece; permissão é o que o sistema deixa fazer — e os dois não
 * coincidem (quem organiza também se inscreve em eventos).
 */
export const HELP_PROFILES = [
  { key: 'primeiros-passos', label: 'Primeiros passos', description: 'Entrar, se localizar no menu, buscar com Ctrl+K e trocar de instituição.' },
  { key: 'participante', label: 'Participo de eventos', description: 'Inscrever-se, acompanhar a agenda, usar o crachá e baixar certificados.' },
  { key: 'autor', label: 'Envio trabalhos', description: 'Responder a uma chamada, acompanhar a avaliação e corrigir o envio.' },
  { key: 'organizador', label: 'Organizo eventos', description: 'Criar o evento, montar a programação, abrir inscrições e emitir certificados.' },
  { key: 'engajamento', label: 'Cuido do engajamento', description: 'Missões, cartas colecionáveis, sorteios, reconhecimento do comitê e pesquisa de satisfação.' },
  { key: 'equipe', label: 'Trabalho no credenciamento', description: 'Receber as pessoas no balcão, ler crachás e registrar presença.' },
  { key: 'comite', label: 'Faço parte do comitê científico', description: 'Distribuir trabalhos, emitir pareceres e decidir o resultado.' },
  { key: 'palestrante', label: 'Sou palestrante', description: 'Aceitar o convite, cuidar do perfil público e enviar materiais.' },
  { key: 'patrocinador', label: 'Represento um patrocinador', description: 'Acompanhar a cota, o estande e os contatos recebidos.' },
  { key: 'administracao', label: 'Administro a instituição', description: 'Equipe, papéis, comunicação, auditoria e armazenamento.' },
] as const;

export type HelpProfileKey = (typeof HELP_PROFILES)[number]['key'];

const PROFILE_KEYS: ReadonlySet<string> = new Set(HELP_PROFILES.map((profile) => profile.key));

export function isHelpProfile(value: string | null | undefined): value is HelpProfileKey {
  return typeof value === 'string' && PROFILE_KEYS.has(value);
}

export function helpProfileLabel(key: HelpProfileKey): string {
  return HELP_PROFILES.find((profile) => profile.key === key)?.label ?? key;
}

// ─── O artigo ───────────────────────────────────────────────────────────────────
/** As seções que todo artigo escreve, nesta ordem: o formato é o mesmo em todos. */
export const HELP_REQUIRED_SECTIONS = [
  'O que você vai conseguir',
  'Passo a passo',
  'O que acontece depois',
  'Problemas comuns',
] as const;

export interface HelpArticle {
  slug: string;
  titulo: string;
  resumo: string;
  perfis: HelpProfileKey[];
  /** Posição na trilha dos perfis (1 = primeiro). Sem número, o artigo fica no fim. */
  trilha: number | null;
  /** Basta UMA. Lista vazia = qualquer pessoa com conta na instituição. */
  permissoes: string[];
  /** Destino do botão "Abrir esta tela" (`{tenant}` vira o endereço da instituição). */
  abrir: string | null;
  /** As telas em que o "?" oferece este artigo (`*` = um trecho qualquer do endereço). */
  telas: string[];
  palavras: string[];
  relacionados: string[];
  /** Também aparece na ajuda pública (`/ajuda`), sem login. */
  publico: boolean;
  atualizado: string;
  blocks: HelpBlock[];
  /** Texto corrido, já calculado: a busca não refaz a árvore a cada tecla. */
  plainText: string;
}

export type HelpArticleParse =
  | { ok: true; article: HelpArticle }
  | { ok: false; slug: string; errors: string[] };

function asList(value: string | string[] | undefined): string[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

function asText(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value.join(', ') : (value ?? '').trim();
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Lê e CONFERE um artigo. O erro volta como lista de frases: a catraca mostra todas
 * de uma vez, e quem escreve corrige o arquivo sem ir e voltar.
 */
export function parseHelpArticle(fileSlug: string, source: string): HelpArticleParse {
  const { meta, blocks } = parseHelpSource(source);
  const errors: string[] = [];

  const slug = asText(meta.slug);
  if (slug !== fileSlug) errors.push(`slug "${slug}" difere do nome do arquivo "${fileSlug}"`);
  if (!SLUG.test(slug)) errors.push(`slug "${slug}" fora do padrão kebab-case`);

  const titulo = asText(meta.titulo);
  const resumo = asText(meta.resumo);
  if (!titulo) errors.push('falta "titulo"');
  if (!resumo) errors.push('falta "resumo"');

  const perfis = asList(meta.perfis);
  if (perfis.length === 0) errors.push('falta ao menos um perfil em "perfis"');
  for (const perfil of perfis) if (!isHelpProfile(perfil)) errors.push(`perfil desconhecido "${perfil}"`);

  const permissoes = asList(meta.permissoes);
  for (const permissao of permissoes) {
    if (!isPermission(permissao)) errors.push(`permissão inexistente "${permissao}"`);
  }

  const trilhaTexto = asText(meta.trilha);
  const trilha = trilhaTexto ? Number(trilhaTexto) : null;
  if (trilha !== null && (!Number.isInteger(trilha) || trilha < 1)) errors.push(`trilha "${trilhaTexto}" não é inteiro positivo`);

  const abrir = asText(meta.abrir) || null;
  if (abrir && !abrir.startsWith('/')) errors.push(`"abrir" deve começar com "/" (${abrir})`);

  const telas = asList(meta.telas);
  for (const tela of telas) if (!tela.startsWith('/')) errors.push(`tela "${tela}" deve começar com "/"`);

  const publicoTexto = asText(meta.publico) || 'nao';
  if (publicoTexto !== 'sim' && publicoTexto !== 'nao') errors.push('"publico" é "sim" ou "nao"');

  const atualizado = asText(meta.atualizado);
  if (!DATE.test(atualizado)) errors.push('"atualizado" deve ser AAAA-MM-DD');

  const headings = blocks.filter((block) => block.kind === 'heading' && block.level === 2).map((block) => (block as { text: string }).text);
  let lastIndex = -1;
  for (const section of HELP_REQUIRED_SECTIONS) {
    const index = headings.indexOf(section);
    if (index < 0) errors.push(`falta a seção "## ${section}"`);
    else if (index < lastIndex) errors.push(`a seção "## ${section}" está fora de ordem`);
    else lastIndex = index;
  }

  if (errors.length) return { ok: false, slug: fileSlug, errors };

  return {
    ok: true,
    article: {
      slug,
      titulo,
      resumo,
      perfis: perfis as HelpProfileKey[],
      trilha,
      permissoes,
      abrir,
      telas,
      palavras: asList(meta.palavras),
      relacionados: asList(meta.relacionados),
      publico: publicoTexto === 'sim',
      atualizado,
      blocks,
      plainText: helpBlocksToPlainText(blocks),
    },
  };
}

// ─── Quem pode ──────────────────────────────────────────────────────────────────
/**
 * "Quem pode" é DERIVADO do catálogo de papéis, nunca escrito à mão: um texto
 * redigido ("organizadores e administradores") envelhece na primeira mudança de RBAC,
 * e a ajuda passaria a prometer o que o sistema recusa. A administração da
 * plataforma fica fora — ela não é papel de quem lê a ajuda da instituição.
 */
export function rolesForHelpArticle(article: Pick<HelpArticle, 'permissoes'>): RoleKey[] {
  if (article.permissoes.length === 0) return [];
  return ROLE_KEYS.filter(
    (role) =>
      role !== 'SUPERADMIN' &&
      article.permissoes.some((permission) => (permissionsForRole(role) as readonly string[]).includes(permission)),
  );
}

export function whoCanLabel(article: Pick<HelpArticle, 'permissoes'>): string {
  const roles = rolesForHelpArticle(article);
  if (article.permissoes.length === 0) return 'Qualquer pessoa com conta na instituição.';
  return `${roles.map((role) => roleLabel(role)).join(', ')}.`;
}

export interface HelpAccess {
  /** A pessoa tem ao menos uma das permissões do artigo. */
  allowed: boolean;
  /** Papéis que dariam acesso — o texto "precisa do papel …" de quem não tem. */
  roles: RoleKey[];
}

/** O artigo com o acesso de quem lê já decidido — o que as telas da central recebem. */
export interface HelpItem {
  article: HelpArticle;
  access: HelpAccess;
}

/** `held` = permissões que a pessoa tem em QUALQUER escopo (instituição, evento ou atividade). */
export function helpAccess(article: Pick<HelpArticle, 'permissoes'>, held: ReadonlySet<string>): HelpAccess {
  const roles = rolesForHelpArticle(article);
  if (article.permissoes.length === 0) return { allowed: true, roles };
  return { allowed: article.permissoes.some((permission) => held.has(permission)), roles };
}

/**
 * As permissões da pessoa em QUALQUER escopo — a mesma régua de `holdsPermission`.
 * Quem é revisor de um evento só precisa ver o guia do parecer; exigir o papel na
 * instituição inteira esconderia o artigo de exatamente quem o procura.
 */
export function permissionsHeldAnywhere(principal: Principal | null, now: Date = new Date()): Set<string> {
  const held = new Set<string>();
  if (!principal || !isMembershipOperational(principal)) return held;
  for (const assignment of principal.assignments) {
    if (!isAssignmentActive(assignment, now)) continue;
    for (const permission of permissionsForRole(assignment.role)) held.add(permission);
  }
  return held;
}

/** Todas as permissões do catálogo: o que a ajuda pública e os testes usam como "tudo". */
export const EVERY_PERMISSION: ReadonlySet<string> = new Set(ALL_PERMISSIONS);

// ─── Trilhas ────────────────────────────────────────────────────────────────────
/** A trilha do perfil: em ordem, e o artigo sem posição vem depois, pelo título. */
export function helpTrail<T extends Pick<HelpArticle, 'perfis' | 'trilha' | 'titulo'>>(
  articles: readonly T[],
  profile: HelpProfileKey,
): T[] {
  return articles
    .filter((article) => article.perfis.includes(profile))
    .sort((a, b) => (a.trilha ?? 999) - (b.trilha ?? 999) || a.titulo.localeCompare(b.titulo, 'pt-BR'));
}

// ─── "?" por tela ───────────────────────────────────────────────────────────────
function pathSegments(path: string): string[] {
  const withoutQuery = path.split(/[?#]/)[0] ?? '';
  return withoutQuery.split('/').filter(Boolean);
}

/**
 * `*` casa UM trecho do endereço (o slug da instituição, o id do evento); o resto
 * casa por igualdade. Sem curinga de vários trechos: "toda tela abaixo de eventos"
 * ofereceria o artigo da programação na tela de certificados.
 */
export function matchesHelpScreen(pattern: string, pathname: string): boolean {
  const expected = pathSegments(pattern);
  const actual = pathSegments(pathname);
  if (expected.length !== actual.length) return false;
  return expected.every((segment, index) => segment === '*' || segment === actual[index]);
}

function specificity(pattern: string): number {
  return pathSegments(pattern).filter((segment) => segment !== '*').length;
}

/** Os artigos desta tela, do padrão mais específico para o mais genérico. */
export function helpArticlesForScreen<T extends Pick<HelpArticle, 'telas' | 'titulo'>>(
  articles: readonly T[],
  pathname: string,
): T[] {
  return articles
    .map((article) => {
      const best = article.telas
        .filter((pattern) => matchesHelpScreen(pattern, pathname))
        .reduce((max, pattern) => Math.max(max, specificity(pattern)), -1);
      return { article, best };
    })
    .filter((entry) => entry.best >= 0)
    .sort((a, b) => b.best - a.best || a.article.titulo.localeCompare(b.article.titulo, 'pt-BR'))
    .map((entry) => entry.article);
}

/** O destino do "Abrir esta tela" na instituição da pessoa. */
export function helpOpenHref(article: Pick<HelpArticle, 'abrir'>, tenantSlug: string): string | null {
  if (!article.abrir) return null;
  return article.abrir.replaceAll('{tenant}', encodeURIComponent(tenantSlug));
}

/**
 * Link escrito no corpo do artigo: `artigo:<slug>` vai para outro artigo da central;
 * `/t/{tenant}/...` vira a tela na instituição da pessoa (ou o artigo some como link
 * na ajuda pública, onde não há instituição); `https://` segue como está.
 */
export function resolveHelpLink(
  href: string,
  context: { articleHref: (slug: string) => string; tenantSlug: string | null },
): string | null {
  if (href.startsWith('artigo:')) return context.articleHref(href.slice('artigo:'.length));
  if (href.includes('{tenant}')) {
    return context.tenantSlug ? href.replaceAll('{tenant}', encodeURIComponent(context.tenantSlug)) : null;
  }
  if (href.startsWith('/') || href.startsWith('https://')) return href;
  return null;
}

// ─── Busca ──────────────────────────────────────────────────────────────────────
/**
 * Texto comparável: sem acento e em minúscula, CARACTERE A CARACTERE. Comparar a
 * frase normalizada de uma vez desalinharia as posições (o "ç" em NFD vira dois
 * caracteres), e o trecho destacado no resultado cairia ao lado da palavra.
 */
function foldAligned(text: string): string {
  let result = '';
  for (const char of text) {
    const folded = stripDiacritics(char).toLowerCase();
    result += folded.length === char.length ? folded : char;
  }
  return result;
}

export function helpSearchTerms(query: string): string[] {
  return foldAligned(query)
    .split(/\s+/)
    .map((term) => term.trim())
    .filter((term) => term.length >= 2);
}

export interface HelpSnippet {
  text: string;
  /** Trechos a destacar, em posições de `text`. */
  highlights: { start: number; end: number }[];
}

export interface HelpSearchHit<T> {
  article: T;
  score: number;
  snippet: HelpSnippet | null;
}

const SNIPPET_RADIUS = 80;

export function helpSnippet(text: string, terms: readonly string[]): HelpSnippet | null {
  const folded = foldAligned(text);
  const first = terms
    .map((term) => folded.indexOf(term))
    .filter((index) => index >= 0)
    .sort((a, b) => a - b)[0];
  if (first === undefined) return null;

  let start = Math.max(0, first - SNIPPET_RADIUS);
  let end = Math.min(text.length, first + SNIPPET_RADIUS * 2);
  // Corta em espaço, para o trecho não começar nem terminar no meio de uma palavra.
  if (start > 0) start = text.indexOf(' ', start) + 1 || start;
  if (end < text.length) end = text.lastIndexOf(' ', end) > first ? text.lastIndexOf(' ', end) : end;

  const prefix = start > 0 ? '… ' : '';
  const suffix = end < text.length ? ' …' : '';
  const body = text.slice(start, end);
  const foldedBody = folded.slice(start, end);

  const highlights: HelpSnippet['highlights'] = [];
  for (const term of terms) {
    let from = 0;
    while (from < foldedBody.length) {
      const index = foldedBody.indexOf(term, from);
      if (index < 0) break;
      highlights.push({ start: prefix.length + index, end: prefix.length + index + term.length });
      from = index + term.length;
    }
  }
  highlights.sort((a, b) => a.start - b.start);
  const merged: HelpSnippet['highlights'] = [];
  for (const range of highlights) {
    const last = merged.at(-1);
    if (last && range.start <= last.end) last.end = Math.max(last.end, range.end);
    else merged.push({ ...range });
  }

  return { text: `${prefix}${body}${suffix}`, highlights: merged };
}

/**
 * Todos os termos precisam aparecer em algum lugar do artigo; a nota pesa ONDE:
 * no título vale mais que nas palavras-chave, que valem mais que no corpo. Assim
 * "certificado" traz primeiro o artigo SOBRE certificado, e não o que só cita a
 * palavra num passo.
 */
export function searchHelpArticles<
  T extends Pick<HelpArticle, 'titulo' | 'resumo' | 'palavras' | 'plainText'>,
>(articles: readonly T[], query: string): HelpSearchHit<T>[] {
  const terms = helpSearchTerms(query);
  if (terms.length === 0) return [];

  const hits: HelpSearchHit<T>[] = [];
  for (const article of articles) {
    const title = foldAligned(article.titulo);
    const keywords = foldAligned(article.palavras.join(' '));
    const summary = foldAligned(article.resumo);
    const body = foldAligned(article.plainText);

    let score = 0;
    let all = true;
    for (const term of terms) {
      const inTitle = title.includes(term);
      const inKeywords = keywords.includes(term);
      const inSummary = summary.includes(term);
      const inBody = body.includes(term);
      if (!inTitle && !inKeywords && !inSummary && !inBody) {
        all = false;
        break;
      }
      score += (inTitle ? 50 : 0) + (inKeywords ? 30 : 0) + (inSummary ? 20 : 0) + (inBody ? 5 : 0);
    }
    if (!all) continue;
    if (title.startsWith(terms.join(' '))) score += 25;

    hits.push({
      article,
      score,
      snippet: helpSnippet(article.plainText, terms) ?? helpSnippet(article.resumo, terms),
    });
  }

  return hits.sort((a, b) => b.score - a.score || a.article.titulo.localeCompare(b.article.titulo, 'pt-BR'));
}

// ─── "Isto ajudou?" ─────────────────────────────────────────────────────────────
export type HelpVote = 'sim' | 'nao';

export function isHelpVote(value: unknown): value is HelpVote {
  return value === 'sim' || value === 'nao';
}

/**
 * Por que o guia não ajudou — três respostas FECHADAS (complemento da F189). Saber que
 * um guia teve 15 "Não" diz onde mexer, não o quê. Texto livre diria, mas abriria a
 * porta para dado pessoal ("meu CPF não passa…") numa tabela que existe para NÃO ter
 * pessoa nenhuma (ADR-684). Opção fechada vira só mais um contador.
 *
 * A ordem é a da tela; a `key` é o valor do formulário e a `column`, o contador.
 */
export const HELP_NOT_HELPFUL_REASONS = [
  { key: 'tela', label: 'Não achei o botão ou a tela', short: 'Não achou', column: 'reasonNotFound' },
  { key: 'caso', label: 'Faltou o meu caso', short: 'Faltou o caso', column: 'reasonMissingCase' },
  { key: 'diferente', label: 'Não funcionou como descrito', short: 'Não funcionou', column: 'reasonDidNotWork' },
] as const;

export type HelpReason = (typeof HELP_NOT_HELPFUL_REASONS)[number]['key'];
export type HelpReasonColumn = (typeof HELP_NOT_HELPFUL_REASONS)[number]['column'];

export function isHelpReason(value: unknown): value is HelpReason {
  return HELP_NOT_HELPFUL_REASONS.some((reason) => reason.key === value);
}

export function helpReasonColumn(reason: HelpReason): HelpReasonColumn {
  return HELP_NOT_HELPFUL_REASONS.find((item) => item.key === reason)!.column;
}

/** Proporção de "sim"; `null` sem resposta — nenhuma resposta não é 0% de utilidade. */
export function helpUsefulness(counts: { sim: number; nao: number }): number | null {
  const total = counts.sim + counts.nao;
  return total === 0 ? null : counts.sim / total;
}

// ─── O índice que vai ao navegador ──────────────────────────────────────────────
/** O que o painel "?" e o `Ctrl+K` precisam — sem o corpo: ele vai em toda página. */
export interface HelpIndexEntry {
  slug: string;
  titulo: string;
  resumo: string;
  telas: string[];
  palavras: string[];
}

export function toHelpIndexEntry(article: HelpArticle): HelpIndexEntry {
  return {
    slug: article.slug,
    titulo: article.titulo,
    resumo: article.resumo,
    telas: article.telas,
    palavras: article.palavras,
  };
}

// ─── Pedaços do artigo ──────────────────────────────────────────────────────────
/** Os blocos de UMA seção (`## título`), sem o título — o painel "?" mostra só os passos. */
export function helpSection(blocks: readonly HelpBlock[], title: string): HelpBlock[] {
  const start = blocks.findIndex((block) => block.kind === 'heading' && block.level === 2 && block.text === title);
  if (start < 0) return [];
  const rest = blocks.slice(start + 1);
  const end = rest.findIndex((block) => block.kind === 'heading' && block.level === 2);
  return end < 0 ? rest : rest.slice(0, end);
}

/** Os guias como comandos do `Ctrl+K`, num grupo próprio: achar "como faço" no mesmo lugar de "onde fica". */
export function helpCommands(
  entries: readonly Pick<HelpArticle, 'slug' | 'titulo' | 'resumo' | 'palavras'>[],
  homeHref: string,
): { id: string; label: string; href: string; group: string; keywords: string }[] {
  return entries.map((entry) => ({
    id: `ajuda:${entry.slug}`,
    label: entry.titulo,
    href: `${homeHref}/${entry.slug}`,
    group: 'Ajuda',
    keywords: `ajuda como fazer guia ${entry.palavras.join(' ')} ${entry.resumo}`,
  }));
}
