import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Crown, MailPlus, Users } from 'lucide-react';

import { requireEventPage } from '@/lib/auth/guard-page';
import { requireUuidParam } from '@/lib/validation/id';
import { can, holdsPermission } from '@/domain/rbac/authorization';
import { PERMISSIONS, roleLabel } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { formatDateTimePtBr } from '@/domain/shared/date-format';
import { pluralPt } from '@/domain/shared/text-rules';
import {
  EVENT_ASSIGNABLE_ROLES,
  EVENT_ROLE_DESCRIPTIONS,
} from '@/domain/tenancy/event-role-rules';
import {
  invitableEventRoles,
  invitationConsequence,
} from '@/domain/communication/invitation-rules';
import { invitationRoleLabel } from '@/domain/communication/email-rules';
import { getAdminEvent } from '@/lib/admin/catalog-service';
import { listEventMemberRoles } from '@/lib/admin/event-role-service';
import { listInvitations } from '@/lib/communication/invitation-service';
import { loadDemandBoard } from '@/lib/events/demand-service';
import { EventMemberRolesPanel } from '@/components/admin/event-member-roles-panel';
import { InviteMemberForm } from '@/components/communication/invite-member-form';
import { InvitationActions } from '@/components/communication/invitation-actions';
import { InlineActionForm } from '@/components/admin/inline-action-form';
import {
  createTeamAction,
  deleteTeamAction,
  setTeamMembersAction,
} from '@/app/actions/demand-actions';
import { moveTeamOrderAction } from '@/app/actions/team-order-actions';
import { Badge, Card, PageHeader } from '@/components/ui';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';

