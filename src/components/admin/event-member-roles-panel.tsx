'use client';

import { useActionState, useMemo, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { AlertCircle, Check, Loader2, Search, Shield, ShieldCheck, UserPlus, X } from 'lucide-react';

import { Badge, Button, Checkbox } from '@/components/ui';
import {
  updateEventMemberRolesAction,
  type MemberActionState,
} from '@/app/actions/member-actions';
import type { EventAssignableRole } from '@/domain/tenancy/event-role-rules';

export interface EventRoleOption {
  readonly value: EventAssignableRole;
  readonly label: string;
  readonly description: string;
}

export interface EventMemberRow {
  readonly userId: string;
  readonly name: string;
  readonly email: string;
  readonly tenantRoleLabels: readonly string[];
  readonly eventRoles: readonly EventAssignableRole[];
}

const INITIAL_STATE: MemberActionState = { ok: false };
const MAX_VISIBLE_CANDIDATES = 8;

function SaveButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" size="sm" disabled={pending} data-testid="event-roles-save">
      {pending ? (
        <Loader2 className="size-3.5 animate-spin" aria-hidden />
      ) : (
        <Check className="size-3.5" aria-hidden />
      )}
      {pending ? 'Salvando…' : 'Salvar papéis no evento'}
    </Button>
  );
}

