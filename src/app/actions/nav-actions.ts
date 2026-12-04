'use server';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  CASOS DE USO — Estado da barra lateral (FASE 59)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE ESTA AÇÃO NÃO DEVOLVE NADA
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Ela não decide, não valida permissão e não responde a ninguém: o valor do
 *  cookie é o ESTADO ATUAL, lido no servidor, e a ação apenas grava o inverso.
 *  Receber o destino pelo formulário (`value=full|rail`) daria ao cliente o poder
 *  de escolher o estado — e um formulário reenviado (voltar, F5, dois cliques)
 *  deixaria de ser idempotente. Invertendo a partir do que está gravado, repetir
 *  a ação sempre significa a mesma coisa: trocar de lado.
 *
 *  O contrato `() => Promise<void>` é o que permite passa-la ao `action` de um
 *  `<form>` sem `useActionState`: é o mesmo desenho do `signOutAction`, e é o que
 *  mantém o botão funcionando sem JavaScript.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import {
  COOKIE_CONSENT_COOKIE,
  isPreferenceRejected,
  parseCookieConsent,
} from '@/domain/privacy/privacy-consent-rules';
import {
  isNavViewTarget,
  NAV_VIEW_COOKIE,
  NAV_VIEW_MAX_AGE_SECONDS,
  navViewFromValue,
  writeNavViewChoice,
} from '@/domain/navigation/nav-view-rules';
import { isValidSlug, tenantPath } from '@/domain/tenancy/resolution';
import {
  NAV_MODE_COOKIE,
  NAV_MODE_MAX_AGE_SECONDS,
  navModeFromValue,
  navModeToggle,
} from '@/lib/shell/nav-mode';

export async function toggleNavModeAction(): Promise<void> {
  const cookieStore = await cookies();
  const consent = parseCookieConsent(cookieStore.get(COOKIE_CONSENT_COOKIE)?.value);

  // Escolha real de cookies (FASE 110): quem recusou Preferência não recebe `ef_nav`.
  if (isPreferenceRejected(consent)) {
    cookieStore.delete(NAV_MODE_COOKIE);
    revalidatePath('/', 'layout');
    return;
  }

  const proximo = navModeToggle(
    navModeFromValue(cookieStore.get(NAV_MODE_COOKIE)?.value),
  );

  cookieStore.set(NAV_MODE_COOKIE, proximo, {
    /**
     * A preferência não é segredo — mas também não serve a ninguém fora do
     * servidor, e manter o cookie fora do alcance do JavaScript impede que um
     * script de terceiro na página reescreva o layout de quem está navegando.
     */
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: NAV_MODE_MAX_AGE_SECONDS,
  });

  /**
   * O shell é um LAYOUT: sem invalidar a raiz, a próxima navegação reusaria a
   * árvore já renderizada e o clique pareceria não ter feito nada até um
   * recarregamento completo. É a mesma linha que a troca de contexto usa.
   */
  revalidatePath('/', 'layout');
}

/**
 * Troca o modo do menu (FASE 172). Não concede nada: cada tela continua conferindo a permissão.
 *
 * Leva a uma tela DO modo escolhido, e não de volta ao painel: sem preferência aceita nada é
 * gravado, e o painel mostraria o modo de antes — o clique pareceria não funcionar.
 */
export async function setNavViewAction(formData: FormData): Promise<void> {
  const tenantSlug = String(formData.get('tenantSlug') ?? '');
  const view = navViewFromValue(formData.get('view'));
  const target = String(formData.get('target') ?? '');
  if (!isValidSlug(tenantSlug) || !view) return;

  const cookieStore = await cookies();
  const consent = parseCookieConsent(cookieStore.get(COOKIE_CONSENT_COOKIE)?.value);

  if (consent?.preferencesAllowed) {
    cookieStore.set(
      NAV_VIEW_COOKIE,
      writeNavViewChoice(cookieStore.get(NAV_VIEW_COOKIE)?.value, tenantSlug, view),
      {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: NAV_VIEW_MAX_AGE_SECONDS,
      },
    );
  } else {
    cookieStore.delete(NAV_VIEW_COOKIE);
  }

  revalidatePath('/', 'layout');
  redirect(isNavViewTarget(target, tenantSlug) ? target : tenantPath(tenantSlug, '/dashboard'));
}
