import Link from 'next/link';
import { Search } from 'lucide-react';

import {
  DEMAND_SITUATION_FILTERS,
  collapsedFilterCount,
  hasActiveFilters,
  type DemandScreenFilters,
} from '@/domain/events/demand-screen-rules';
import { UNASSIGNED_KEY } from '@/domain/events/demand-rules';
import { concordarPt } from '@/domain/shared/text-rules';
import { demandViewQuery, type DemandView } from '@/components/admin/demand-view-switcher';
import { Button, GetSearchForm } from '@/components/ui';

const FIELD = 'w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm';

/**
 * A busca fica à vista; o resto, recolhido com a contagem do que está ligado (FASE 197).
 * Os campos dentro do bloco fechado continuam no formulário e vão junto no envio.
 */
export function DemandFilters({
  boardPath,
  view,
  period,
  filters,
  people,
  teams,
  shown,
  total,
}: {
  boardPath: string;
  view: DemandView;
  period?: { key: 'de' | 'mes'; value: string };
  filters: DemandScreenFilters;
  people: readonly { id: string; name: string }[];
  teams: readonly { id: string; name: string }[];
  shown: number;
  total: number;
}) {
  const collapsed = collapsedFilterCount(filters);
  const active = hasActiveFilters(filters);

  return (
    <div className="space-y-2">
      <GetSearchForm
        /** Os campos são do primeiro desenho; trocar de atalho precisa remontá-los. */
        key={JSON.stringify(filters)}
        action={boardPath}
        omitEmpty
        className="flex flex-wrap items-start gap-2"
        data-testid="demand-filters"
      >
        {view === 'kanban' ? null : <input type="hidden" name="vista" value={view} />}
        {period ? <input type="hidden" name={period.key} value={period.value} /> : null}

        <input
          type="search"
          name="busca"
          defaultValue={filters.busca ?? ''}
          placeholder="Buscar por título, descrição ou pessoa"
          aria-label="Buscar demandas"
          className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm sm:w-80"
          data-testid="demand-filter-search"
        />
        <Button type="submit" variant="outline" size="sm" className="h-9" data-testid="demand-filter-submit">
          <Search className="size-3.5" aria-hidden />
          Buscar
        </Button>

        <details className="group open:w-full" data-testid="demand-filters-more">
          <summary className="inline-flex h-9 cursor-pointer list-none items-center rounded-md border border-border bg-card px-3 text-sm hover:bg-surface-low [&::-webkit-details-marker]:hidden">
            {collapsed > 0 ? `Filtros (${collapsed})` : 'Filtros'}
          </summary>

          <div className="mt-2 grid gap-3 rounded-lg border border-border bg-card p-3 sm:grid-cols-3">
            <label className="space-y-1 text-xs">
              <span className="block text-muted-foreground">Responsável</span>
              <select
                name="responsavel"
                defaultValue={filters.responsavel ?? ''}
                className={FIELD}
                data-testid="demand-filter-assignee"
              >
                <option value="">Todos</option>
                <option value={UNASSIGNED_KEY}>Sem responsável</option>
                {people.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <span className="block text-muted-foreground">Equipe</span>
              <select
                name="equipe"
                defaultValue={filters.equipe ?? ''}
                className={FIELD}
                data-testid="demand-filter-team"
              >
                <option value="">Todas</option>
                {teams.map((team) => (
                  <option key={team.id} value={team.id}>
                    {team.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <span className="block text-muted-foreground">Situação</span>
              <select
                name="situacao"
                defaultValue={filters.situacao ?? ''}
                className={FIELD}
                data-testid="demand-filter-situation"
              >
                <option value="">Todas</option>
                {DEMAND_SITUATION_FILTERS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="sm:col-span-3">
              <Button type="submit" variant="outline" size="sm" data-testid="demand-filter-apply">
                Aplicar filtros
              </Button>
            </div>
          </div>
        </details>
      </GetSearchForm>

      {active ? (
        <p className="text-sm text-muted-foreground" data-testid="demand-filter-result">
          {concordarPt(`Mostrando ${shown} de ${total} demanda(s).`)}{' '}
          <Link
            href={`${boardPath}?${demandViewQuery(view, {}, period)}`}
            className="underline underline-offset-4 hover:text-foreground"
            data-testid="demand-filter-clear"
          >
            Limpar filtros
          </Link>
        </p>
      ) : null}
    </div>
  );
}
