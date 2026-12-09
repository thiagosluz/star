'use server';

import { z } from 'zod';

import { guardAction } from '@/lib/auth/guard-action';
import { markNotificationsSeen } from '@/lib/communication/notification-feed-service';
import { PERMISSIONS } from '@/domain/rbac/permissions';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  O SINO (FASE 176 · FASE 190) — mutação de leitura via Server Action
 *
 *  A leitura do feed acontece por `GET /api/t/[tenantSlug]/notificacoes` com
 *  store compartilhado (`notification-bell-store.ts`). Esta action cuida apenas da
 *  mutação real (marcar como lido), com posse da sessão.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
const slugSchema = z.string().trim().min(1).max(63);

export async function markNotificationsSeenAction(
  tenantSlug: string,
): Promise<{ ok: true } | { ok: false; code: string; message: string }> {
  const slug = slugSchema.safeParse(tenantSlug);
  if (!slug.success) return { ok: false, code: 'INVALID_INPUT', message: 'Instituição inválida.' };

  const auth = await guardAction<{ ok: false; code: string; message: string }>({
    tenantSlug: slug.data,
    permission: PERMISSIONS.TENANT_READ,
    allowedScopes: ['TENANT', 'EVENT'],
  });
  if (!auth.ok) return auth.state;

  const result = await markNotificationsSeen({ tenantId: auth.tenantId, userId: auth.userId });

  return result.ok ? { ok: true } : result;
}
