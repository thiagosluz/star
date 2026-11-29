/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  APLICAÇÃO — Papéis por evento (RBAC escopo `EVENT`) (FASE 142 · ADR-541)
 *
 *  Permite conceder e revogar papéis restritos a UM evento específico (`STAFF`,
 *  `ORGANIZER`, `CHAIR`, `REVIEWER`, `FINANCE`) para membros ativos da instituição,
 *  sem tocar em papéis de escopo `TENANT` nem de outros eventos.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { withTenant } from '@/lib/db/tenant-client';
import { recordAudit } from '@/lib/admin/audit';
import {
  evaluateEventRoleChange,
  type EventAssignableRole,
} from '@/domain/tenancy/event-role-rules';

export interface EventMemberRoleView {
  readonly userId: string;
  readonly name: string;
  readonly email: string;
  readonly tenantRoles: readonly string[];
  readonly eventRoles: readonly EventAssignableRole[];
}

export async function listEventMemberRoles(input: {
  tenantId: string;
  eventId: string;
}): Promise<EventMemberRoleView[]> {
  return withTenant(input.tenantId, async (tx) => {
    const now = new Date();

    const [profiles, assignments] = await Promise.all([
      tx.userTenantProfile.findMany({
        where: {
          tenantId: input.tenantId,
          kind: 'MEMBER',
          status: 'ACTIVE',
          deletedAt: null,
        },
        orderBy: [{ user: { name: 'asc' } }],
        take: 300,
        select: {
          userId: true,
          user: { select: { name: true, email: true } },
        },
      }),
      tx.roleAssignment.findMany({
        where: {
          tenantId: input.tenantId,
          revokedAt: null,
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
          AND: [
            {
              OR: [
                { scope: 'TENANT' },
                { scope: 'EVENT', eventId: input.eventId },
              ],
            },
          ],
        },
        select: { userId: true, role: true, scope: true },
      }),
    ]);

    const tenantByUser = new Map<string, string[]>();
    const eventByUser = new Map<string, EventAssignableRole[]>();

    for (const a of assignments) {
      if (a.scope === 'TENANT') {
        const list = tenantByUser.get(a.userId) ?? [];
        list.push(a.role);
        tenantByUser.set(a.userId, list);
      } else if (a.scope === 'EVENT') {
        const list = eventByUser.get(a.userId) ?? [];
        list.push(a.role as EventAssignableRole);
        eventByUser.set(a.userId, list);
      }
    }

    return profiles.map((p) => ({
      userId: p.userId,
      name: p.user.name,
      email: p.user.email,
      tenantRoles: tenantByUser.get(p.userId) ?? [],
      eventRoles: eventByUser.get(p.userId) ?? [],
    }));
  });
}

export type UpdateEventRolesOutcome =
  | {
      ok: true;
      granted: EventAssignableRole[];
      revoked: EventAssignableRole[];
      unchanged: boolean;
    }
  | {
      ok: false;
      code: 'NOT_FOUND' | 'INVALID_ROLE';
      message: string;
    };

export async function updateEventMemberRoles(input: {
  tenantId: string;
  eventId: string;
  actorId: string;
  userId: string;
  roles: readonly string[];
}): Promise<UpdateEventRolesOutcome> {
  return withTenant(input.tenantId, async (tx) => {
    const now = new Date();

    const [event, profile] = await Promise.all([
      tx.event.findFirst({
        where: { id: input.eventId, tenantId: input.tenantId, deletedAt: null },
        select: { id: true, title: true },
      }),
      tx.userTenantProfile.findFirst({
        where: {
          tenantId: input.tenantId,
          userId: input.userId,
          kind: 'MEMBER',
          status: 'ACTIVE',
          deletedAt: null,
        },
        select: { id: true },
      }),
    ]);

    if (!event) {
      return { ok: false, code: 'NOT_FOUND', message: 'Evento não encontrado.' };
    }
    if (!profile) {
      return {
        ok: false,
        code: 'NOT_FOUND',
        message: 'A pessoa precisa ser membro ativo da equipe da instituição.',
      };
    }

    const currentAssignments = await tx.roleAssignment.findMany({
      where: {
        tenantId: input.tenantId,
        userId: input.userId,
        scope: 'EVENT',
        eventId: input.eventId,
        revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      select: { role: true },
    });

    const currentEventRoles = currentAssignments.map((a) => a.role);
    const diff = evaluateEventRoleChange({
      currentEventRoles,
      nextRoles: input.roles,
    });

    if (!diff.ok) {
      return diff;
    }

    if (diff.unchanged) {
      return { ok: true, granted: [], revoked: [], unchanged: true };
    }

    if (diff.revoke.length > 0) {
      await tx.roleAssignment.updateMany({
        where: {
          tenantId: input.tenantId,
          userId: input.userId,
          scope: 'EVENT',
          eventId: input.eventId,
          role: { in: diff.revoke },
          revokedAt: null,
        },
        data: { revokedAt: now },
      });
    }

    if (diff.grant.length > 0) {
      await tx.roleAssignment.createMany({
        data: diff.grant.map((role) => ({
          tenantId: input.tenantId,
          userId: input.userId,
          role,
          scope: 'EVENT' as const,
          eventId: input.eventId,
          grantedById: input.actorId,
          reason: 'Papel de evento concedido na tela de equipes do evento',
        })),
      });
    }

    const nextRoles = [
      ...currentEventRoles.filter((r) => !diff.revoke.includes(r as EventAssignableRole)),
      ...diff.grant,
    ];

    await recordAudit(
      {
        tenantId: input.tenantId,
        userId: input.actorId,
        action: 'PERMISSION_CHANGE',
        entityType: 'Event',
        entityId: input.eventId,
        changes: {
          eventRoles: {
            from: { targetUserId: input.userId, roles: currentEventRoles },
            to: { targetUserId: input.userId, roles: nextRoles },
          },
        },
      },
      tx,
    );

    return {
      ok: true,
      granted: diff.grant,
      revoked: diff.revoke,
      unchanged: false,
    };
  });
}
