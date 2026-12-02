import { Skeleton } from './feedback';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  UI — Esqueleto estrutural de página para streaming App Router (FASE 160 · ADR-566)
 *
 *  Server Component puro (sem `'use client'`) pensado para `loading.tsx` e
 *  `<Suspense>` de nível de rota: entrega resposta visual imediata durante o
 *  carregamento de consultas RSC sem aumentar o bundle JavaScript do cliente.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export type PageSkeletonVariant = 'dashboard' | 'event' | 'catalog' | 'public-event' | 'table';

export interface PageSkeletonProps {
  variant?: PageSkeletonVariant;
  /** Rótulo anunciado para leitores de tela enquanto o conteúdo carrega. */
  label?: string;
}

export function PageSkeleton({
  variant = 'dashboard',
  label = 'Carregando conteúdo da página…',
}: PageSkeletonProps) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-live="polite"
      data-testid="page-skeleton"
      data-variant={variant}
      className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6"
    >
      <span className="sr-only">{label}</span>

      {/* Cabeçalho da página (breadcrumb + título + ações) */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border/60 pb-5">
        <div className="space-y-2.5">
          <Skeleton className="h-3.5 w-36" />
          <Skeleton className="h-7 w-64 sm:w-80" />
          <Skeleton className="h-4 w-72 sm:w-96" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-28 rounded-md" />
          <Skeleton className="h-9 w-32 rounded-md" />
        </div>
      </div>

      {variant === 'catalog' ? (
        <>
          <div className="flex flex-wrap gap-3">
            <Skeleton className="h-10 flex-1 min-w-[220px] rounded-md" />
            <Skeleton className="h-10 w-36 rounded-md" />
            <Skeleton className="h-10 w-36 rounded-md" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <div
                key={index}
                className="space-y-3 rounded-lg border border-border/60 bg-card p-5"
              >
                <Skeleton className="h-32 w-full rounded-md" />
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-5 w-4/5" />
                <Skeleton className="h-4 w-full" />
                <div className="flex items-center justify-between pt-2">
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="h-8 w-24 rounded-md" />
                </div>
              </div>
            ))}
          </div>
        </>
      ) : null}

      {variant === 'public-event' ? (
        <>
          <Skeleton className="h-52 w-full rounded-xl" />
          <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <div className="space-y-4">
              <Skeleton className="h-6 w-48" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-11/12" />
              <Skeleton className="h-4 w-4/5" />
              <div className="grid gap-3 pt-2 sm:grid-cols-2">
                <Skeleton className="h-24 rounded-lg" />
                <Skeleton className="h-24 rounded-lg" />
              </div>
            </div>
            <div className="space-y-3 rounded-lg border border-border/60 bg-card p-5">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="mt-2 h-10 w-full rounded-md" />
            </div>
          </div>
        </>
      ) : null}

      {variant === 'event' ? (
        <>
          <div className="flex flex-wrap gap-2">
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton key={index} className="h-9 w-28 rounded-md" />
            ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <div
                key={index}
                className="space-y-2.5 rounded-lg border border-border/60 bg-card p-4"
              >
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-7 w-16" />
                <Skeleton className="h-3.5 w-32" />
              </div>
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Skeleton className="h-48 rounded-lg" />
            <Skeleton className="h-48 rounded-lg" />
          </div>
        </>
      ) : null}

      {variant === 'dashboard' ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <div
                key={index}
                className="space-y-2.5 rounded-lg border border-border/60 bg-card p-4"
              >
                <Skeleton className="h-3.5 w-28" />
                <Skeleton className="h-7 w-20" />
                <Skeleton className="h-3.5 w-36" />
              </div>
            ))}
          </div>
          <div className="space-y-3 rounded-lg border border-border/60 bg-card p-5">
            <Skeleton className="h-5 w-44" />
            {Array.from({ length: 4 }).map((_, index) => (
              <div
                key={index}
                className="flex items-center justify-between gap-4 border-t border-border/40 pt-3"
              >
                <div className="space-y-1.5">
                  <Skeleton className="h-4 w-52" />
                  <Skeleton className="h-3.5 w-36" />
                </div>
                <Skeleton className="h-8 w-24 rounded-md" />
              </div>
            ))}
          </div>
        </>
      ) : null}

      {variant === 'table' ? (
        <div className="space-y-3 rounded-lg border border-border/60 bg-card p-5">
          <div className="flex flex-wrap gap-3">
            <Skeleton className="h-9 w-64 rounded-md" />
            <Skeleton className="h-9 w-36 rounded-md" />
          </div>
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="grid grid-cols-4 gap-4 border-t border-border/40 pt-3"
            >
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-4/5" />
              <Skeleton className="h-4 w-3/5" />
              <Skeleton className="h-4 w-2/5 justify-self-end" />
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
