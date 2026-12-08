/**
 * O acesso de cada artigo para quem está na tela (FASE 189). A página não decide
 * permissão: recebe o artigo com o acesso já calculado pela régua do domínio.
 */
import { EVERY_PERMISSION, helpAccess, permissionsHeldAnywhere, type HelpItem } from '@/domain/help/help-rules';
import { getRequestContext } from '@/lib/auth/session';
import { loadHelpLibrary, type HelpLibrary } from '@/lib/help/help-content';

/** Na instituição: todos os artigos, cada um com o acesso DESTA pessoa. */
export async function loadTenantHelp(): Promise<{ library: HelpLibrary; items: HelpItem[] }> {
  const [library, context] = await Promise.all([loadHelpLibrary(), getRequestContext()]);
  const held = permissionsHeldAnywhere(context?.principal ?? null);
  return { library, items: library.articles.map((article) => ({ article, access: helpAccess(article, held) })) };
}

/**
 * Na ajuda pública: só o que foi marcado `publico: sim`, e aberto — quem chega sem
 * conta não tem papel a comparar, e o guia público descreve o que qualquer um faz.
 */
export async function loadPublicHelp(): Promise<{ library: HelpLibrary; items: HelpItem[] }> {
  const library = await loadHelpLibrary();
  const items = library.articles
    .filter((article) => article.publico)
    .map((article) => ({ article, access: helpAccess(article, EVERY_PERMISSION) }));
  return { library, items };
}

export function firstParam(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim().slice(0, 100) ?? '';
}
