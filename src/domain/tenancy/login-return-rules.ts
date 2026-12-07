/**
 * Para onde o login devolve quem abriu uma tela da instituição sem sessão (F188 · S19).
 *
 * O layout do painel mandava todo mundo para `/t/<slug>/dashboard`: quem abria
 * `/t/<slug>/explorar` (ou o link de um e-mail) entrava e caía no painel, longe do que
 * pediu. A tela pedida vale quando é DESTA instituição — `/t/<slug>/…`, com a fronteira
 * do slug, para `/t/ufba-demo` não aceitar `/t/ufba-demo-2` — e passa pela régua do
 * login (`isSafeEntryRedirect`). O resto cai no painel, como antes.
 *
 * Mora fora do layout de propósito: a casca não importa as regras de entrada (F82).
 */
import { isSafeEntryRedirect } from '@/domain/platform/entry-destination-rules';
import { tenantPath } from '@/domain/tenancy/resolution';

export function tenantLoginReturnPath(tenantSlug: string, requested: string | null | undefined): string {
  const prefix = `${tenantPath(tenantSlug)}/`;
  return isSafeEntryRedirect(requested) && requested.startsWith(prefix)
    ? requested
    : tenantPath(tenantSlug, '/dashboard');
}
