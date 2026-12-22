/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  PLATAFORMA — Resgate auditado de segundo fator pelo suporte (FASE 190 · E68)
 *
 *  Opera via `adminPrisma` porque `two_factor` e `identity_audit_logs` são
 *  tabelas restritas à plataforma (`IDENTITY_ONLY_TABLES`), inacessíveis pela
 *  role de runtime (ADR-191).
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { adminPrisma } from '@/lib/db/admin-client';
import { errorMessage } from '@/lib/db/prisma-errors';
import { logger } from '@/lib/observability/logger';
import { ACCOUNT_SECURITY_PATH } from '@/domain/platform/account-nav-rules';
import { formatDateTimePtBr } from '@/domain/shared/date-format';
import { resolveMetadataBase } from '@/domain/shared/site-url-rules';
import {
  evaluateTwoFactorResetEligibility,
  validateTwoFactorResetInput,
} from '@/domain/identity/two-factor-recovery-rules';
import { recordIdentityAudit } from '@/lib/platform/identity-audit-service';
import { sendTwoFactorResetNoticeEmail } from '@/lib/communication/account-mail';

export type TwoFactorResetSource = 'superadmin' | 'cli';

export type TwoFactorResetResult =
  | {
      ok: true;
      userId: string;
      email: string;
      name: string;
      sessionsRevoked: number;
    }
  | {
      ok: false;
      code: 'INVALID_INPUT' | 'NOT_FOUND' | 'SELF_RESET_FORBIDDEN' | 'NOT_ENABLED' | 'INTERNAL';
      message: string;
    };

export interface TwoFactorResetPreview {
  found: boolean;
  userId?: string;
  name?: string;
  email?: string;
  twoFactorEnabled?: boolean;
  twoFactorRecords?: number;
  activeSessions?: number;
}

export async function previewTwoFactorResetByEmail(rawEmail: string): Promise<TwoFactorResetPreview> {
  const email = rawEmail.trim().toLowerCase();
  if (!email) return { found: false };

  const user = await adminPrisma.user.findFirst({
    where: { email: { equals: email, mode: 'insensitive' }, deletedAt: null },
    select: {
      id: true,
      name: true,
      email: true,
      twoFactorEnabled: true,
      _count: { select: { twoFactor: true, sessions: true } },
    },
  });

  if (!user) return { found: false };

  return {
    found: true,
    userId: user.id,
    name: user.name,
    email: user.email,
    twoFactorEnabled: user.twoFactorEnabled,
    twoFactorRecords: user._count.twoFactor,
    activeSessions: user._count.sessions,
  };
}

export async function resetUserTwoFactorBySupport(input: {
  email: string;
  reason: string;
  actorId?: string | null;
  source: TwoFactorResetSource;
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<TwoFactorResetResult> {
  const validated = validateTwoFactorResetInput({ email: input.email, reason: input.reason });
  if (!validated.ok) return validated;

  try {
    const target = await adminPrisma.user.findFirst({
      where: { email: { equals: validated.email, mode: 'insensitive' }, deletedAt: null },
      select: {
        id: true,
        email: true,
        name: true,
        twoFactorEnabled: true,
        _count: { select: { twoFactor: true } },
      },
    });

    if (!target) {
      return { ok: false, code: 'NOT_FOUND', message: 'Nenhuma conta ativa encontrada com este e-mail.' };
    }

    const eligibility = evaluateTwoFactorResetEligibility({
      targetUserId: target.id,
      actorUserId: input.actorId,
      twoFactorEnabled: target.twoFactorEnabled,
      hasTwoFactorRecord: target._count.twoFactor > 0,
    });
    if (!eligibility.ok) return eligibility;

    const { sessionsRevoked } = await adminPrisma.$transaction(async (tx) => {
      await tx.twoFactor.deleteMany({ where: { userId: target.id } });
      await tx.user.update({
        where: { id: target.id },
        data: { twoFactorEnabled: false },
      });
      const deletedSessions = await tx.session.deleteMany({ where: { userId: target.id } });
      return { sessionsRevoked: deletedSessions.count };
    });

    await recordIdentityAudit({
      userId: target.id,
      actorId: input.actorId ?? null,
      event: 'TWO_FACTOR_RESET_BY_SUPPORT',
      details: {
        reason: validated.reason,
        source: input.source,
        sessionsRevoked,
        twoFactorEnabled: { from: target.twoFactorEnabled, to: false },
      },
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
    });

    const baseUrl = resolveMetadataBase(process.env.APP_URL);
    await sendTwoFactorResetNoticeEmail({
      user: { id: target.id, email: target.email, name: target.name },
      resetAtLabel: formatDateTimePtBr(new Date()),
      accountUrl: new URL(ACCOUNT_SECURITY_PATH, baseUrl).toString(),
    });

    return {
      ok: true,
      userId: target.id,
      email: target.email,
      name: target.name,
      sessionsRevoked,
    };
  } catch (error) {
    logger.error('platform.two_factor_reset_failed', { error: errorMessage(error) });
    return {
      ok: false,
      code: 'INTERNAL',
      message: 'Não foi possível concluir o resgate do segundo fator agora.',
    };
  }
}
