import type { Prisma } from '@/generated/prisma/client';
import { withTenant } from '@/lib/db/tenant-client';
import { recordAudit } from '@/lib/admin/audit';
import {
  EVENT_MODULE_KEYS,
  readEventModules,
  type EventModulesConfig,
} from '@/domain/events/event-modules-rules';

export type SaveEventModulesResult =
  | { ok: true; modules: EventModulesConfig }
  | { ok: false; code: 'NOT_FOUND' | 'INTERNAL_ERROR'; message: string };

/**
 * Persiste `Event.settings.modules` preservando todas as demais chaves do JSON
 * (`registrationPolicy`, `registrationForm`, `certificatePolicy`, `api`, etc.)
 * e registra na trilha de auditoria.
 */
export async function saveEventModules(input: {
  tenantId: string;
  eventId: string;
  actorUserId: string;
  modules: EventModulesConfig;
}): Promise<SaveEventModulesResult> {
  const sanitized: EventModulesConfig = {
    scientific: Boolean(input.modules.scientific),
    sponsors: Boolean(input.modules.sponsors),
    finance: Boolean(input.modules.finance),
    speakers: Boolean(input.modules.speakers),
    demands: Boolean(input.modules.demands),
    raffles: Boolean(input.modules.raffles),
    survey: Boolean(input.modules.survey),
    api: Boolean(input.modules.api),
  };

  return withTenant(input.tenantId, async (tx) => {
    const existing = await tx.event.findFirst({
      where: { id: input.eventId, tenantId: input.tenantId, deletedAt: null },
      select: { id: true, settings: true },
    });

    if (!existing) {
      return { ok: false, code: 'NOT_FOUND', message: 'Evento não encontrado.' };
    }

    const beforeModules = readEventModules(existing.settings);
    const previousSettings =
      existing.settings && typeof existing.settings === 'object' && !Array.isArray(existing.settings)
        ? (existing.settings as Record<string, unknown>)
        : {};

    const nextSettings = {
      ...previousSettings,
      modules: sanitized,
    } as Prisma.InputJsonValue;

    await tx.event.update({
      where: { id: existing.id },
      data: { settings: nextSettings },
    });

    const changedKeys = EVENT_MODULE_KEYS.filter(
      (key) => beforeModules[key] !== sanitized[key],
    );

    if (changedKeys.length > 0) {
      await recordAudit(
        {
          tenantId: input.tenantId,
          userId: input.actorUserId,
          action: 'UPDATE',
          entityType: 'Event',
          entityId: existing.id,
          changes: {
            modules: { from: beforeModules, to: sanitized },
          },
        },
        tx,
      );
    }

    return { ok: true, modules: sanitized };
  });
}
