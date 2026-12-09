'use client';

import { AppLink as Link } from '@/components/ui/app-link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, CircleHelp, Loader2, Minus, RotateCw, Search, X } from 'lucide-react';

import { HelpBlocks } from '@/components/help/help-blocks';
import type { HelpBlock } from '@/domain/help/help-markdown-rules';
import { helpArticlesForScreen, searchHelpArticles, type HelpIndexEntry } from '@/domain/help/help-rules';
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
 *
 *  Complemento da F189: a BUSCA também fica no painel (o índice de quem pode ler já
 *  está aqui; o corpo dos guias não, então o painel acha pelo título, resumo e
 *  palavras-chave e oferece "Ver todos os resultados" na central), o guia escolhido
 *  abre NO painel, a falha de rede tem "Tentar novamente" e o painel MINIMIZA para
 *  uma aba no canto — no notebook ele cobria os botões da própria tela.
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
   * O guia escolhido dentro do painel segue a mesma regra, pelo mesmo motivo.
   */
  const [openPath, setOpenPath] = useState<string | null>(null);
  const open = openPath !== null && openPath === pathname;
  const [chosen, setChosen] = useState<{ path: string; slug: string } | null>(null);
  const [minimized, setMinimized] = useState(false);
  const [query, setQuery] = useState('');
  const [stepsBySlug, setStepsBySlug] = useState<Record<string, HelpBlock[]>>({});
  /**
   * A falha vale para UMA tentativa. Cada abertura e cada "Tentar novamente" soma uma,
   * e a falha antiga deixa de valer sem precisar ser apagada num efeito: antes, quem
   * reabria o painel via "Não conseguimos carregar" enquanto a nova busca corria.
   */
  const [attempt, setAttempt] = useState(0);
  const [failure, setFailure] = useState<{ slug: string; attempt: number } | null>(null);
  const triggerRef = useRef<HTMLAnchorElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const restoreRef = useRef<HTMLButtonElement | null>(null);
  const titleId = useId();

  const matches = useMemo(() => helpArticlesForScreen(entries, pathname ?? ''), [entries, pathname]);
  const main = matches[0] ?? null;
  const chosenEntry =
    chosen && chosen.path === pathname ? (entries.find((entry) => entry.slug === chosen.slug) ?? null) : null;
  const current = chosenEntry ?? main;
  const isScreenGuide = current !== null && current.slug === main?.slug;

  const results = useMemo(
    () =>
      searchHelpArticles(
        entries.map((entry) => ({ ...entry, plainText: '' })),
        query,
      )
        .slice(0, PANEL_RESULTS)
        .map((hit) => hit.article),
    [entries, query],
  );

  const close = useCallback(() => {
    setOpenPath(null);
    setMinimized(false);
    triggerRef.current?.focus();
  }, []);

  const minimize = useCallback(() => {
    setMinimized(true);
    // O foco não pode ficar num painel escondido: vai para a aba que o reabre.
    requestAnimationFrame(() => restoreRef.current?.focus());
  }, []);

  const restore = useCallback(() => {
    setMinimized(false);
    requestAnimationFrame(() => closeRef.current?.focus());
  }, []);

  const choose = useCallback(
    (slug: string) => {
      setChosen({ path: pathname ?? '', slug });
      setQuery('');
      setAttempt((value) => value + 1);
    },
    [pathname],
  );

  useEffect(() => {
    if (!open || minimized) return;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, minimized, close]);

  const currentSlug = current?.slug ?? null;
  const loaded = currentSlug !== null && stepsBySlug[currentSlug] !== undefined;

  useEffect(() => {
    if (!open || currentSlug === null || loaded) return;
    let cancelled = false;
    fetch(`/api/ajuda/${encodeURIComponent(currentSlug)}`)
      .then((response) => (response.ok ? (response.json() as Promise<StepsPayload>) : Promise.reject(new Error(String(response.status)))))
      .then((payload) => {
        if (!cancelled) setStepsBySlug((previous) => ({ ...previous, [payload.slug]: payload.passos }));
      })
      .catch(() => {
        if (!cancelled) setFailure({ slug: currentSlug, attempt });
      });
    return () => {
      cancelled = true;
    };
  }, [open, currentSlug, loaded, attempt]);

  const testId = placement === 'mobile' ? 'help-context-trigger-mobile' : 'help-context-trigger';
  const steps = currentSlug !== null ? stepsBySlug[currentSlug] : undefined;
  const failed = !steps && failure !== null && failure.slug === currentSlug && failure.attempt === attempt;
  const searching = query.trim() !== '';
  const allResultsHref = `${homeHref}?busca=${encodeURIComponent(query.trim())}`;

  return (
    <>
      <a
        ref={triggerRef}
        href={homeHref}
        data-no-progress
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
          event.preventDefault();
          if (open && minimized) {
            restore();
            return;
          }
          // Cada abertura começa pelo guia DESTA tela, sem a busca da vez anterior.
          setMinimized(false);
          setChosen(null);
          setQuery('');
          setAttempt((value) => value + 1);
          setOpenPath(open ? null : (pathname ?? ''));
        }}
        aria-label={main ? `Ajuda desta tela: ${main.titulo}` : 'Central de ajuda'}
        title="Ajuda desta tela"
        aria-expanded={open && !minimized}
        data-testid={testId}
        data-has-guide={main ? 'true' : 'false'}
        className="relative inline-flex size-9 shrink-0 items-center justify-center rounded-md border border-border bg-surface-low text-muted-foreground transition-colors hover:bg-surface-high hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <CircleHelp className="size-4" aria-hidden />
        {main ? <span aria-hidden className="absolute right-1 top-1 size-1.5 rounded-full bg-brand" /> : null}
      </a>

      {open && typeof document !== 'undefined'
        ? createPortal(
            <>
              {minimized ? (
                <button
                  ref={restoreRef}
                  type="button"
                  onClick={restore}
                  data-testid="help-panel-restore"
                  className="fixed bottom-20 right-4 z-50 inline-flex max-w-[calc(100vw-2rem)] items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium text-foreground shadow-lg hover:bg-surface-low focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:max-w-xs lg:bottom-4"
                >
                  <CircleHelp className="size-4 shrink-0 text-brand" aria-hidden />
                  <span className="truncate">{current ? `Passo a passo: ${current.titulo}` : 'Ajuda'}</span>
                </button>
              ) : null}

              {/*
               * Minimizado, o painel continua MONTADO e só fica escondido: ao reabrir, os
               * passos e a rolagem estão onde a pessoa parou. Renderizado via portal para
               * escapar do backdrop-blur do <header> mobile, que prendia position: fixed.
               */}
              <aside
                role="dialog"
                aria-modal="false"
                aria-labelledby={titleId}
                data-testid="help-panel"
                hidden={minimized}
                className={cn(
                  'fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-border bg-card shadow-xl',
                  'pb-[env(safe-area-inset-bottom)]',
                )}
              >
          <header className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
            <div className="min-w-0">
              <p className="label-caps">{isScreenGuide || !current ? 'Ajuda desta tela' : 'Guia'}</p>
              <h2 id={titleId} className="font-display text-title text-foreground">
                {current ? current.titulo : 'Ainda sem guia para esta tela'}
              </h2>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={minimize}
                aria-label="Minimizar a ajuda"
                title="Minimizar"
                data-testid="help-panel-minimize"
                className="inline-flex size-9 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-low hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <Minus className="size-4" aria-hidden />
              </button>
              <button
                ref={closeRef}
                type="button"
                onClick={close}
                aria-label="Fechar a ajuda"
                data-testid="help-panel-close"
                className="inline-flex size-9 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-low hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>
          </header>

          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
            {searching ? (
              <section aria-labelledby={`${titleId}-resultados`} className="space-y-3" data-testid="help-panel-results">
                <h3 id={`${titleId}-resultados`} className="text-sm font-semibold text-foreground" aria-live="polite">
                  {results.length === 0 ? 'Nenhum guia com esse título ou palavra-chave' : 'Guias encontrados'}
                </h3>
                {results.length > 0 ? (
                  <ul className="space-y-2">
                    {results.map((entry) => (
                      <li key={entry.slug}>
                        <button
                          type="button"
                          onClick={() => choose(entry.slug)}
                          className="w-full rounded-md border border-border px-3 py-2 text-left hover:bg-surface-low focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                        >
                          <span className="block text-sm font-medium text-foreground">{entry.titulo}</span>
                          <span className="block text-xs text-muted-foreground">{entry.resumo}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <Link
                  href={allResultsHref}
                  className="inline-flex items-center gap-1 text-sm font-medium text-brand underline underline-offset-4"
                  data-testid="help-panel-all-results"
                >
                  Ver todos os resultados, buscando também no texto dos guias
                  <ArrowRight className="size-3.5" aria-hidden />
                </Link>
              </section>
            ) : current ? (
              <>
                {!isScreenGuide && main ? (
                  <button
                    type="button"
                    onClick={() => setChosen(null)}
                    className="inline-flex items-center gap-1 text-sm font-medium text-brand underline-offset-4 hover:underline"
                    data-testid="help-panel-back"
                  >
                    <ArrowLeft className="size-3.5" aria-hidden />
                    Voltar ao guia desta tela
                  </button>
                ) : null}
                <p className="text-sm text-muted-foreground">{current.resumo}</p>
                {steps ? (
                  <section aria-label="Passo a passo" data-testid="help-panel-steps">
                    <HelpBlocks blocks={steps} context={{ basePath: homeHref, tenantSlug }} compact />
                  </section>
                ) : failed ? (
                  <div className="space-y-2" role="alert">
                    <p className="text-sm text-muted-foreground">
                      Não conseguimos carregar os passos agora. Tente de novo, ou abra o guia completo no link abaixo.
                    </p>
                    <button
                      type="button"
                      onClick={() => setAttempt((value) => value + 1)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm font-medium text-foreground hover:bg-surface-low focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      data-testid="help-panel-retry"
                    >
                      <RotateCw className="size-3.5" aria-hidden />
                      Tentar novamente
                    </button>
                  </div>
                ) : (
                  <p className="inline-flex items-center gap-2 text-sm text-muted-foreground" role="status">
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                    Carregando os passos…
                  </p>
                )}
                <Link
                  href={`${homeHref}/${current.slug}`}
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

            {!searching && isScreenGuide && matches.length > 1 ? (
              <section aria-labelledby={`${titleId}-mais`} className="space-y-2">
                <h3 id={`${titleId}-mais`} className="text-sm font-semibold text-foreground">
                  Outros guias desta tela
                </h3>
                <ul className="space-y-1 text-sm">
                  {matches.slice(1).map((entry) => (
                    <li key={entry.slug}>
                      <button
                        type="button"
                        onClick={() => choose(entry.slug)}
                        className="text-left text-brand underline-offset-4 hover:underline"
                      >
                        {entry.titulo}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>

          <footer className="space-y-3 border-t border-border px-5 py-4">
            {/*
             * Sem JavaScript o formulário é um GET para a central (a busca completa). Com
             * JavaScript os resultados aparecem enquanto se digita, e Enter abre o
             * primeiro NO painel — a pessoa não sai da tela em que estava trabalhando.
             */}
            <form
              action={homeHref}
              method="get"
              role="search"
              aria-label="Buscar na ajuda"
              className="flex gap-2"
              onSubmit={(event) => {
                if (results[0]) {
                  event.preventDefault();
                  choose(results[0].slug);
                  return;
                }
                if (query.trim() === '') {
                  event.preventDefault();
                }
              }}
            >
              <label htmlFor={`${titleId}-busca`} className="sr-only">
                Buscar na ajuda
              </label>
              <input
                id={`${titleId}-busca`}
                name="busca"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Buscar outro guia"
                data-testid="help-panel-search"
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
            </>,
            document.body,
          )
        : null}
    </>
  );
}

/** Quantos guias o painel lista; o resto fica em "Ver todos os resultados". */
const PANEL_RESULTS = 6;
