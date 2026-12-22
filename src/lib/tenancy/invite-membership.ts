import {
  inviteMembershipDecision,
  type InviteMembershipDecision,
} from '@/domain/tenancy/invite-membership-rules';
import type { TxClient } from '@/lib/db/tenant-client';

/**
 * Aplica o vínculo no aceite de convite, na MESMA transação que consome o convite
 * (F198 · ADR-711): recusar depois de consumir deixaria a pessoa sem convite e sem acesso.
 */
export async function applyInviteMembership(
  tx: TxClient,
  input: {
    tenantId: string;
    userId: string;
    inviteIssuedAt: Date | null;
    invitedById?: string | null;
    now: Date;
  },
): Promise<InviteMembershipDecision> {
  const where = { tenantId_userId: { tenantId: input.tenantId, userId: input.userId } };
  const membership = await tx.userTenantProfile.findUnique({
    where,
    select: { kind: true, status: true, deletedAt: true },
  });
  const decision = inviteMembershipDecision({ membership, inviteIssuedAt: input.inviteIssuedAt });

  if (decision.action === 'CREATE') {
    await tx.userTenantProfile.upsert({
      where,
      create: {
        tenantId: input.tenantId,
        userId: input.userId,
        status: 'ACTIVE',
        kind: 'PARTICIPANT',
        joinedAt: input.now,
        ...(input.invitedById ? { invitedAt: input.now, invitedById: input.invitedById } : {}),
      },
      // Dois cliques no mesmo convite: o segundo encontra o vínculo que o primeiro criou.
      update: {},
      select: { id: true },
    });
  } else if (decision.action === 'ACTIVATE') {
    await tx.userTenantProfile.update({
      where,
      data: { status: 'ACTIVE', kind: decision.kind, deletedAt: null, joinedAt: input.now },
      select: { id: true },
    });
  }

  return decision;
}
