import type { DemandDetail } from '@/lib/events/demand-service';
import { dueDayLabel } from '@/domain/events/demand-rules';
import { moveDemandAction } from '@/app/actions/demand-actions';
import { InlineActionForm } from '@/components/admin/inline-action-form';

/** "atrasada há 2 dias" não diz quando era: a ficha mostra a data e a situação. */
function dueText(detail: DemandDetail): string {
  const day = dueDayLabel(detail.card.dueAt, detail.timeZone);
  if (!day) return 'Sem prazo';

  return detail.card.dueLabel && detail.card.dueLabel !== day ? `${day} · ${detail.card.dueLabel}` : day;
}

/**
 * O que se abre a ficha para ver, e o que mais se faz nela: mudar de coluna (FASE 197).
 * Antes era preciso voltar ao quadro para saber onde o cartão estava.
 */
export function DemandSituationPanel({
  detail,
  tenantSlug,
  eventId,
  canManage,
}: {
  detail: DemandDetail;
  tenantSlug: string;
  eventId: string;
  canManage: boolean;
}) {
  const { card } = detail;
  const facts = [
    { key: 'due', label: 'Prazo', value: dueText(detail), late: card.isLate },
    {
      key: 'people',
      label: 'Responsáveis',
      value: card.assignees.map((assignee) => assignee.name).join(', ') || 'Ninguém ainda',
    },
    { key: 'priority', label: 'Prioridade', value: card.priorityLabel },
    ...(card.teamName ? [{ key: 'team', label: 'Equipe', value: card.teamName }] : []),
  ];

  return (
    <section
      className="space-y-4 rounded-lg border border-border bg-card p-4"
      data-testid="demand-detail-facts"
    >
      <h2 className="text-sm font-medium">Situação</h2>

      <dl className="space-y-2 text-sm">
        {facts.map((fact) => (
          <div key={fact.key}>
            <dt className="text-xs text-muted-foreground">{fact.label}</dt>
            <dd
              className={'late' in fact && fact.late ? 'font-medium text-destructive' : undefined}
              data-testid={`demand-detail-${fact.key}`}
            >
              {fact.value}
            </dd>
          </div>
        ))}
      </dl>

      {canManage && detail.columns.length > 1 ? (
        <InlineActionForm
          action={moveDemandAction}
          submitLabel="Mover"
          testId="demand-detail-move"
          className="space-y-3 border-t border-border pt-4"
        >
          <input type="hidden" name="tenantSlug" value={tenantSlug} />
          <input type="hidden" name="eventId" value={eventId} />
          <input type="hidden" name="demandId" value={card.id} />
          <input type="hidden" name="fromColumnId" value={card.columnId} />
          <label className="block space-y-1 text-xs">
            <span className="block text-muted-foreground">Coluna no quadro</span>
            <select
              key={card.columnId}
              name="toColumnId"
              defaultValue={card.columnId}
              className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
              data-testid="demand-detail-column-select"
            >
              {detail.columns.map((column) => (
                <option key={column.id} value={column.id}>
                  {column.name}
                </option>
              ))}
            </select>
          </label>
        </InlineActionForm>
      ) : null}
    </section>
  );
}
