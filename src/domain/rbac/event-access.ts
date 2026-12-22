/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  EM QUAIS EVENTOS ESTA PESSOA PODE FAZER ISTO? (FASE 199 · ADR-714)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A PERGUNTA QUE `can()` NÃO RESPONDE
 *  ─────────────────────────────────────────────────────────────────────────────
 *  `can()` recebe um alvo e diz sim ou não. Uma LISTA de eventos não tem alvo: ela
 *  quer saber quais existem para a pessoa. Sem esta função a lista exigia escopo de
 *  instituição, e quem organizava UM evento não tinha como chegar até ele.
 *
 *  A resposta sai do próprio `can()`, evento por evento — vigência, revogação e
 *  situação do vínculo não ganham uma segunda implementação aqui.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { can, type Principal } from './authorization';
import type { Permission } from './permissions';

export type EventAccess = { all: true } | { all: false; eventIds: readonly string[] };

export function accessibleEvents(
  principal: Principal | null | undefined,
  permission: Permission,
  now: Date = new Date(),
): EventAccess {
  if (!principal) return { all: false, eventIds: [] };
  if (can(principal, permission, { scope: 'TENANT' }, undefined, now)) return { all: true };

  const candidates = new Set(
    principal.assignments.flatMap((assignment) =>
      assignment.scope === 'EVENT' && assignment.eventId ? [assignment.eventId] : [],
    ),
  );

  return {
    all: false,
    eventIds: [...candidates].filter((eventId) =>
      can(principal, permission, { scope: 'EVENT', eventId }, undefined, now),
    ),
  };
}

/** Os eventos em que a pessoa tem ALGUMA destas permissões — a lista de quem só cuida do financeiro também existe. */
export function accessibleEventsForAny(
  principal: Principal | null | undefined,
  permissions: readonly Permission[],
  now: Date = new Date(),
): EventAccess {
  const found = permissions.map((permission) => accessibleEvents(principal, permission, now));
  if (found.some((access) => access.all)) return { all: true };

  return {
    all: false,
    eventIds: [...new Set(found.flatMap((access) => (access.all ? [] : access.eventIds)))],
  };
}

/** O evento está entre os que a pessoa alcança com esta permissão? */
export function canInEvent(
  principal: Principal | null | undefined,
  permission: Permission,
  eventId: string,
): boolean {
  return can(principal, permission, { scope: 'EVENT', eventId });
}

/** A pessoa alcança ao menos um evento — é o que decide se o menu mostra o item. */
export function reachesAnyEvent(access: EventAccess): boolean {
  return access.all || access.eventIds.length > 0;
}

/** O recorte pronto para um `where` do Prisma: `undefined` quando vale para todos. */
export function eventIdFilter(access: EventAccess): { in: string[] } | undefined {
  return access.all ? undefined : { in: [...access.eventIds] };
}
