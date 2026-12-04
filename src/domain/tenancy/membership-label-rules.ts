/**
 * O vínculo em palavras (FASE 173 · ADR-608)
 *
 * O menu mostrava "OWNER · PROFESSIONAL": os nomes do banco. Os rótulos já existiam
 * (`ROLE_LABELS`, `TENANT_PLAN_LABELS`); faltava a tela usá-los. Papel desconhecido sai como
 * veio, para não sumir.
 */
import { TENANT_PLAN_LABELS, type TenantPlan } from '@/domain/platform/platform-rules';
import { roleLabel } from '@/domain/rbac/permissions';

export function rolesLabel(roles: readonly string[], empty = 'Sem papel'): string {
  return roles.length > 0 ? [...new Set(roles)].map(roleLabel).join(', ') : empty;
}

export function planLabel(plan: string): string {
  const label = TENANT_PLAN_LABELS[plan as TenantPlan];
  return label ? `Plano ${label.toLowerCase()}` : plan;
}

export function membershipDetail(input: { roles: readonly string[]; plan?: string | null }): string {
  const roles = rolesLabel(input.roles);
  return input.plan ? `${roles} · ${planLabel(input.plan)}` : roles;
}
