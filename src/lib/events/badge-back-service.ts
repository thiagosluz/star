import type { Prisma } from '@/generated/prisma/client';
import { withTenant } from '@/lib/db/tenant-client';
import { recordAudit } from '@/lib/admin/audit';
import {
  readEventBadgeBack,
  sanitizeBadgeBackInput,
  type BadgeBackConfig,
} from '@/domain/events/badge-back-rules';

export type SaveEventBadgeBackResult =
  | { ok: true; badgeBack: BadgeBackConfig }
  | { ok: false; code: 'NOT_FOUND' | 'INTERNAL_ERROR'; message: string };

/**
 * Persiste `Event.settings.badgeBack` preservando todas as demais chaves do JSON
 * (`modules`, `registrationPolicy`, `certificatePolicy`, `api`, etc.) e grava
 * trilha de auditoria `UPDATE`.
 */
export async function saveEventBadgeBack(input: {
  tenantId: string;
  eventId: string;
  actorUserId: string;
  config: Partial<Record<keyof BadgeBackConfig, unknown>>;
}): Promise<SaveEventBadgeBackResult> {
  const sanitized = sanitizeBadgeBackInput(input.config);

  return withTenant(input.tenantId, async (tx) => {
    const existing = await tx.event.findFirst({
      where: { id: input.eventId, tenantId: input.tenantId, deletedAt: null },
      select: { id: true, settings: true },
    });

    if (!existing) {
      return { ok: false, code: 'NOT_FOUND', message: 'Evento não encontrado.' };
    }

    const before = readEventBadgeBack(existing.settings);
    const previousSettings =
      existing.settings && typeof existing.settings === 'object' && !Array.isArray(existing.settings)
        ? (existing.settings as Record<string, unknown>)
        : {};

    const nextSettings = {
      ...previousSettings,
      badgeBack: sanitized,
    } as unknown as Prisma.InputJsonValue;

    await tx.event.update({
      where: { id: existing.id },
      data: { settings: nextSettings },
    });

    await recordAudit(
      {
        tenantId: input.tenantId,
        userId: input.actorUserId,
        action: 'UPDATE',
        entityType: 'Event',
        entityId: existing.id,
        changes: {
          badgeBack: { from: before, to: sanitized },
        },
      },
      tx,
    );

    return { ok: true, badgeBack: sanitized };
  });
}
