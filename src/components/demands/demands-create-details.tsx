import { Plus } from 'lucide-react';

import { DEMAND_PRIORITIES, DEMAND_PRIORITY_LABELS } from '@/domain/events/demand-rules';
import type { DemandColumnView, DemandPerson, DemandTeamView } from '@/lib/events/demand-service';
import { createDemandAction } from '@/app/actions/demand-actions';
import { InlineActionForm } from '@/components/admin/inline-action-form';
import { PeopleCheckboxes } from '@/components/demands/people-checkboxes';
import { buttonClasses } from '@/components/ui';

const FIELD = 'w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm';

/**
 * Criar pede o que toda demanda precisa: o que é, até quando e com quem (FASE 197). O resto
 * tem padrão que serve (primeira coluna, prioridade normal) e fica em "Mais opções".
 *
 * Continua sendo `<details>`: o botão abre o formulário sem JavaScript.
 */
export function DemandsCreateDetails({
  tenantSlug,
  eventId,
  columns,
  teams,
  people,
}: {
  tenantSlug: string;
  eventId: string;
  columns: readonly DemandColumnView[];
  teams: readonly DemandTeamView[];
  people: readonly DemandPerson[];
}) {
  return (
    <details className="open:w-full" data-testid="demand-create">
      <summary
        className={buttonClasses({
          size: 'sm',
          className: 'h-9 cursor-pointer list-none [&::-webkit-details-marker]:hidden',
        })}
      >
        <Plus className="size-4" aria-hidden />
        Nova demanda
      </summary>

      <InlineActionForm
        action={createDemandAction}
        submitLabel="Criar demanda"
        testId="demand-create-form"
        variant="primary"
        className="mt-3 space-y-4 rounded-lg border border-border bg-card p-4"
      >
        <input type="hidden" name="tenantSlug" value={tenantSlug} />
        <input type="hidden" name="eventId" value={eventId} />

        <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
          <label className="space-y-1 text-xs">
            <span className="block text-muted-foreground">O que precisa ser feito</span>
            <input name="title" required maxLength={160} className={FIELD} data-testid="demand-title" />
          </label>

          <label className="space-y-1 text-xs">
            <span className="block text-muted-foreground">Prazo (até o fim do dia)</span>
            <input type="date" name="dueAt" className={FIELD} data-testid="demand-due" />
          </label>
        </div>

        <PeopleCheckboxes
          legend="Responsáveis"
          name="assigneeIds"
          people={people}
          testId="demand-assignees"
        />

        <details data-testid="demand-create-more">
          <summary className="cursor-pointer text-sm text-muted-foreground">
            Mais opções: descrição, prioridade, equipe, coluna e início
          </summary>

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs sm:col-span-2">
              <span className="block text-muted-foreground">Descrição</span>
              <textarea
                name="description"
                rows={3}
                maxLength={4000}
                className={FIELD}
                data-testid="demand-description"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="block text-muted-foreground">Prioridade</span>
              <select name="priority" defaultValue="NORMAL" className={FIELD} data-testid="demand-priority">
                {DEMAND_PRIORITIES.map((priority) => (
                  <option key={priority} value={priority}>
                    {DEMAND_PRIORITY_LABELS[priority]}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <span className="block text-muted-foreground">Equipe</span>
              <select name="teamId" defaultValue="" className={FIELD} data-testid="demand-team">
                <option value="">Sem equipe</option>
                {teams.map((team) => (
                  <option key={team.id} value={team.id}>
                    {team.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <span className="block text-muted-foreground">Coluna</span>
              <select
                name="columnId"
                defaultValue={columns[0]?.id ?? ''}
                className={FIELD}
                data-testid="demand-column"
              >
                {columns.map((column) => (
                  <option key={column.id} value={column.id}>
                    {column.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <span className="block text-muted-foreground">Início</span>
              <input type="date" name="startAt" className={FIELD} data-testid="demand-start" />
            </label>
          </div>
        </details>
      </InlineActionForm>
    </details>
  );
}