function EventRoleEditorForm({
  tenantSlug,
  eventId,
  member,
  options,
}: {
  tenantSlug: string;
  eventId: string;
  member: EventMemberRow;
  options: readonly EventRoleOption[];
}) {
  const [selected, setSelected] = useState<readonly string[]>(member.eventRoles);
  const [prevRoles, setPrevRoles] = useState<readonly string[]>(member.eventRoles);
  const [state, formAction] = useActionState(updateEventMemberRolesAction, INITIAL_STATE);

  if (member.eventRoles !== prevRoles) {
    setPrevRoles(member.eventRoles);
    setSelected(member.eventRoles);
  }

  function toggle(role: string) {
    setSelected((prev) =>
      prev.includes(role) ? prev.filter((item) => item !== role) : [...prev, role],
    );
  }

  return (
    <form
      action={formAction}
      className="space-y-3 pt-3"
      data-testid={`event-member-roles-form-${member.userId}`}
    >
      <input type="hidden" name="tenantSlug" value={tenantSlug} />
      <input type="hidden" name="eventId" value={eventId} />
      <input type="hidden" name="userId" value={member.userId} />

      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((opt) => (
          <label
            key={opt.value}
            className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 text-xs transition ${
              selected.includes(opt.value)
                ? 'border-primary/40 bg-primary/5'
                : 'border-border bg-background hover:bg-muted/40'
            }`}
          >
            <Checkbox
              name="roles"
              value={opt.value}
              checked={selected.includes(opt.value)}
              onChange={() => toggle(opt.value)}
              data-testid={`event-role-${member.userId}-${opt.value}`}
            />
            <span className="space-y-0.5">
              <span className="block font-medium text-foreground">{opt.label}</span>
              <span className="block text-muted-foreground">{opt.description}</span>
            </span>
          </label>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <SaveButton />
        {selected.length === 0 ? (
          <span className="text-xs text-muted-foreground">
            Nenhum papel específico marcado — salvar remove acessos exclusivos deste evento.
          </span>
        ) : null}
      </div>

      {state.message ? (
        <p
          role={state.ok ? 'status' : 'alert'}
          data-testid={`event-role-feedback-${member.userId}`}
          className={`flex items-center gap-1.5 text-xs font-medium ${
            state.ok ? 'text-success-strong' : 'text-destructive'
          }`}
        >
          {state.ok ? (
            <ShieldCheck className="size-3.5 shrink-0" aria-hidden />
          ) : (
            <AlertCircle className="size-3.5 shrink-0" aria-hidden />
          )}
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

export function EventMemberRolesPanel({
  tenantSlug,
  eventId,
  members,
  options,
  canAssign,
}: {
  tenantSlug: string;
  eventId: string;
  members: readonly EventMemberRow[];
  options: readonly EventRoleOption[];
  canAssign: boolean;
}) {
  const [assignedQuery, setAssignedQuery] = useState('');
  const [candidateQuery, setCandidateQuery] = useState('');
  const [pickedUserId, setPickedUserId] = useState<string | null>(null);

  const optionLabel = useMemo(
    () => new Map(options.map((o) => [o.value, o.label])),
    [options],
  );

  const withEventRoles = useMemo(
    () => members.filter((m) => m.eventRoles.length > 0),
    [members],
  );

  const withoutEventRoles = useMemo(
    () => members.filter((m) => m.eventRoles.length === 0),
    [members],
  );

  const filteredAssigned = useMemo(() => {
    const q = assignedQuery.trim().toLowerCase();
    if (!q) return withEventRoles;
    return withEventRoles.filter(
      (m) => m.name.toLowerCase().includes(q) || m.email.toLowerCase().includes(q),
    );
  }, [withEventRoles, assignedQuery]);

  const filteredCandidates = useMemo(() => {
    const q = candidateQuery.trim().toLowerCase();
    if (!q) return withoutEventRoles;
    return withoutEventRoles.filter(
      (m) => m.name.toLowerCase().includes(q) || m.email.toLowerCase().includes(q),
    );
  }, [withoutEventRoles, candidateQuery]);

  const visibleCandidates = filteredCandidates.slice(0, MAX_VISIBLE_CANDIDATES);
  const pickedMember = withoutEventRoles.find((m) => m.userId === pickedUserId) ?? null;

  return (
    <section
      className="space-y-4 rounded-xl border border-border bg-card p-5 shadow-sm"
      data-testid="event-roles-section"
    >
      <header className="space-y-1">
        <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
          <Shield className="size-4 text-primary" aria-hidden />
          Acessos e papéis neste evento
        </h2>
        <p className="text-xs text-muted-foreground">
          Conceda papéis válidos <strong>somente para este evento</strong> (ex.: Equipe de operação
          para credenciamento ou Revisor(a) apenas deste congresso), sem liberar acesso aos demais
          eventos da instituição.
        </p>
      </header>

      {members.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Nenhum membro ativo encontrado na instituição. Convide pessoas em{' '}
          <strong>Administração → Equipe</strong> primeiro.
        </p>
      ) : (
        <div className="space-y-4">
          {withEventRoles.length > 0 ? (
            <div className="space-y-2.5">
              {withEventRoles.length > 6 ? (
                <div className="relative max-w-sm">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                    aria-hidden
                  />
                  <input
                    type="search"
                    value={assignedQuery}
                    onChange={(e) => setAssignedQuery(e.target.value)}
                    placeholder="Filtrar quem já tem papel neste evento…"
                    aria-label="Filtrar membros com papel neste evento"
                    className="w-full rounded-lg border border-border bg-background py-1.5 pl-8 pr-3 text-xs text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                </div>
              ) : null}

              <ul
                className="divide-y divide-border rounded-lg border border-border bg-background/50"
                data-testid="event-roles-assigned-list"
              >
                {filteredAssigned.map((member) => (
                  <li
                    key={member.userId}
                    className="space-y-2 p-3.5"
                    data-testid={`event-role-member-${member.userId}`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-0.5">
                        <p className="text-sm font-medium text-foreground">{member.name}</p>
                        <p className="text-xs text-muted-foreground">{member.email}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {member.eventRoles.map((r) => (
                          <Badge key={r} tone="info" size="sm">
                            {optionLabel.get(r) ?? r}
                          </Badge>
                        ))}
                      </div>
                    </div>

                    {canAssign ? (
                      <details className="rounded-md border border-border bg-card px-3 py-2">
                        <summary
                          className="cursor-pointer text-xs font-medium text-primary"
                          data-testid={`event-role-edit-${member.userId}`}
                        >
                          Alterar papéis neste evento
                        </summary>
                        <EventRoleEditorForm
                          tenantSlug={tenantSlug}
                          eventId={eventId}
                          member={member}
                          options={options}
                        />
                      </details>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="rounded-lg border border-dashed border-border bg-background/50 p-3.5 text-xs text-muted-foreground">
              Nenhuma pessoa tem papel exclusivo deste evento ainda. Quem já tem papel na
              instituição continua acessando normalmente.
            </p>
          )}

          {canAssign && withoutEventRoles.length > 0 ? (
            <details
              className="rounded-lg border border-border bg-background/50 p-4"
              data-testid="event-roles-grant-panel"
            >
              <summary className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-foreground">
                <UserPlus className="size-3.5 text-primary" aria-hidden />
                <span>
                  Conceder papel neste evento para outro membro ({withoutEventRoles.length} disponíve{withoutEventRoles.length === 1 ? 'l' : 'is'})
                </span>
              </summary>

              <div className="mt-3 space-y-3">
                {pickedMember ? (
                  <div className="rounded-lg border border-primary/40 bg-card p-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-2.5">
                      <div>
                        <p className="text-sm font-semibold text-foreground">{pickedMember.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {pickedMember.email}
                          {pickedMember.tenantRoleLabels.length > 0
                            ? ` · Na instituição: ${pickedMember.tenantRoleLabels.join(', ')}`
                            : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPickedUserId(null)}
                        className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
                      >
                        <X className="size-3" aria-hidden />
                        Trocar pessoa
                      </button>
                    </div>

                    <EventRoleEditorForm
                      key={pickedMember.userId}
                      tenantSlug={tenantSlug}
                      eventId={eventId}
                      member={pickedMember}
                      options={options}
                    />
                  </div>
                ) : (
                  <>
                    <div className="relative">
                      <Search
                        className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                        aria-hidden
                      />
                      <input
                        type="search"
                        value={candidateQuery}
                        onChange={(e) => setCandidateQuery(e.target.value)}
                        placeholder="Buscar membro da instituição por nome ou e-mail…"
                        aria-label="Buscar membro para conceder papel no evento"
                        data-testid="event-role-search"
                        className="w-full rounded-lg border border-border bg-card py-2 pl-9 pr-3 text-xs text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                      />
                    </div>

                    {filteredCandidates.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        Nenhum membro encontrado para “{candidateQuery}”.
                      </p>
                    ) : (
                      <>
                        <ul className="divide-y divide-border rounded-lg border border-border bg-card">
                          {visibleCandidates.map((member) => (
                            <li
                              key={member.userId}
                              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                            >
                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium text-foreground">
                                  {member.name}
                                </p>
                                <p className="truncate text-xs text-muted-foreground">
                                  {member.email}
                                  {member.tenantRoleLabels.length > 0
                                    ? ` · ${member.tenantRoleLabels.join(', ')}`
                                    : ''}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => setPickedUserId(member.userId)}
                                data-testid={`event-role-open-${member.userId}`}
                                className="shrink-0 rounded-lg border border-primary/30 bg-primary/5 px-2.5 py-1 text-xs font-medium text-primary transition hover:bg-primary/10"
                              >
                                Selecionar
                              </button>
                            </li>
                          ))}
                        </ul>

                        {filteredCandidates.length > MAX_VISIBLE_CANDIDATES ? (
                          <p className="text-xs text-muted-foreground">
                            Mostrando {MAX_VISIBLE_CANDIDATES} de {filteredCandidates.length} pessoas
                            — digite o nome ou e-mail acima para localizar rapidamente.
                          </p>
                        ) : null}
                      </>
                    )}
                  </>
                )}
              </div>
            </details>
          ) : !canAssign ? (
            <p className="text-xs text-muted-foreground">
              Apenas quem tem permissão de atribuir papéis (Proprietário) pode conceder ou revogar
              acessos específicos deste evento.
            </p>
          ) : null}
        </div>
      )}
    </section>
  );
}
