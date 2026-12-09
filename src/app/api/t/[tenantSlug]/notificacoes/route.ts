/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  API — Feed de notificações do sino via GET (FASE 190)
 *
 *  Substitui `loadNotificationFeedAction` (Server Action `POST` que duplicava
 *  leitura e disputava fila com mutações reais no cliente). Mantém exatamente a
 *  mesma guarda de sessão → instituição → vínculo → permissão.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { NextResponse } from 'next/server';

import { guardAction, type GuardFailureReason } from '@/lib/auth/guard-action';
import { readNotificationFeed } from '@/lib/communication/notification-feed-service';
import { can } from '@/domain/rbac/authorization';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { isValidSlug, tenantPath } from '@/domain/tenancy/resolution';

export const dynamic = 'force-dynamic';

function failureStatus(reason: GuardFailureReason): number {
  switch (reason) {
    case 'NOT_AUTHENTICATED':
      return 401;
    case 'TENANT_NOT_FOUND':
      return 404;
    default:
      return 403;
  }
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ tenantSlug: string }> },
) {
  const { tenantSlug } = await params;

  if (!isValidSlug(tenantSlug)) {
    return NextResponse.json(
      { ok: false, code: 'INVALID_INPUT', message: 'Instituição inválida.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const auth = await guardAction({
    tenantSlug,
    permission: PERMISSIONS.TENANT_READ,
    allowedScopes: ['TENANT', 'EVENT'],
  });

  if (!auth.ok) {
    return NextResponse.json(
      auth.state,
      { status: failureStatus(auth.reason), headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const feed = await readNotificationFeed({
    tenantId: auth.tenantId,
    userId: auth.userId,
    includeTeamReplies: can(auth.principal, PERMISSIONS.PARTICIPANT_MESSAGE, { scope: 'TENANT' }),
  });

  if (!feed.ok) {
    return NextResponse.json(
      feed,
      { status: 500, headers: { 'Cache-Control': 'private, no-store' } },
    );
  }

  return NextResponse.json(
    {
      ok: true,
      newCount: feed.newCount,
      items: feed.items.map((item) => ({
        id: item.id,
        kind: item.kind,
        title: item.title,
        detail: item.detail,
        href: tenantPath(tenantSlug, item.path),
        at: item.at.toISOString(),
        isNew: item.isNew,
      })),
    },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}
