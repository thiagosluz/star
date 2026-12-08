/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  APLICAÇÃO — Os artigos da central de ajuda, lidos do repositório (FASE 189)
 *
 *  `conteudo/ajuda/*.md` é a fonte: versionado com o código, revisado no mesmo PR e
 *  conferido pela catraca (`catracas-de-codigo.test.ts`). A imagem do contêiner
 *  copia a pasta (Dockerfile), e uma catraca prende essa linha — sem ela, a central
 *  sairia vazia em produção e só o E2E perceberia.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

import { parseHelpArticle, type HelpArticle } from '@/domain/help/help-rules';
import { logger } from '@/lib/observability/logger';

export const HELP_CONTENT_DIR = path.join(process.cwd(), 'conteudo', 'ajuda');

export interface HelpLibrary {
  articles: HelpArticle[];
  bySlug: ReadonlyMap<string, HelpArticle>;
}

async function readLibrary(directory: string): Promise<HelpLibrary> {
  let files: string[] = [];
  try {
    files = (await readdir(directory)).filter((file) => file.endsWith('.md')).sort();
  } catch (error) {
    logger.error('help.content_dir_unreadable', { directory, error: String(error) });
  }

  const articles: HelpArticle[] = [];
  for (const file of files) {
    const slug = file.slice(0, -'.md'.length);
    const parsed = parseHelpArticle(slug, await readFile(path.join(directory, file), 'utf8'));
    /**
     * Artigo inválido fica FORA, com log — não derruba a central inteira. Quem impede
     * que ele chegue aqui é a catraca; esta guarda é para o dia em que a catraca for
     * contornada, e a pessoa ainda precisa achar os outros artigos.
     */
    if (parsed.ok) articles.push(parsed.article);
    else logger.error('help.article_invalid', { slug, errors: parsed.errors.join('; ') });
  }
  return { articles, bySlug: new Map(articles.map((article) => [article.slug, article])) };
}

let cached: Promise<HelpLibrary> | null = null;

/** Em produção lê uma vez por processo; em desenvolvimento relê, para o texto editado aparecer. */
export function loadHelpLibrary(directory: string = HELP_CONTENT_DIR): Promise<HelpLibrary> {
  if (process.env.NODE_ENV !== 'production' || directory !== HELP_CONTENT_DIR) return readLibrary(directory);
  cached ??= readLibrary(directory);
  return cached;
}
