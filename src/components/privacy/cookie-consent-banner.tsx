import Link from 'next/link';
import { Cookie } from 'lucide-react';

import { saveCookieConsentAction } from '@/app/actions/privacy-actions';
import { buttonClasses } from '@/components/ui/button';
import { FormStatusButton } from '@/components/ui/form-status-button';
import { shouldShowCookieBanner } from '@/domain/privacy/privacy-consent-rules';
import { readVisitorCookieConsent } from '@/lib/privacy/cookie-consent-service';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  BANNER DE COOKIES — informativo, não-modal e funcional sem JS (FASE 110)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE `<aside>` E `<form action>`, NUNCA MODAL
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Um diálogo modal bloqueia a navegação de quem acabou de chegar — especialmente
 *  de quem usa leitor de tela ou teclado. O banner fica em `<aside>` discreto,
 *  com contraste AA, e usa o mesmo contrato `(formData: FormData) => Promise<void>`
 *  de `ThemeChoice` e `NavCollapseToggle`: funciona antes de o JavaScript carregar.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export async function CookieConsentBanner() {
  const consent = await readVisitorCookieConsent();

  if (!shouldShowCookieBanner(consent)) {
    return null;
  }

  return (
    <aside
      aria-label="Preferências de cookies"
      data-testid="cookie-consent-banner"
      // ─── FASE 173: uma faixa de uma linha NO FLUXO, no topo da página — não um
      // cartão flutuante. O cartão anterior ocupava ~1/3 da tela do celular e citava
      // nomes técnicos (`ef_tema`, `ef_nav`); o inventário continua em /privacidade.
      // Fixa no rodapé, a faixa cobria PARTE de links pequenos (o axe acusou
      // `target-size` na landing e no login) e disputava espaço com a barra inferior
      // do celular (FASE 146). No fluxo ela não cobre nada, em nenhuma largura.
      className="border-b border-border bg-card px-3 py-2 text-card-foreground"
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-2 text-sm">
        <p className="flex min-w-0 basis-full items-center gap-2 text-muted-foreground sm:basis-0 sm:flex-1">
          <Cookie className="size-4 shrink-0 text-primary" aria-hidden />
          <span>
            Usamos cookies essenciais e, se você quiser, para lembrar suas preferências.{' '}
            <Link
              href="/privacidade#cookies"
              className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
              data-testid="cookie-banner-privacy-link"
            >
              Detalhes
            </Link>
          </span>
        </p>

        <form action={saveCookieConsentAction} className="ml-auto flex shrink-0 items-center gap-2">
          <input type="hidden" name="source" value="banner" />
          <FormStatusButton
            name="choice"
            value="ESSENTIAL_ONLY"
            showSpinner
            pendingContent="Salvando…"
            className={buttonClasses({ variant: 'outline', size: 'sm' })}
            data-testid="cookie-consent-essential"
          >
            Só essenciais
          </FormStatusButton>
          <FormStatusButton
            name="choice"
            value="ALL"
            showSpinner
            pendingContent="Salvando…"
            className={buttonClasses({ variant: 'primary', size: 'sm' })}
            data-testid="cookie-consent-all"
          >
            Aceitar preferências
          </FormStatusButton>
        </form>
      </div>
    </aside>
  );
}
