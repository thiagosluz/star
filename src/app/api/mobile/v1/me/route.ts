/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  API MOBILE v1 — `GET /api/mobile/v1/me` (FASE 164 · ADR-575)
 *
 *  Retorna o perfil autenticado (via `Authorization: Bearer <token>` ou sessão)
 *  junto das instituições ativas vinculadas e suas capacidades efetivas por papel
 *  (`canParticipate`, `canCheckin`, `isEventStaff`) para o app Flutter montar a
 *  navegação inicial do participante e/ou do monitor de credenciamento.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { isAssignmentActive } from '@/domain/rbac/authorization';
import { resolveMobileTenantCapabilities } from '@/domain/mobile/mobile-api-rules';
import { authenticateMobileRequest, mobileJsonOk } from '@/lib/auth/guard-mobile-api';
import { loadPrincipal } from '@/lib/auth/session';
import { adminPrisma } from '@/lib/db/admin-client';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const authResult = await authenticateMobileRequest(request);
  if (!authResult.ok) {
    return authResult.response;
  }

  const memberships = await adminPrisma.userTenantProfile.findMany({
    where: {
      userId: authResult.user.id,
      status: 'ACTIVE',
      deletedAt: null,
      tenant: { deletedAt: null, status: 'ACTIVE' },
    },
    orderBy: { tenant: { name: 'asc' } },
    select: {
      status: true,
      kind: true,
      tenant: {
        select: {
          id: true,
          slug: true,
          name: true,
          logoUrl: true,
        },
      },
    },
  });

  const tenants = await Promise.all(
    memberships.map(async (row) => {
      const principal = await loadPrincipal(authResult.user.id, row.tenant.id, row.status);
      const capabilities = resolveMobileTenantCapabilities(principal);
      const now = new Date();
      const roles = Array.from(
        new Set(
          principal.assignments
            .filter((assignment) => isAssignmentActive(assignment, now))
            .map((assignment) => assignment.role),
        ),
      );

      return {
        tenantId: row.tenant.id,
        slug: row.tenant.slug,
        name: row.tenant.name,
        logoUrl: row.tenant.logoUrl,
        membershipKind: row.kind,
        roles,
        capabilities,
      };
    }),
  );

  return mobileJsonOk({
    user: authResult.user,
    tenants,
  });
}
