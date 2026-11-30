import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';

import { AppLink, KovenoMark, PLATFORM_BRAND_NAME } from '@/components/ui';

/**
 * Moldura visual unificada das telas de autenticação (`/login`, `/signup`,
 * `/esqueci-senha`, `/redefinir-senha`, `/login/dois-fatores`).
 *
 * Mantém a marca Koveno presente no topo, fundo com profundidade sutil via
 * tokens do Design System (sem cores literais), cartão central elegante e
 * rodapé discreto com links legais — deixando o `<main>` sob responsabilidade
 * de cada página para preservar as catracas de acessibilidade e topo único.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col justify-between bg-background bg-[radial-gradient(ellipse_at_top,color-mix(in_oklab,var(--primary)_7%,transparent),transparent_60%)] px-4 py-8 sm:px-6 sm:py-12">
      <div className="mx-auto flex w-full max-w-md items-center justify-between">
        <AppLink
          href="/"
          className="inline-flex items-center gap-2.5 rounded-sm text-foreground transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="flex size-8 items-center justify-center rounded-md bg-primary-soft text-brand">
            <KovenoMark className="size-5" />
          </span>
          <span className="font-display text-base font-bold tracking-tight">
            {PLATFORM_BRAND_NAME}
          </span>
        </AppLink>

        <AppLink
          href="/eventos"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          Explorar eventos
        </AppLink>
      </div>

      <div className="mx-auto my-8 w-full max-w-md">{children}</div>

      <footer className="mx-auto flex w-full max-w-md flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{PLATFORM_BRAND_NAME} · Eventos acadêmicos e científicos</span>
        <nav aria-label="Links legais" className="flex items-center gap-4">
          <AppLink href="/privacidade" className="hover:text-foreground hover:underline">
            Privacidade
          </AppLink>
          <AppLink href="/termos" className="hover:text-foreground hover:underline">
            Termos
          </AppLink>
        </nav>
      </footer>
    </div>
  );
}
