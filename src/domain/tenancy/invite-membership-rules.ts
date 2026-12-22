/**
 * O que o aceite de um convite de PALESTRANTE ou PATROCINADOR pode fazer com o vínculo
 * da pessoa (FASE 198 · ADR-711).
 *
 * Os dois aceites gravavam `status = ACTIVE` sem olhar o estado anterior: um link antigo
 * devolvia o acesso a quem a instituição tinha suspendido ou removido — e o removido da
 * equipe voltava como `MEMBER`, sem passar pela quota do plano.
 *
 * O convite de EQUIPE não usa esta regra: readmitir é justamente o que ele faz.
 */
import type { MembershipKind } from '@/domain/tenancy/membership-rules';
import { INVITE_TTL_DAYS } from '@/domain/tenancy/invite-token-rules';

export interface InviteMembershipState {
  kind: MembershipKind;
  status: string;
  /** Data da remoção, quando houve. */
  deletedAt: Date | null;
}

export type InviteMembershipDecision =
  | { action: 'CREATE' }
  | { action: 'KEEP' }
  | { action: 'ACTIVATE'; kind: MembershipKind }
  | { action: 'REFUSE'; message: string };

export const INVITE_SUSPENDED_MESSAGE =
  'Seu acesso a esta instituição está bloqueado. Fale com a organização do evento.';
export const INVITE_BEFORE_REMOVAL_MESSAGE =
  'Seu acesso a esta instituição foi retirado depois deste convite. Peça um convite novo à organização.';

export function inviteMembershipDecision(input: {
  membership: InviteMembershipState | null;
  /** Quando o convite foi emitido; sem a data, ele não prova que veio depois da remoção. */
  inviteIssuedAt: Date | null;
}): InviteMembershipDecision {
  const { membership, inviteIssuedAt } = input;
  if (!membership) return { action: 'CREATE' };

  if (membership.status === 'SUSPENDED') {
    return { action: 'REFUSE', message: INVITE_SUSPENDED_MESSAGE };
  }

  if (membership.status === 'REMOVED' || membership.deletedAt) {
    const readmitted =
      inviteIssuedAt !== null &&
      membership.deletedAt !== null &&
      inviteIssuedAt.getTime() > membership.deletedAt.getTime();
    /** Volta como `PARTICIPANT`: a vaga na equipe foi liberada e só o convite de equipe a devolve. */
    return readmitted
      ? { action: 'ACTIVATE', kind: 'PARTICIPANT' }
      : { action: 'REFUSE', message: INVITE_BEFORE_REMOVAL_MESSAGE };
  }

  if (membership.status === 'ACTIVE') return { action: 'KEEP' };
  return { action: 'ACTIVATE', kind: membership.kind };
}

/** A emissão sai da validade: todo convite nasce com o mesmo prazo (`inviteExpiryFrom`). */
export function inviteIssuedAtFrom(expiresAt: Date | null): Date | null {
  return expiresAt ? new Date(expiresAt.getTime() - INVITE_TTL_DAYS * 24 * 60 * 60 * 1000) : null;
}
