/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Papéis por evento (RBAC escopo `EVENT`) (FASE 142 · ADR-541)
 *
 *  Regras puras (sem Prisma nem Next) que governam a concessão e revogação de
 *  papéis restritos a UM evento específico (ex.: Equipe de operação / STAFF
 *  trabalhando só em um congresso, sem acesso aos demais eventos da instituição).
 * ═══════════════════════════════════════════════════════════════════════════════
 */

export const EVENT_ASSIGNABLE_ROLES = [
  'STAFF',
  'ORGANIZER',
  'CHAIR',
  'REVIEWER',
  'FINANCE',
] as const;

export type EventAssignableRole = (typeof EVENT_ASSIGNABLE_ROLES)[number];

const ASSIGNABLE_SET = new Set<string>(EVENT_ASSIGNABLE_ROLES);

export const EVENT_ROLE_DESCRIPTIONS: Record<EventAssignableRole, string> = {
  STAFF: 'Credenciamento, emissão de crachás e confirmações de vaga neste evento.',
  ORGANIZER: 'Programação, salas, inscrições, demandas e operação geral deste evento.',
  CHAIR: 'Comitê científico, distribuição de revisores e decisões de submissões deste evento.',
  REVIEWER: 'Avaliação por pares de submissões atribuídas neste evento.',
  FINANCE: 'Lançamentos, fontes de recurso e relatórios financeiros deste evento.',
};

export function isEventAssignableRole(value: string): value is EventAssignableRole {
  return ASSIGNABLE_SET.has(value);
}

export type EventRoleChangeResult =
  | {
      ok: true;
      grant: EventAssignableRole[];
      revoke: EventAssignableRole[];
      unchanged: boolean;
    }
  | {
      ok: false;
      code: 'INVALID_ROLE';
      message: string;
    };

/**
 * Calcula o diff de papéis de um usuário dentro de UM evento específico.
 *
 * Diferente dos papéis da instituição (que exigem ao menos um papel ou rebaixamento),
 * zerar todos os papéis de um evento (`nextRoles = []`) é válido: significa apenas
 * encerrar o acesso específico daquela pessoa àquele evento.
 */
export function evaluateEventRoleChange(input: {
  currentEventRoles: readonly string[];
  nextRoles: readonly string[];
}): EventRoleChangeResult {
  const invalid = input.nextRoles.filter((role) => !isEventAssignableRole(role));
  if (invalid.length > 0) {
    return {
      ok: false,
      code: 'INVALID_ROLE',
      message: `Papel não permitido no escopo de evento: ${invalid.join(', ')}.`,
    };
  }

  const currentSet = new Set<EventAssignableRole>(
    input.currentEventRoles.filter(isEventAssignableRole),
  );
  const nextSet = new Set<EventAssignableRole>(
    input.nextRoles.filter(isEventAssignableRole),
  );

  const grant: EventAssignableRole[] = [];
  const revoke: EventAssignableRole[] = [];

  for (const role of EVENT_ASSIGNABLE_ROLES) {
    if (nextSet.has(role) && !currentSet.has(role)) {
      grant.push(role);
    } else if (currentSet.has(role) && !nextSet.has(role)) {
      revoke.push(role);
    }
  }

  return {
    ok: true,
    grant,
    revoke,
    unchanged: grant.length === 0 && revoke.length === 0,
  };
}
