'use server';

import { z } from 'zod';

import { guardAction } from '@/lib/auth/guard-action';
import { markNotificationsSeen, readNotificationFeed } from '@/lib/communication/notification-feed-service';
import { can } from '@/domain/rbac/authorization';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import type { NotificationFeedPayload } from '@/domain/communication/notification-bell-rules';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  O SINO (FASE 176) — duas portas, a mesma guarda da caixa de entrada
 *
 *  `registration:read:own` é o mínimo que todo vínculo tem (participante, equipe,
 *  palestrante): é a permissão de `/minhas-mensagens`, e o sino mostra fatos da
 *  MESMA pessoa. A posse vem da sessão — a action não recebe `userId`.
 *
 *  Por que Server Action e não rota GET: o sino é lido pelo cliente (para não pôr
 *  quatro consultas em cada navegação do layout), e a action já traz a guarda de
 *  sessão → instituição → vínculo → permissão que uma rota teria de repetir.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
const slugSchema = z.string().trim().min(1).max(63);

export type NotificationFeedState =
  | ({ ok: true } & NotificationFeedPayload)
  | { ok: false; code: string; message: string };

export async function loadNotificationFeedAction(tenantSlug: string): Promise<NotificationFeedState> {
  const slug = slugSchema.safeParse(tenantSlug);
  if (!slug.success) return { ok: false, code: 'INVALID_INPUT', message: 'Instituição inválida.' };

  const auth = await guardAction<{ ok: false; code: string; message: string }>({
    tenantSlug: slug.data,
    permission: PERMISSIONS.REGISTRATION_READ_OWN,
  });
  if (!auth.ok) return auth.state;

  const feed = await readNotificationFeed({
    tenantId: auth.tenantId,
    userId: auth.userId,
    includeTeamReplies: can(auth.principal, PERMISSIONS.PARTICIPANT_MESSAGE, { scope: 'TENANT' }),
  });
  if (!feed.ok) return feed;

  return {
    ok: true,
    newCount: feed.newCount,
    items: feed.items.map((item) => ({
      id: item.id,
      kind: item.kind,
      title: item.title,
      detail: item.detail,
      href: tenantPath(slug.data, item.path),
      at: item.at.toISOString(),
      isNew: item.isNew,
    })),
  };
}

export async function markNotificationsSeenAction(
  tenantSlug: string,
): Promise<{ ok: true } | { ok: false; code: string; message: string }> {
  const slug = slugSchema.safeParse(tenantSlug);
  if (!slug.success) return { ok: false, code: 'INVALID_INPUT', message: 'Instituição inválida.' };

  const auth = await guardAction<{ ok: false; code: string; message: string }>({
    tenantSlug: slug.data,
    permission: PERMISSIONS.REGISTRATION_READ_OWN,
  });
  if (!auth.ok) return auth.state;

  const result = await markNotificationsSeen({ tenantId: auth.tenantId, userId: auth.userId });

  return result.ok ? { ok: true } : result;
}
