'use client';

import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { RotateCcw, Search, X } from 'lucide-react';

import { startNavigationProgress } from '@/components/ui/navigation-progress-bar';
import { tenantPath } from '@/domain/tenancy/resolution';
import { PLATFORM_TIME_ZONE } from '@/domain/shared/intl-format';

export interface ParticipantFilterEvent {
  id: string;
  title: string;
  startsAt: Date;
}

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  BARRA DE FILTROS DO DIRETÓRIO DE PARTICIPANTES (FASE 102 · ADR-428)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE AUTO-SUBMIT COM TRANSIÇÃO, DEBOUNCE E SUPORTE A ATALHO DE TECLADO
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O diretório central de participantes reúne todas as pessoas da instituição
 *  com suas métricas agregadas (certificados, presenças, XP).
 *
 *  Para tornar a exploração ágil sem perder a fidelidade de URL:
 *    • Mudança no select de evento ou nos checkboxes (certificado / presença)
 *      aplica o filtro instantaneamente via `startTransition` sem recarga bruta;
 *    • O campo de busca tem debounce de 300ms para evitar requisições a cada tecla;
 *    • Atalho de teclado `/` foca a busca; tecla `Escape` limpa o filtro;
 *    • O botão `<button type="submit" data-testid="participant-filter-apply">`
 *      permanece no DOM garantindo fallback nativo se o JS falhar e compatibilidade
 *      com testes existentes.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export function ParticipantFilterBar({
  tenantSlug,
  events,
  initialBusca = '',
  initialEvento,
  initialCertificado = false,
  initialPresente = false,
}: {
  tenantSlug: string;
  events: readonly ParticipantFilterEvent[];
  initialBusca?: string;
  initialEvento?: string | null;
  initialCertificado?: boolean;
  initialPresente?: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();

  const [busca, setBusca] = useState(initialBusca);
  const [evento, setEvento] = useState(initialEvento ?? '');
  const [certificado, setCertificado] = useState(initialCertificado);
  const [presente, setPresente] = useState(initialPresente);

  const [prevProps, setPrevProps] = useState({
    busca: initialBusca,
    evento: initialEvento ?? '',
    certificado: initialCertificado,
    presente: initialPresente,
  });

  if (
    prevProps.busca !== initialBusca ||
    prevProps.evento !== (initialEvento ?? '') ||
    prevProps.certificado !== initialCertificado ||
    prevProps.presente !== initialPresente
  ) {
    setPrevProps({
      busca: initialBusca,
      evento: initialEvento ?? '',
      certificado: initialCertificado,
      presente: initialPresente,
    });
    setBusca(initialBusca);
    setEvento(initialEvento ?? '');
    setCertificado(initialCertificado);
    setPresente(initialPresente);
  }

  const inputRef = useRef<HTMLInputElement>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [hasFiltered, setHasFiltered] = useState(false);

  const latestFiltersRef = useRef({
    busca: initialBusca,
    evento: initialEvento ?? '',
    certificado: initialCertificado,
    presente: initialPresente,
  });

  useEffect(() => {
    latestFiltersRef.current = { busca, evento, certificado, presente };
  }, [busca, evento, certificado, presente]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, []);

  const applyFilters = useCallback(
    ({
      nextBusca = latestFiltersRef.current.busca,
      nextEvento = latestFiltersRef.current.evento,
      nextCertificado = latestFiltersRef.current.certificado,
      nextPresente = latestFiltersRef.current.presente,
    }: {
      nextBusca?: string;
      nextEvento?: string;
      nextCertificado?: boolean;
      nextPresente?: boolean;
    } = {}) => {
      const params = new URLSearchParams(searchParams?.toString() ?? '');

      // Reset de paginação ao filtrar
      params.delete('pagina');

      if (nextBusca.trim()) {
        params.set('busca', nextBusca.trim());
      } else {
        params.delete('busca');
      }

      if (nextEvento) {
        params.set('evento', nextEvento);
      } else {
        params.delete('evento');
      }

      if (nextCertificado) {
        params.set('certificado', '1');
      } else {
        params.delete('certificado');
      }

      if (nextPresente) {
        params.set('presente', '1');
      } else {
        params.delete('presente');
      }

      const qs = params.toString();
      const targetUrl = `${tenantPath(tenantSlug, '/participantes')}${qs ? `?${qs}` : ''}`;
      const currentUrl = `${window.location.pathname}${window.location.search}`;

      if (targetUrl === currentUrl) return;

      setHasFiltered(true);
      startNavigationProgress();
      startTransition(() => {
        router.replace(targetUrl, { scroll: false });
      });
    },
    [router, searchParams, tenantSlug],
  );

  // Atalho de teclado: "/" para focar, "Escape" para limpar ou desfocar
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const activeElement = document.activeElement as HTMLElement | null;
      const targetElement = e.target as HTMLElement | null;
      const isInputOrEditable =
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(targetElement?.tagName ?? '') ||
        Boolean(targetElement?.isContentEditable) ||
        Boolean(activeElement?.isContentEditable);

      if (e.key === '/' && !isInputOrEditable) {
        e.preventDefault();
        inputRef.current?.focus();
      } else if (e.key === 'Escape' && document.activeElement === inputRef.current) {
        if (latestFiltersRef.current.busca.trim().length > 0) {
          e.preventDefault();
          if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
          setBusca('');
          latestFiltersRef.current.busca = '';
          applyFilters({ nextBusca: '' });
        } else {
          inputRef.current?.blur();
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [applyFilters]);

  function handleBuscaChange(val: string) {
    setBusca(val);
    latestFiltersRef.current.busca = val;
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      applyFilters({ nextBusca: val });
    }, 300);
  }

  function handleEventoChange(val: string) {
    setEvento(val);
    latestFiltersRef.current.evento = val;
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    applyFilters({ nextEvento: val });
  }

  function handleCertificadoChange(checked: boolean) {
    setCertificado(checked);
    latestFiltersRef.current.certificado = checked;
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    applyFilters({ nextCertificado: checked });
  }

  function handlePresenteChange(checked: boolean) {
    setPresente(checked);
    latestFiltersRef.current.presente = checked;
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    applyFilters({ nextPresente: checked });
  }

  const hasActiveFilters =
    busca.trim().length > 0 || evento.length > 0 || certificado || presente;

  function handleResetFilters() {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    setBusca('');
    setEvento('');
    setCertificado(false);
    setPresente(false);
    latestFiltersRef.current = { busca: '', evento: '', certificado: false, presente: false };
    applyFilters({ nextBusca: '', nextEvento: '', nextCertificado: false, nextPresente: false });
  }

  return (
    <form
      method="get"
      onSubmit={(e) => {
        e.preventDefault();
        if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
        applyFilters();
      }}
      className="space-y-3 rounded-xl border border-border bg-card p-4 shadow-sm"
      data-testid="participant-filters"
    >
      <span className="sr-only" aria-live="polite" data-testid="participant-filter-live">
        {isPending
          ? 'Atualizando lista de participantes...'
          : hasFiltered
            ? 'Lista de participantes atualizada.'
            : ''}
      </span>

      <div className="grid gap-3 sm:grid-cols-[1fr_minmax(15rem,20rem)]">
        <label className="space-y-1 text-xs font-medium text-foreground">
          <span>Buscar</span>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <input
              ref={inputRef}
              type="search"
              name="busca"
              value={busca}
              onChange={(e) => handleBuscaChange(e.target.value)}
              placeholder="Nome ou e-mail do participante"
              aria-label="Buscar participante"
              data-testid="participant-search"
              className="block w-full rounded-lg border border-border bg-background py-2 pl-9 pr-12 text-sm font-normal text-foreground transition focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
            <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1.5">
              {isPending ? (
                <span
                  role="status"
                  aria-label="Buscando"
                  className="size-3.5 animate-spin rounded-full border-2 border-primary border-t-transparent"
                />
              ) : null}
              {busca ? (
                <button
                  type="button"
                  onClick={() => {
                    setBusca('');
                    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
                    inputRef.current?.focus();
                    applyFilters({ nextBusca: '' });
                  }}
                  data-testid="participant-search-clear"
                  aria-label="Limpar campo de busca"
                  className="inline-flex size-6 items-center justify-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground"
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              ) : !isPending ? (
                <kbd
                  className="hidden rounded border border-border bg-muted/60 px-1.5 py-0.5 font-mono text-xs font-medium text-muted-foreground sm:inline-block"
                  aria-hidden
                >
                  /
                </kbd>
              ) : null}
            </div>
          </div>
        </label>

        <label className="space-y-1 text-xs font-medium text-foreground">
          <span>Evento</span>
          <select
            name="evento"
            value={evento}
            onChange={(e) => handleEventoChange(e.target.value)}
            aria-label="Evento"
            data-testid="participant-event"
            className="block w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-normal text-foreground transition focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
          >
            <option value="">Todos os eventos</option>
            {events.map((evt) => (
              <option key={evt.id} value={evt.id} suppressHydrationWarning>
                {evt.title} · {new Date(evt.startsAt).toLocaleDateString('pt-BR', { timeZone: PLATFORM_TIME_ZONE })}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          <label
            className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
              certificado
                ? 'border-primary/40 bg-primary/10 text-primary'
                : 'border-border bg-background text-muted-foreground hover:bg-muted/60 hover:text-foreground'
            }`}
          >
            <input
              type="checkbox"
              name="certificado"
              value="1"
              checked={certificado}
              onChange={(e) => handleCertificadoChange(e.target.checked)}
              data-testid="participant-only-certificate"
              className="size-3.5 accent-primary"
            />
            Só quem tem certificado
          </label>

          <label
            className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
              presente
                ? 'border-primary/40 bg-primary/10 text-primary'
                : 'border-border bg-background text-muted-foreground hover:bg-muted/60 hover:text-foreground'
            }`}
          >
            <input
              type="checkbox"
              name="presente"
              value="1"
              checked={presente}
              onChange={(e) => handlePresenteChange(e.target.checked)}
              data-testid="participant-only-attended"
              className="size-3.5 accent-primary"
            />
            Só quem já compareceu
          </label>
        </div>

        <div className="flex items-center gap-2">
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={handleResetFilters}
              data-testid="participant-filter-clear"
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
            >
              <RotateCcw className="size-3.5" aria-hidden />
              Limpar filtros
            </button>
          ) : null}

          <button
            type="submit"
            data-testid="participant-filter-apply"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted"
          >
            <Search className="size-3.5" aria-hidden />
            Filtrar
          </button>
        </div>
      </div>
    </form>
  );
}
