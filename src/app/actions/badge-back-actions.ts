'use server';

import { revalidatePath } from 'next/cache';

import { guardAction } from '@/lib/auth/guard-action';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { isUuid } from '@/domain/validation/id-rules';
import { tenantPath } from '@/domain/tenancy/resolution';
import type { BadgeBackConfig } from '@/domain/events/badge-back-rules';
import { saveEventBadgeBack } from '@/lib/events/badge-back-service';

export type EventBadgeBackActionState =
  | { ok: true; message: string; badgeBack: BadgeBackConfig }
  | { ok: false; code?: string; message: string };

export async function saveEventBadgeBackAction(
  _prev: EventBadgeBackActionState | null,
  formData: FormData,
): Promise<EventBadgeBackActionState> {
  const tenantSlug = String(formData.get('tenantSlug') ?? '').trim();
  const eventId = String(formData.get('eventId') ?? '').trim();

  if (!tenantSlug || !isUuid(eventId)) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Identificador de evento inválido.' };
  }

  const auth = await guardAction({
    tenantSlug,
    permission: PERMISSIONS.EVENT_UPDATE,
    allowedScopes: ['TENANT', 'EVENT'],
    eventId,
  });

  if (!auth.ok) {
    return {
      ok: false,
      code: auth.state.code ?? 'FORBIDDEN',
      message: auth.state.message ?? 'Sem permissão para personalizar o verso do crachá.',
    };
  }

  const result = await saveEventBadgeBack({
    tenantId: auth.tenantId,
    eventId,
    actorUserId: auth.userId,
    config: {
      enabled: formData.get('enabled') === 'true',
      style: String(formData.get('style') ?? 'THEME_GRADIENT'),
      foilEffect: formData.get('foilEffect') === 'true',
      backgroundImageUrl: String(formData.get('backgroundImageUrl') ?? ''),
      headline: String(formData.get('headline') ?? ''),
      wifiNetwork: String(formData.get('wifiNetwork') ?? ''),
      wifiPassword: String(formData.get('wifiPassword') ?? ''),
      infoNote: String(formData.get('infoNote') ?? ''),
      sponsorLabel: String(formData.get('sponsorLabel') ?? ''),
      sponsorLogoUrl: String(formData.get('sponsorLogoUrl') ?? ''),
    },
  });

  if (!result.ok) {
    return { ok: false, code: result.code, message: result.message };
  }

  revalidatePath(tenantPath(tenantSlug, `/administracao/eventos/${eventId}/cracha-verso`));
  revalidatePath(tenantPath(tenantSlug, '/meu-cracha'));

  return {
    ok: true,
    message: result.badgeBack.enabled
      ? 'Verso do crachá virtual salvo e ativado para os participantes.'
      : 'Verso do crachá virtual salvo (desativado — apenas a frente será exibida).',
    badgeBack: result.badgeBack,
  };
}
