import { notFound } from 'next/navigation';
import { MessageSquare } from 'lucide-react';

import { requirePagePermission } from '@/lib/auth/guard-page';
import { requireUuidParam } from '@/lib/validation/id';
import { can } from '@/domain/rbac/authorization';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { loadDemandDetail } from '@/lib/events/demand-service';
import {
  DEMAND_PRIORITIES,
  DEMAND_PRIORITY_LABELS,
  dayFromDueAt,
} from '@/domain/events/demand-rules';
import { DemandSituationPanel } from '@/components/demands/demand-situation-panel';
import { PeopleCheckboxes } from '@/components/demands/people-checkboxes';
import { InlineActionForm } from '@/components/admin/inline-action-form';
import {
  assignDemandAction,
  commentDemandAction,
  deleteDemandAction,
  updateDemandAction,
} from '@/app/actions/demand-actions';
import { PageHeader } from '@/components/ui';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';
import { dateTimeFormat } from '@/domain/shared/intl-format';

export const metadata = { title: 'Demanda' };
export const dynamic = 'force-dynamic';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  FICHA DA DEMANDA (FASE 38)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O QUE A FICHA ACRESCENTA AO CARTÃO
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Três coisas que não cabem num cartão de 100 px: a CONVERSA (comentários com
 *  menção), a NARRATIVA (linha do tempo: quem moveu, quem atribuiu, quando concluiu)
 *  e o CADASTRO (título, descrição, prazo, equipe, responsáveis).
 *
 *  A linha do tempo mostra as DUAS PONTAS de cada mudança ("Em andamento → Em
 *  revisão"), e não o estado atual: quem lê depois precisa saber o caminho, e o
 *  caminho não é reconstruível a partir do estado de hoje.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export default async function DemandDetailPage({
  params,
}: {
  params: Promise<{ tenantSlug: string; eventId: string; demandId: string }>;
}) {
  const resolvedParams = await params;
  const eventId = requireUuidParam(resolvedParams, 'eventId');
  const demandId = requireUuidParam(resolvedParams, 'demandId');
  const { tenantSlug } = resolvedParams;

  const { tenantId, userId, principal } = await requirePagePermission({
    tenantSlug,
    permission: PERMISSIONS.DEMAND_READ,
    allowedScopes: ['TENANT', 'EVENT'],
  });

  const allowed = (permission: (typeof PERMISSIONS)[keyof typeof PERMISSIONS]): boolean =>
    can(principal, permission, { scope: 'EVENT', eventId }) ||
    can(principal, permission, { scope: 'TENANT' });

  const canManage = allowed(PERMISSIONS.DEMAND_MANAGE);
  const canAssign = allowed(PERMISSIONS.DEMAND_ASSIGN);

  const result = await loadDemandDetail({ tenantId, demandId });
  if (!result.ok) notFound();

  const { detail } = result;
  /** Quem só tem `:own-team` distribui dentro da equipe que LIDERA, entre os membros dela. */
  const team = detail.teams.find((candidate) => candidate.id === detail.card.teamId);
  const leadsThisTeam =
    allowed(PERMISSIONS.DEMAND_ASSIGN_OWN_TEAM) && team !== undefined && team.leadId === userId;
  const assignable = canAssign ? detail.people : leadsThisTeam ? team.members : [];
  const showAssign = canAssign || leadsThisTeam;
  const isAssignable = (id: string) => assignable.some((person) => person.id === id);
  const assigneeIds = detail.card.assignees.map((person) => person.id).filter(isAssignable);
  /**
   * Quem está na demanda e não cabe na lista (saiu da equipe, ou é de fora da equipe do
   * líder). Salvar substitui a lista inteira, então a tela avisa em vez de tirar em silêncio.
   */
  const outsiders = detail.card.assignees.filter((person) => !isAssignable(person.id));
  const outsidersNote =
    outsiders.length > 0
      ? `${outsiders.map((person) => person.name).join(', ')} também está na demanda, mas não aparece nesta lista. Mudar os responsáveis retira essa atribuição.`
      : undefined;
  const column = detail.columns.find((candidate) => candidate.id === detail.card.columnId);

  const basePath = `/administracao/eventos/${eventId}/demandas`;
  const formatter = dateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: detail.timeZone,
  });

  return (
    <main className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        title={detail.card.title}
        titleTestId="demand-detail-title"
        eyebrow={TENANT_NAV_GROUPS.operacao}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {column ? <span data-testid="demand-detail-column">{column.name}</span> : null}
            {detail.card.situation === 'DONE' && column?.isDone ? null : (
              <span data-testid="demand-detail-situation">{detail.card.situationLabel}</span>
            )}
            <span>
              {detail.createdByName ? `criada por ${detail.createdByName} em ` : 'criada em '}
              {formatter.format(detail.createdAt)}
            </span>
          </span>
        }
        breadcrumbs={[
          { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
          { label: 'Administração', href: tenantPath(tenantSlug, '/administracao') },
          { label: 'Eventos', href: tenantPath(tenantSlug, '/administracao/eventos') },
          {
            label: detail.eventTitle,
            href: tenantPath(tenantSlug, `/administracao/eventos/${eventId}`),
          },
          { label: 'Demandas do evento', href: tenantPath(tenantSlug, basePath) },
          { label: detail.card.title },
        ]}
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        {/* Primeiro no DOM: no celular a situação vem antes da conversa. */}
        <aside className="lg:order-last" aria-label="Situação da demanda">
          <DemandSituationPanel
            detail={detail}
            tenantSlug={tenantSlug}
            eventId={eventId}
            canManage={canManage}
          />
        </aside>

        <div className="space-y-6">
      {detail.card.description ? (
        <p className="max-w-3xl whitespace-pre-line text-sm" data-testid="demand-detail-description">
          {detail.card.description}
        </p>
      ) : null}

      {/* ── Cadastro: um formulário só, com as pessoas dentro ───────────────── */}
      {canManage ? (
        <details className="rounded-lg border border-border bg-card p-4" data-testid="demand-detail-edit">
          <summary className="cursor-pointer text-sm font-medium">Editar demanda</summary>

          <InlineActionForm
            action={updateDemandAction}
            submitLabel="Salvar demanda"
            testId="demand-edit-form"
            className="mt-4 space-y-3"
            variant="primary"
          >
            <input type="hidden" name="tenantSlug" value={tenantSlug} />
            <input type="hidden" name="eventId" value={eventId} />
            <input type="hidden" name="demandId" value={demandId} />

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs sm:col-span-2">
                <span className="block text-muted-foreground">Título</span>
                <input
                  name="title"
                  defaultValue={detail.card.title}
                  required
                  maxLength={160}
                  className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
                  data-testid="demand-edit-title"
                />
              </label>

              <label className="space-y-1 text-xs sm:col-span-2">
                <span className="block text-muted-foreground">Descrição</span>
                <textarea
                  name="description"
                  rows={4}
                  maxLength={4000}
                  defaultValue={detail.card.description ?? ''}
                  className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
                  data-testid="demand-edit-description"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="block text-muted-foreground">Prioridade</span>
                <select
                  name="priority"
                  defaultValue={detail.card.priority}
                  className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
                  data-testid="demand-edit-priority"
                >
                  {DEMAND_PRIORITIES.map((priority) => (
                    <option key={priority} value={priority}>
                      {DEMAND_PRIORITY_LABELS[priority]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-xs">
                <span className="block text-muted-foreground">Equipe</span>
                <select
                  name="teamId"
                  defaultValue={detail.card.teamId ?? ''}
                  className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
                  data-testid="demand-edit-team"
                >
                  <option value="">Sem equipe</option>
                  {detail.teams.map((team) => (
                    <option key={team.id} value={team.id}>
                      {team.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-xs">
                <span className="block text-muted-foreground">Início</span>
                <input
                  type="date"
                  name="startAt"
                  defaultValue={dayFromDueAt(detail.card.startAt, detail.timeZone)}
                  className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
                  data-testid="demand-edit-start"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="block text-muted-foreground">Prazo (até o fim do dia)</span>
                <input
                  type="date"
                  name="dueAt"
                  defaultValue={dayFromDueAt(detail.card.dueAt, detail.timeZone)}
                  className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
                  data-testid="demand-edit-due"
                />
              </label>
            </div>

            {showAssign ? (
              <>
                <input type="hidden" name="assigneesBefore" value={assigneeIds.join(',')} />
                <PeopleCheckboxes
                  legend={canAssign ? 'Responsáveis' : 'Responsáveis (membros da equipe que você lidera)'}
                  name="assigneeIds"
                  people={assignable}
                  selectedIds={assigneeIds}
                  testId="demand-edit-assignees"
                  note={outsidersNote}
                />
              </>
            ) : null}
          </InlineActionForm>

          <div className="mt-4 border-t border-border pt-3">
            <InlineActionForm
              action={deleteDemandAction}
              submitLabel="Excluir demanda"
              testId="demand-delete-form"
              variant="destructive"
              confirm={{
                title: `Excluir "${detail.card.title}"?`,
                description:
                  'A demanda sai do quadro e o histórico dela deixa de aparecer. O registro de quem excluiu fica na trilha de auditoria.',
                confirmLabel: 'Excluir demanda',
              }}
            >
              <input type="hidden" name="tenantSlug" value={tenantSlug} />
              <input type="hidden" name="eventId" value={eventId} />
              <input type="hidden" name="demandId" value={demandId} />
            </InlineActionForm>
          </div>
        </details>
      ) : null}

      {/* ── Só atribuir: quem distribui sem poder editar o cadastro ─────────── */}
      {showAssign && !canManage ? (
        <section className="rounded-lg border border-border bg-card p-4" data-testid="demand-detail-assign">
          <InlineActionForm
            action={assignDemandAction}
            submitLabel="Salvar responsáveis"
            testId="demand-assign-form"
            variant="primary"
            className="space-y-3"
          >
            <input type="hidden" name="tenantSlug" value={tenantSlug} />
            <input type="hidden" name="eventId" value={eventId} />
            <input type="hidden" name="demandId" value={demandId} />
            <PeopleCheckboxes
              legend="Responsáveis"
              name="assigneeIds"
              people={assignable}
              selectedIds={assigneeIds}
              testId="demand-assign-people"
              note={outsidersNote}
            />
          </InlineActionForm>
        </section>
      ) : null}

      {/* ── Conversa ────────────────────────────────────────────────────────── */}
      <section className="space-y-3" data-testid="demand-comments">
        <h2 className="flex items-center gap-2 text-sm font-medium">
          <MessageSquare className="size-4" aria-hidden />
          Comentários ({detail.comments.length})
        </h2>

        {detail.comments.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum comentário ainda.</p>
        ) : (
          <ul className="space-y-2">
            {detail.comments.map((comment) => (
              <li
                key={comment.id}
                className="rounded-lg border border-border bg-card p-3 text-sm"
                data-testid={`demand-comment-${comment.id}`}
              >
                <p className="text-xs text-muted-foreground">
                  {comment.authorName} · {formatter.format(comment.createdAt)}
                  {comment.mentions.length > 0
                    ? ` · mencionou ${comment.mentions.map((mention) => mention.name).join(', ')}`
                    : ''}
                </p>
                <p className="mt-1 whitespace-pre-line">{comment.body}</p>
              </li>
            ))}
          </ul>
        )}

        <InlineActionForm
          action={commentDemandAction}
          submitLabel="Comentar"
          testId="demand-comment-form"
          quietSuccess
          className="space-y-3 rounded-lg border border-border bg-card p-4"
        >
          <input type="hidden" name="tenantSlug" value={tenantSlug} />
          <input type="hidden" name="eventId" value={eventId} />
          <input type="hidden" name="demandId" value={demandId} />

          <label className="space-y-1 text-xs">
            <span className="block text-muted-foreground">Comentário</span>
            <textarea
              name="body"
              rows={3}
              maxLength={2000}
              required
              className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
              data-testid="demand-comment-body"
            />
          </label>

          <details data-testid="demand-comment-notify">
            <summary className="cursor-pointer text-sm text-muted-foreground">Avisar alguém</summary>
            <div className="mt-2">
              <PeopleCheckboxes
                legend="Quem avisar (recebe e-mail e mensagem na caixa de entrada)"
                name="mentionIds"
                people={detail.people}
                testId="demand-comment-mentions"
              />
            </div>
          </details>
        </InlineActionForm>
      </section>

      {/* ── Linha do tempo ──────────────────────────────────────────────────── */}
      <section className="space-y-3" data-testid="demand-timeline">
        <h2 className="text-sm font-medium">Histórico</h2>

        <ol className="space-y-1 text-sm">
          {detail.timeline.map((entry) => (
            <li key={entry.id} className="text-muted-foreground" data-testid={`demand-timeline-${entry.id}`}>
              <span className="text-xs">{formatter.format(entry.createdAt)}</span>{' '}
              <span className="text-foreground">{entry.actorName ?? 'Sistema'}</span> {entry.label}
              {entry.fromValue && entry.toValue ? (
                <>
                  {' '}
                  <span className="text-xs">
                    {entry.fromValue} → {entry.toValue}
                  </span>
                </>
              ) : entry.toValue ? (
                <span className="text-xs"> {entry.toValue}</span>
              ) : null}
            </li>
          ))}
        </ol>
      </section>
        </div>
      </div>
    </main>
  );
}
