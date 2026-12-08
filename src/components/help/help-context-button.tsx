'use client';

import { AppLink as Link } from '@/components/ui/app-link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowRight, CircleHelp, Loader2, Search, X } from 'lucide-react';

import { HelpBlocks } from '@/components/help/help-blocks';
import type { HelpBlock } from '@/domain/help/help-markdown-rules';
import { helpArticlesForScreen, type HelpIndexEntry } from '@/domain/help/help-rules';
import { cn } from '@/lib/utils/cn';

interface StepsPayload {
  slug: string;
  passos: HelpBlock[];
}

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  O "?" DE CADA TELA (FASE 189 · ADR-683)
 *
 *  Sem JavaScript é um LINK para a central — o mesmo elemento, o mesmo destino. Com
 *  JavaScript ele abre um painel lateral com o guia DESTA tela, sem tirar a pessoa
 *  de onde está: dá para ler o passo e fazê-lo ao lado. O painel não é modal de
 *  propósito: cobrir a tela impediria justamente seguir o passo a passo.
 *
 *  A tela é decidida por `usePathname()`, e não pela casca: o layout não é
 *  redesenhado na navegação, e um guia escolhido no servidor ficaria preso à
 *  primeira tela aberta.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export function HelpContextButton({
  homeHref,
  tenantSlug,
  entries,
  placement,
}: {
  homeHref: string;
  tenantSlug: string;
  entries: readonly HelpIndexEntry[];
  placement: 'sidebar' | 'mobile';
}) {
  const pathname = usePathname();
  /**
   * O painel fica aberto PARA UMA TELA: guardar o caminho em que ele abriu (e não um
   * booleano) fecha o painel sozinho quando a pessoa navega — o guia era da anterior.
   */
  const [openPath, setOpenPath] = useState<string | null>(null);
  const open = openPath !== null && openPath === pathname;
  const [steps, setSteps] = useState<StepsPayload | null>(null);
  const [failedSlug, setFailedSlug] = useState<string | null>(null);
  const triggerRef = useRef<HTMLAnchorElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const titleId = useId();

  const matches = useMemo(() => helpArticlesForScreen(entries, pathname ?? ''), [entries, pathname]);
  const main = matches[0] ?? null;

  const close = useCallback(() => {
    setOpenPath(null);
    triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, close]);

  useEffect(() => {
    if (!open || !main || steps?.slug === main.slug) return;
    let cancelled = false;
    fetch(`/api/ajuda/${encodeURIComponent(main.slug)}`)
      .then((response) => (response.ok ? (response.json() as Promise<StepsPayload>) : Promise.reject(new Error(String(response.status)))))
      .then((payload) => {
        if (!cancelled) setSteps(payload);
      })
      .catch(() => {
        if (!cancelled) setFailedSlug(main.slug);
      });
    return () => {
      cancelled = true;
    };
  }, [open, main, steps?.slug]);

  const testId = placement === 'mobile' ? 'help-context-trigger-mobile' : 'help-context-trigger';
  const showSteps = main && steps?.slug === main.slug;
  const failed = Boolean(main && failedSlug === main.slug && !showSteps);

  return (
    <>
      <a
        ref={triggerRef}
        href={homeHref}
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
          event.preventDefault();
          setOpenPath(open ? null : (pathname ?? ''));
        }}
        aria-label={main ? `Ajuda desta tela: ${main.titulo}` : 'Central de ajuda'}
        title="Ajuda desta tela"
        aria-expanded={open}
        data-testid={testId}
        data-has-guide={main ? 'true' : 'false'}
        className="relative inline-flex size-9 shrink-0 items-center justify-center rounded-md border border-border bg-surface-low text-muted-foreground transition-colors hover:bg-surface-high hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <CircleHelp className="size-4" aria-hidden />
        {main ? <span aria-hidden className="absolute right-1 top-1 size-1.5 rounded-full bg-brand" /> : null}
      </a>

      {open ? (
        <aside
          role="dialog"
          aria-modal="false"
          aria-labelledby={titleId}
          data-testid="help-panel"
          className={cn(
            'fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-border bg-card shadow-xl',
            'pb-[env(safe-area-inset-bottom)]',
          )}
        >
          <header className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
            <div className="min-w-0">
              <p className="label-caps">Ajuda desta tela</p>
              <h2 id={titleId} className="font-display text-title text-foreground">
                {main ? main.titulo : 'Ainda sem guia para esta tela'}
              </h2>
            </div>
            <button
              ref={closeRef}
              type="button"
              onClick={close}
              aria-label="Fechar a ajuda"
              data-testid="help-panel-close"
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-low hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <X className="size-4" aria-hidden />
            </button>
          </header>

          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
            {main ? (
              <>
                <p className="text-sm text-muted-foreground">{main.resumo}</p>
                {showSteps ? (
                  <section aria-label="Passo a passo" data-testid="help-panel-steps">
                    <HelpBlocks blocks={steps.passos} context={{ basePath: homeHref, tenantSlug }} compact />
                  </section>
                ) : failed ? (
                  <p className="text-sm text-muted-foreground">Não conseguimos carregar os passos agora. O guia completo abre no link abaixo.</p>
                ) : (
                  <p className="inline-flex items-center gap-2 text-sm text-muted-foreground" role="status">
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                    Carregando os passos…
                  </p>
                )}
                <Link
                  href={`${homeHref}/${main.slug}`}
                  className="inline-flex items-center gap-1 text-sm font-medium text-brand underline underline-offset-4"
                  data-testid="help-panel-full"
                >
                  Abrir o guia completo, com problemas comuns
                  <ArrowRight className="size-3.5" aria-hidden />
                </Link>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                Busque pelo que você quer fazer, ou abra a central para seguir a trilha do seu perfil.
              </p>
            )}

            {matches.length > 1 ? (
              <section aria-labelledby={`${titleId}-mais`} className="space-y-2">
                <h3 id={`${titleId}-mais`} className="text-sm font-semibold text-foreground">
                  Outros guias desta tela
                </h3>
                <ul className="space-y-1 text-sm">
                  {matches.slice(1).map((entry) => (
                    <li key={entry.slug}>
                      <Link href={`${homeHref}/${entry.slug}`} className="text-brand underline-offset-4 hover:underline">
                        {entry.titulo}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>

          <footer className="space-y-3 border-t border-border px-5 py-4">
            <form action={homeHref} method="get" role="search" aria-label="Buscar na ajuda" className="flex gap-2">
              <label htmlFor={`${titleId}-busca`} className="sr-only">
                Buscar na ajuda
              </label>
              <input
                id={`${titleId}-busca`}
                name="busca"
                type="search"
                placeholder="Buscar outro guia"
                className="h-9 min-w-0 flex-1 rounded-sm border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              />
              <button type="submit" className="inline-flex size-9 items-center justify-center rounded-sm bg-primary text-primary-foreground" aria-label="Buscar">
                <Search className="size-4" aria-hidden />
              </button>
            </form>
            <Link href={homeHref} className="block text-sm font-medium text-brand underline underline-offset-4" data-testid="help-panel-home">
              Abrir a central de ajuda
            </Link>
          </footer>
        </aside>
      ) : null}
    </>
  );
}
