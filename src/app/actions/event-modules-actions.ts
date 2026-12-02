'use server';

import { revalidatePath } from 'next/cache';

import { guardAction } from '@/lib/auth/guard-action';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { isUuid } from '@/domain/validation/id-rules';
import { tenantPath } from '@/domain/tenancy/resolution';
import {
  EVENT_MODULE_KEYS,
  type EventModulesConfig,
} from '@/domain/events/event-modules-rules';
import { saveEventModules } from '@/lib/events/event-modules-service';

export type EventModulesActionState =
  | { ok: true; message: string; modules: EventModulesConfig }
  | { ok: false; code?: string; message: string };

export async function saveEventModulesAction(
  _prev: EventModulesActionState | null,
  formData: FormData,
): Promise<EventModulesActionState> {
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
      message: auth.state.message ?? 'Sem permissão para alterar os módulos do evento.',
    };
  }

  const modules = {} as EventModulesConfig;
  for (const key of EVENT_MODULE_KEYS) {
    modules[key] = formData.get(`module_${key}`) === 'true';
  }

  const result = await saveEventModules({
    tenantId: auth.tenantId,
    eventId,
    actorUserId: auth.userId,
    modules,
  });

  if (!result.ok) {
    return { ok: false, code: result.code, message: result.message };
  }

  revalidatePath(tenantPath(tenantSlug, `/administracao/eventos/${eventId}`));
  revalidatePath(tenantPath(tenantSlug, `/administracao/eventos/${eventId}/dados`));

  return {
    ok: true,
    message: 'Módulos do evento atualizados. O painel da raiz já reflete sua escolha.',
    modules: result.modules,
  };
}