export const metadata = { title: 'Equipes do evento' };
export const dynamic = 'force-dynamic';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  EQUIPES DO EVENTO (FASE 38)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE EQUIPE É ENTIDADE, E NÃO UM RÓTULO NO CARTÃO
 *  ─────────────────────────────────────────────────────────────────────────────
 *  "Como as equipes estão trabalhando" só tem resposta se a equipe EXISTIR: com um
 *  rótulo livre, "logística" numa demanda e "Logística" na outra seriam duas equipes,
 *  e o resumo mentiria. Aqui a equipe tem nome próprio, um LÍDER e membros — e é o
 *  líder que ganha o direito de distribuir trabalho dentro dela
 *  (`demand:assign:own-team`, com a posse conferida no serviço).
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  QUEM PODE ENTRAR
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Só vínculo `MEMBER` ATIVO da instituição. Participante de evento não é força de
 *  trabalho por acidente — e a lista de candidatos é a mesma da atribuição de
 *  demanda, porque duas definições de "quem trabalha aqui" divergiriam.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A ORDEM NA VITRINE (FASE 51 · dívida E63)
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A página pública ordenava as equipes por nome — o que dá conta do caso comum, mas
 *  não permite o "a presidência primeiro, depois a diretoria na ordem que eu decidir".
 *  Aqui ficam as setas que definem essa ordem, e elas são FORMULÁRIOS: funcionam sem
 *  JavaScript, como o resto das ações desta tela.
 *
 *  A lista é a MESMA que a vitrine mostra (a régua de `team-order-rules`), e não a
 *  ordem alfabética do banco: se as duas divergissem, "subir" moveria a equipe para
 *  um lugar que a página pública não mostra.
 *
 *  Quem já foi ordenado vem primeiro, do menor para o maior; quem nunca foi ordenado
 *  (zero = "sem opinião") fica depois, em ordem alfabética — assim a equipe nova não
 *  entra no meio da lista que o organizador montou.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export default async function EventTeamsPage({
  params,
}: {
  params: Promise<{ tenantSlug: string; eventId: string }>;
}) {
  const resolvedParams = await params;
  const eventId = requireUuidParam(resolvedParams, 'eventId');
  const { tenantSlug } = resolvedParams;

  const { tenantId, principal } = await requireEventPage({
    tenantSlug,
    eventId,
    permission: PERMISSIONS.DEMAND_READ,
  });

  const event = await getAdminEvent(tenantId, eventId);
  if (!event) notFound();

  const canConfigure =
    can(principal, PERMISSIONS.DEMAND_TEAM_MANAGE, { scope: 'EVENT', eventId }) ||
    can(principal, PERMISSIONS.DEMAND_TEAM_MANAGE, { scope: 'TENANT' });
  const canAssignEventRoles = can(principal, PERMISSIONS.TENANT_ROLE_ASSIGN, { scope: 'TENANT' });
  const canInviteMembers = can(principal, PERMISSIONS.TENANT_MEMBER_INVITE, { scope: 'TENANT' });

  const [result, eventMembers, eventInvitations] = await Promise.all([
    loadDemandBoard({ tenantId, eventId }),
    listEventMemberRoles({ tenantId, eventId }),
    canInviteMembers ? listInvitations({ tenantId, eventId, limit: 50 }) : Promise.resolve([]),
  ]);
  if (!result.ok) notFound();

  const { board } = result;
  const eventRoleOptions = EVENT_ASSIGNABLE_ROLES.map((role) => ({
    value: role,
    label: roleLabel(role),
    description: EVENT_ROLE_DESCRIPTIONS[role],
  }));
  const eventInvitableRoleOptions = invitableEventRoles().map((role) => ({
    value: role,
    label: invitationRoleLabel(role),
    consequence: invitationConsequence(role, event.title),
  }));

  return (
    <main className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        title="Equipes e acessos do evento"
        eyebrow={TENANT_NAV_GROUPS.operacao}
        icon={<Users className="size-6 text-primary" aria-hidden />}
        description={`${event.title} · gerencie papéis exclusivos deste evento e os grupos de trabalho das demandas.`}
        breadcrumbs={[
          { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
          { label: 'Administração', href: tenantPath(tenantSlug, '/administracao') },
          { label: 'Eventos', href: tenantPath(tenantSlug, '/administracao/eventos') },
          {
            label: 'Demandas do evento',
            href: tenantPath(tenantSlug, `/administracao/eventos/${eventId}/demandas`),
          },
          { label: 'Equipes do evento' },
        ]}
      />

      <EventMemberRolesPanel
        tenantSlug={tenantSlug}
        eventId={eventId}
        members={eventMembers.map((m) => ({
          userId: m.userId,
          name: m.name,
          email: m.email,
          tenantRoleLabels: m.tenantRoles.map((r) => roleLabel(r)),
          eventRoles: m.eventRoles,
        }))}
        options={eventRoleOptions}
        canAssign={canAssignEventRoles}
      />

      {canInviteMembers ? (
        <section className="space-y-4" data-testid="event-invitations-section">
          <header className="space-y-1">
            <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
              <MailPlus className="size-4 text-primary" aria-hidden />
              Convidar pessoa externa para este evento
            </h2>
            <p className="text-xs text-muted-foreground">
              Para voluntários, equipe de operação ou revisores que ainda não têm conta nesta
              instituição. No aceite, a pessoa recebe acesso <strong>restrito a este evento</strong>.
            </p>
          </header>

          <Card>
            <div className="p-5">
              <InviteMemberForm
                tenantSlug={tenantSlug}
                eventId={eventId}
                eventTitle={event.title}
                roles={eventInvitableRoleOptions}
              />
            </div>
          </Card>

          {eventInvitations.length > 0 ? (
            <Card className="overflow-hidden">
              <ul className="divide-y divide-border" data-testid="event-invitation-list">
                {eventInvitations.map((invitation) => (
                  <li
                    key={invitation.id}
                    data-invitation-id={invitation.id}
                    data-state={invitation.state}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="flex flex-wrap items-center gap-2 font-medium text-foreground">
                        <span>{invitation.email}</span>
                        <Badge tone="info" size="sm">
                          {invitation.roleLabel}
                        </Badge>
                        <Badge
                          tone={
                            invitation.state === 'ACCEPTED'
                              ? 'success'
                              : invitation.state === 'PENDING'
                                ? 'primary'
                                : 'neutral'
                          }
                          size="sm"
                        >
                          {invitation.stateLabel}
                        </Badge>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Válido até {formatDateTimePtBr(invitation.expiresAt)}
                        {invitation.invitedByName ? ` · convidado por ${invitation.invitedByName}` : ''}
                      </p>
                    </div>

                    {invitation.state === 'PENDING' ? (
                      <InvitationActions
                        tenantSlug={tenantSlug}
                        invitationId={invitation.id}
                        email={invitation.email}
                        canRevoke
                      />
                    ) : null}
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </section>
      ) : null}

      <section className="space-y-4">
        <header className="space-y-1">
          <h2 className="text-base font-semibold text-foreground">
            Grupos de trabalho (Demandas e vitrine)
          </h2>
          <p className="text-xs text-muted-foreground" data-testid="teams-public-note">
            Grupos organizam a execução das demandas (com um líder) e podem aparecer na página
            pública do evento no bloco <strong>Equipe do evento</strong>. Foto e contato só aparecem
            se a própria pessoa autorizar no{' '}
            {holdsPermission(principal, PERMISSIONS.PROFILE_MANAGE_OWN) ? (
              <Link href={tenantPath(tenantSlug, '/meu-perfil-publico')} className="underline">
                perfil público
              </Link>
            ) : (
              'perfil público'
            )}
            . As setas <strong>↑</strong> e <strong>↓</strong> definem a ordem na vitrine.
          </p>
        </header>

      {board.teams.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="teams-empty">
          Nenhuma equipe criada ainda. As demandas podem ser atribuídas a pessoas sem passar por
          equipe.
        </p>
      ) : (
        <ul className="space-y-4" data-testid="teams-list">
          {board.teams.map((team, index) => (
            <li key={team.id} className="rounded-lg border border-border bg-card p-4" data-testid={`team-${team.id}`}>
              <header className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-medium">{team.name}</h2>
                  <p className="text-xs text-muted-foreground">
                    {team.leadName ? (
                      <span className="inline-flex items-center gap-1">
                        <Crown className="size-3" aria-hidden />
                        líder: {team.leadName}
                      </span>
                    ) : (
                      'sem líder definido'
                    )}{' '}
                    · {pluralPt(team.openDemands, 'demanda', 'demandas')} em aberto ·{' '}
                    {team.displayOrder > 0 ? `${index + 1}º na vitrine` : 'sem ordem definida'}
                  </p>
                  {team.description ? (
                    <p className="mt-1 text-xs text-muted-foreground">{team.description}</p>
                  ) : null}
                </div>

                {/**
                 * As setas da ORDEM (FASE 51 · dívida E63). Ficam fora do bloco
                 * `canConfigure` de membros? Não: quem administra a equipe administra a
                 * ordem dela — é a MESMA permissão (`demand:team:manage`), e a barreira
                 * de verdade está na Server Action.
                 *
                 * Dois formulários, e não um com dois botões: o `InlineActionForm` envia
                 * `requestSubmit()` de UM formulário, e a direção viaja como campo oculto —
                 * é o mesmo desenho das colunas do quadro.
                 */}
                {canConfigure ? (
                  <div className="flex items-center gap-1">
                    <InlineActionForm
                      action={moveTeamOrderAction}
                      submitLabel="↑"
                      testId={`team-up-${team.id}`}
                      className="inline-flex"
                    >
                      <input type="hidden" name="tenantSlug" value={tenantSlug} />
                      <input type="hidden" name="eventId" value={eventId} />
                      <input type="hidden" name="teamId" value={team.id} />
                      <input type="hidden" name="direction" value="up" />
                    </InlineActionForm>

                    <InlineActionForm
                      action={moveTeamOrderAction}
                      submitLabel="↓"
                      testId={`team-down-${team.id}`}
                      className="inline-flex"
                    >
                      <input type="hidden" name="tenantSlug" value={tenantSlug} />
                      <input type="hidden" name="eventId" value={eventId} />
                      <input type="hidden" name="teamId" value={team.id} />
                      <input type="hidden" name="direction" value="down" />
                    </InlineActionForm>
                  </div>
                ) : null}
              </header>

              {canConfigure ? (
                <div className="mt-3 space-y-2">
                  <InlineActionForm
                    action={setTeamMembersAction}
                    submitLabel="Salvar equipe"
                    testId={`team-members-${team.id}`}
                    className="space-y-2"
                  >
                    <input type="hidden" name="tenantSlug" value={tenantSlug} />
                    <input type="hidden" name="eventId" value={eventId} />
                    <input type="hidden" name="teamId" value={team.id} />

                    <div className="grid gap-4 lg:grid-cols-[1fr_16rem]">
                      <fieldset className="space-y-2">
                        <legend className="text-xs font-medium text-muted-foreground">
                          Membros do grupo ({team.members.length} selecionado{team.members.length === 1 ? '' : 's'})
                        </legend>
                        <div
                          className="grid max-h-48 gap-1.5 overflow-y-auto rounded-lg border border-border bg-background/60 p-2.5 sm:grid-cols-2"
                          data-testid={`team-members-select-${team.id}`}
                        >
                          {board.people.map((person) => {
                            const isMember = team.members.some((m) => m.id === person.id);
                            return (
                              <label
                                key={person.id}
                                className="flex cursor-pointer items-center gap-2 rounded-md border border-border/70 bg-card px-2.5 py-1.5 text-xs text-foreground transition hover:bg-muted/40"
                              >
                                <input
                                  type="checkbox"
                                  name="memberIds"
                                  value={person.id}
                                  defaultChecked={isMember}
                                  className="size-3.5 accent-primary"
                                />
                                <span className="truncate">{person.name}</span>
                              </label>
                            );
                          })}
                        </div>
                      </fieldset>

                      <label className="space-y-1.5 text-xs">
                        <span className="block font-medium text-muted-foreground">Líder (um por grupo)</span>
                        <select
                          name="leadId"
                          defaultValue={team.leadId ?? ''}
                          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
                          data-testid={`team-lead-${team.id}`}
                        >
                          <option value="">sem líder</option>
                          {team.members.map((member) => (
                            <option key={member.id} value={member.id}>
                              {member.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  </InlineActionForm>

                  <InlineActionForm
                    action={deleteTeamAction}
                    submitLabel="Excluir equipe"
                    testId={`team-delete-${team.id}`}
                    variant="destructive"
                    confirm={{
                      title: `Excluir a equipe "${team.name}"?`,
                      description:
                        'A equipe só pode ser excluída sem demandas em aberto. As demandas já concluídas ficam sem equipe.',
                      confirmLabel: 'Excluir equipe',
                    }}
                  >
                    <input type="hidden" name="tenantSlug" value={tenantSlug} />
                    <input type="hidden" name="eventId" value={eventId} />
                    <input type="hidden" name="teamId" value={team.id} />
                  </InlineActionForm>
                </div>
              ) : (
                <p className="mt-2 text-xs text-muted-foreground">
                  {team.members.length > 0
                    ? team.members.map((member) => member.name).join(', ')
                    : 'sem membros'}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}

      {canConfigure ? (
        <details className="rounded-lg border border-border bg-card p-4" data-testid="team-create">
          <summary className="cursor-pointer text-sm font-medium">Nova equipe</summary>

          <InlineActionForm
            action={createTeamAction}
            submitLabel="Criar equipe"
            testId="team-create-form"
            variant="primary"
            className="mt-4 space-y-3"
          >
            <input type="hidden" name="tenantSlug" value={tenantSlug} />
            <input type="hidden" name="eventId" value={eventId} />

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs">
                <span className="block text-muted-foreground">Nome</span>
                <input
                  name="name"
                  required
                  maxLength={40}
                  className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
                  data-testid="team-name"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="block text-muted-foreground">Descrição</span>
                <input
                  name="description"
                  maxLength={300}
                  className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
                  data-testid="team-description"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="block text-muted-foreground">
                  Membros (equipe ativa da instituição)
                </span>
                <select
                  name="memberIds"
                  multiple
                  size={Math.min(Math.max(board.people.length, 3), 8)}
                  className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
                  data-testid="team-members"
                >
                  {board.people.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-xs">
                <span className="block text-muted-foreground">Líder</span>
                <select
                  name="leadId"
                  defaultValue=""
                  className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
                  data-testid="team-lead"
                >
                  <option value="">definir depois</option>
                  {board.people.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </InlineActionForm>
        </details>
      ) : null}
      </section>
    </main>
  );
}
