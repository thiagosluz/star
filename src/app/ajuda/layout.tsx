import Link from 'next/link';
import type { ReactNode } from 'react';

import { KovenoMark, PLATFORM_BRAND_NAME, buttonClasses } from '@/components/ui';

/**
 * A ajuda pública (FASE 189): quem ainda não tem conta — ou não lembra como entrar —
 * também precisa do guia. A moldura é mínima: a marca, o caminho para entrar e o
 * conteúdo, sem o menu de quem já está dentro.
 */
export default function PublicHelpLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-surface">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link href="/" className="inline-flex items-center gap-2 font-display text-title text-foreground">
            <span className="inline-flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <KovenoMark className="size-4" />
            </span>
            {PLATFORM_BRAND_NAME}
          </Link>
          <Link href="/login?redirectTo=%2Fselecionar-instituicao" className={buttonClasses({ variant: 'outline', size: 'sm' })}>
            Entrar
          </Link>
        </div>
      </header>
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 sm:py-12">
        {children}
        <p className="text-sm text-muted-foreground">
          Já tem conta? Dentro da sua instituição, a ajuda mostra também os guias do seu papel — organização, comitê,
          credenciamento — no ícone de ajuda do menu.
        </p>
      </div>
    </div>
  );
}
