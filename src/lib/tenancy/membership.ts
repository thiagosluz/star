/**
 * Vínculo de uma pessoa com UMA instituição (FASE 169 · ADR-594).
 *
 * A pergunta já nasce com a instituição conhecida, então ela cabe sob a RLS: é a leitura
 * que todo guarda faz, e cada cópia dela era um arquivo a mais com a conexão que
 * atravessa instituições.
 */
import { withTenant } from '@/lib/db/tenant-client';

/** Inclui o vínculo REMOVIDO: quem foi removido não pode parecer quem nunca entrou. */
export function readMembership(tenantId: string, userId: string) {
  return withTenant(tenantId, (tx) =>
    tx.userTenantProfile.findUnique({
      where: { tenantId_userId: { tenantId, userId } },
      select: { status: true, deletedAt: true },
    }),
  );
}

/** Só o vínculo que ainda existe. */
export async function readLiveMembership(tenantId: string, userId: string) {
  const membership = await readMembership(tenantId, userId);
  return membership && membership.deletedAt === null ? membership : null;
}
