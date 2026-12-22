import { CheckCircle2 } from 'lucide-react';

import type { DemandColumnView } from '@/lib/events/demand-service';
import {
  createColumnAction,
  deleteColumnAction,
  reorderColumnsAction,
  updateColumnAction,
} from '@/app/actions/demand-actions';
import { concordarPt } from '@/domain/shared/text-rules';
import { InlineActionForm } from '@/components/admin/inline-action-form';

/**
 * As colunas do quadro, na página delas (FASE 197 · ADR-706): é ajuste de uma vez, e na
 * tela do dia a dia ocupava cinco botões por coluna. À vista ficam o nome, o que há nela
 * e a ordem; o resto está em "Editar".
 */
export function DemandsColumnsConfig({
  tenantSlug,
  eventId,
  columns,
}: {
  tenantSlug: string;
  eventId: string;
  columns: readonly DemandColumnView[];
}) {
  const hidden = (columnId?: string) => (
    <>
      <input type="hidden" name="tenantSlug" value={tenantSlug} />
      <input type="hidden" name="eventId" value={eventId} />
      {columnId ? <input type="hidden" name="columnId" value={columnId} /> : null}
    </>
  );

  return (
    <div className="space-y-6" data-testid="demand-columns-config">
      <ol className="divide-y divide-border rounded-lg border border-border bg-card">
        {columns.map((column, index) => (
          <li key={column.id} className="space-y-3 p-4" data-testid={`demand-column-row-${column.id}`}>
            {/* No celular os botões ficam ABAIXO do nome: ao lado, eles o cobriam (F201). */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <h2 className="break-words text-sm font-medium">{column.name}</h2>
                <p className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                  {column.totalCards === 0 ? 'Vazia' : concordarPt(`${column.totalCards} demanda(s)`)}
                  {column.isDone ? (
                    <span className="flex items-center gap-1">
                      <CheckCircle2 className="size-3.5" aria-hidden />
                      conclui a demanda
                    </span>
                  ) : null}
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
              {index > 0 ? (
                <InlineActionForm
                  action={reorderColumnsAction}
                  submitLabel="Mover para antes"
                  submitContext={`a coluna ${column.name}`}
                  testId={`demand-column-up-${column.id}`}
                  quietSuccess
                >
                  {hidden(column.id)}
                  <input type="hidden" name="direction" value="up" />
                </InlineActionForm>
              ) : null}
              {index < columns.length - 1 ? (
                <InlineActionForm
                  action={reorderColumnsAction}
                  submitLabel="Mover para depois"
                  submitContext={`a coluna ${column.name}`}
                  testId={`demand-column-down-${column.id}`}
                  quietSuccess
                >
                  {hidden(column.id)}
                  <input type="hidden" name="direction" value="down" />
                </InlineActionForm>
              ) : null}
              </div>
            </div>

            <details data-testid={`demand-column-edit-${column.id}`}>
              <summary className="cursor-pointer text-sm text-muted-foreground">
                Editar<span className="sr-only"> a coluna {column.name}</span>
              </summary>

              <div className="mt-3 space-y-4">
                <InlineActionForm
                  action={updateColumnAction}
                  submitLabel="Renomear"
                  testId={`demand-column-rename-${column.id}`}
                  className="flex flex-wrap items-end gap-2"
                >
                  {hidden(column.id)}
                  <label className="space-y-1 text-xs">
                    <span className="block text-muted-foreground">Nome da coluna</span>
                    <input
                      name="name"
                      defaultValue={column.name}
                      maxLength={40}
                      className="w-56 rounded-md border border-border bg-background px-2 py-1.5 text-sm"
                      data-testid={`demand-column-name-${column.id}`}
                    />
                  </label>
                </InlineActionForm>

                <InlineActionForm
                  action={updateColumnAction}
                  submitLabel={column.isDone ? 'Deixar de concluir' : 'Marcar como conclusão'}
                  testId={`demand-column-done-${column.id}`}
                >
                  {hidden(column.id)}
                  <input type="hidden" name="isDone" value={column.isDone ? 'false' : 'true'} />
                </InlineActionForm>

                {column.totalCards > 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Para excluir esta coluna, mova antes as demandas que estão nela.
                  </p>
                ) : (
                  <InlineActionForm
                    action={deleteColumnAction}
                    submitLabel="Excluir coluna"
                    testId={`demand-column-delete-${column.id}`}
                    variant="destructive"
                    confirm={{
                      title: `Excluir a coluna "${column.name}"?`,
                      description: 'Ela está vazia: nenhuma demanda é afetada.',
                      confirmLabel: 'Excluir coluna',
                    }}
                  >
                    {hidden(column.id)}
                  </InlineActionForm>
                )}
              </div>
            </details>
          </li>
        ))}
      </ol>

      <section className="space-y-3 rounded-lg border border-border bg-card p-4">
        <h2 className="text-sm font-medium">Nova coluna</h2>
        <InlineActionForm
          action={createColumnAction}
          submitLabel="Criar coluna"
          testId="demand-column-create"
          className="space-y-3"
        >
          {hidden()}
          <label className="block space-y-1 text-xs">
            <span className="block text-muted-foreground">Nome da coluna</span>
            <input
              name="name"
              maxLength={40}
              required
              className="w-56 rounded-md border border-border bg-background px-2 py-1.5 text-sm"
              data-testid="demand-column-new-name"
            />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="isDone" className="size-4" data-testid="demand-column-new-done" />
            Chegar nesta coluna conclui a demanda
          </label>
        </InlineActionForm>
      </section>
    </div>
  );
}
