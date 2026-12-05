'use server';

import { guardAction, type ActionGuardState } from '@/lib/auth/guard-action';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { isUuid } from '@/domain/validation/id-rules';
import { applyGamificationPack } from '@/lib/gamification/gamification-pack-service';
import { revalidateTenantArea, TENANT_CACHE_AREAS } from '@/lib/cache/revalidate-area';

/**
 * Aplica um pacote pronto (FASE 179 · ADR-632). O pacote cria missões E cartas,
 * então exige as DUAS permissões — quem só gere missões não ganha, por este
 * atalho, o poder de criar cartas que não poderia criar pela tela delas.
 */
export async function applyGamificationPackAction(
  _prev: ActionGuardState | null,
  formData: FormData,
): Promise<ActionGuardState> {
  const tenantSlug = String(formData.get('tenantSlug') ?? '').trim();
  const missions = await guardAction({ tenantSlug, permission: PERMISSIONS.TASK_MANAGE });
  if (!missions.ok) return missions.state;
  const cards = await guardAction({ tenantSlug, permission: PERMISSIONS.CARD_TEMPLATE_MANAGE });
  if (!cards.ok) return cards.state;

  const rawEvent = String(formData.get('eventId') ?? '').trim();
  if (rawEvent !== '' && !isUuid(rawEvent)) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Evento inválido.' };
  }

  const result = await applyGamificationPack({
    tenantId: missions.tenantId,
    actorId: missions.userId,
    packId: String(formData.get('packId') ?? ''),
    eventId: rawEvent === '' ? null : rawEvent,
  });

  revalidateTenantArea(tenantSlug, TENANT_CACHE_AREAS.missoes);
  revalidateTenantArea(tenantSlug, TENANT_CACHE_AREAS.cartas);

  return result.ok ? { ok: true, message: result.message } : { ok: false, code: result.code, message: result.message };
}
