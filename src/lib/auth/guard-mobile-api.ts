/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  APLICAÇÃO — Guarda REST Multi-Tenant da API Mobile v1 (FASE 164 · ADR-575)
 *
 *  Ordem contratual de segurança:
 *    1. Autenticação (`Authorization: Bearer <token>` via Better Auth ou cookie) -> 401
 *    2. Resolução da instituição (`tenantSlug`) e status `ACTIVE`                -> 404 / 403
 *    3. Vínculo ativo do usuário com a instituição                             -> 403
 *    4. Concessões RBAC carregadas sob RLS (`loadPrincipal`) + `can()`         -> 403
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { NextResponse } from 'next/server';

import {
  APP_UPDATE_REQUIRED_MESSAGE,
  MOBILE_API_VERSION,
  MOBILE_APP_BUILD_HEADER,
  buildMobileErrorEnvelope,
  evaluateMobileAppBuild,
  buildMobileSuccessEnvelope,
  httpStatusForMobileError,
  type MobileApiErrorCode,
} from '@/domain/mobile/mobile-api-rules';
import { can, type Principal } from '@/domain/rbac/authorization';
import type { ActionPermission } from '@/lib/auth/guard-action';
import { auth } from '@/lib/auth/auth';
import { loadPrincipal } from '@/lib/auth/session';
import { adminPrisma } from '@/lib/db/admin-client';
import { readLiveMembership } from '@/lib/tenancy/membership';

export interface MobileAuthenticatedUser {
  id: string;
  name: string;
  email: string;
  image: string | null;
  emailVerified: boolean;
}

export type MobileAuthResult =
  | { ok: true; user: MobileAuthenticatedUser; sessionId: string }
  | { ok: false; response: NextResponse };

export type MobileTenantGuardResult =
  | {
      ok: true;
      user: MobileAuthenticatedUser;
      tenantId: string;
      tenantSlug: string;
      tenantName: string;
      principal: Principal;
    }
  | { ok: false; response: NextResponse };

function mobileHeaders(): Record<string, string> {
  return {
    'Cache-Control': 'no-store',
    'X-Koveno-Mobile-Api': MOBILE_API_VERSION,
  };
}

export function mobileJsonOk<T>(data: T, status = 200): NextResponse {
  return NextResponse.json(buildMobileSuccessEnvelope(data), {
    status,
    headers: mobileHeaders(),
  });
}

export function mobileJsonError(
  code: MobileApiErrorCode,
  message: string,
  details?: readonly string[],
): NextResponse {
  return NextResponse.json(buildMobileErrorEnvelope(code, message, details), {
    status: httpStatusForMobileError(code),
    headers: mobileHeaders(),
  });
}

/**
 * Autentica uma requisição REST mobile via `Authorization: Bearer <token>`
 * (habilitado pelo plugin `bearer()` no Better Auth) ou cookie de sessão.
 */
export async function authenticateMobileRequest(request: Request): Promise<MobileAuthResult> {
  const appBuild = evaluateMobileAppBuild(
    request.headers.get(MOBILE_APP_BUILD_HEADER),
    process.env.MOBILE_MIN_APP_BUILD,
  );
  if (!appBuild.ok) {
    return {
      ok: false,
      response: mobileJsonError('APP_UPDATE_REQUIRED', APP_UPDATE_REQUIRED_MESSAGE),
    };
  }

  const session = await auth.api.getSession({
    headers: request.headers,
    // Aparelho revogado para na hora: a sessão vem do banco (FASE 169).
    query: { disableCookieCache: true },
  });
  if (!session?.user || !session.session) {
    return {
      ok: false,
      response: mobileJsonError('UNAUTHORIZED', 'Autenticação necessária. Faça login novamente.'),
    };
  }

  return {
    ok: true,
    user: {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      image: session.user.image ?? null,
      emailVerified: session.user.emailVerified ?? false,
    },
    sessionId: session.session.id,
  };
}

/**
 * Autoriza uma rota REST da API Mobile v1 dentro do escopo de uma instituição.
 */
export async function guardMobileTenantRoute(input: {
  request: Request;
  tenantSlug: string;
  permission?: ActionPermission;
  allowedScopes?: readonly ('TENANT' | 'EVENT' | 'ACTIVITY' | 'PLATFORM')[];
  eventId?: string | null;
}): Promise<MobileTenantGuardResult> {
  const authResult = await authenticateMobileRequest(input.request);
  if (!authResult.ok) return authResult;

  const tenant = await adminPrisma.tenant.findUnique({
    where: { slug: input.tenantSlug },
    select: { id: true, slug: true, name: true, status: true, deletedAt: true },
  });

  if (!tenant || tenant.deletedAt) {
    return {
      ok: false,
      response: mobileJsonError('NOT_FOUND', 'Instituição não encontrada.'),
    };
  }

  if (tenant.status !== 'ACTIVE') {
    return {
      ok: false,
      response: mobileJsonError('FORBIDDEN', 'Esta instituição não está ativa para acesso móvel.'),
    };
  }

  const membership = await readLiveMembership(tenant.id, authResult.user.id);

  if (!membership || membership.status !== 'ACTIVE') {
    return {
      ok: false,
      response: mobileJsonError('FORBIDDEN', 'Você não tem vínculo ativo com esta instituição.'),
    };
  }

  const principal = await loadPrincipal(authResult.user.id, tenant.id, membership.status);

  if (input.permission) {
    const scopes = input.allowedScopes ?? ['TENANT'];
    const ownership = input.permission.endsWith(':own')
      ? { ownerId: authResult.user.id }
      : undefined;

    const authorized = scopes.some((scope) =>
      scope === 'EVENT'
        ? can(
            principal,
            input.permission!,
            { scope: 'EVENT', eventId: input.eventId ?? undefined },
            ownership,
          )
        : can(principal, input.permission!, { scope }, ownership),
    );

    if (!authorized) {
      return {
        ok: false,
        response: mobileJsonError('FORBIDDEN', `Permissão negada: ${input.permission}.`),
      };
    }
  }

  return {
    ok: true,
    user: authResult.user,
    tenantId: tenant.id,
    tenantSlug: tenant.slug,
    tenantName: tenant.name,
    principal,
  };
}
