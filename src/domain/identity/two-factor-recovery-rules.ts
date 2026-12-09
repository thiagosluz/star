/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Resgate auditado de segundo fator pelo suporte (FASE 190 · E68)
 *
 *  Quem ativa TOTP e perde o celular e os códigos de recuperação precisa de
 *  uma saída auditada pela plataforma. Este módulo valida o pedido e impede
 *  auto-reset pelo painel de suporte (que deve usar Minha conta).
 * ═══════════════════════════════════════════════════════════════════════════════
 */

export const TWO_FACTOR_RESET_REASON_MIN = 10;
export const TWO_FACTOR_RESET_REASON_MAX = 500;

export type TwoFactorResetValidation =
  | { ok: true; email: string; reason: string }
  | { ok: false; code: 'INVALID_INPUT'; message: string };

export function validateTwoFactorResetInput(input: {
  email: string;
  reason: string;
}): TwoFactorResetValidation {
  const email = input.email.trim().toLowerCase();
  const reason = input.reason.trim();

  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Informe um e-mail válido da conta.' };
  }

  if (reason.length < TWO_FACTOR_RESET_REASON_MIN) {
    return {
      ok: false,
      code: 'INVALID_INPUT',
      message: `Descreva o motivo do resgate com pelo menos ${TWO_FACTOR_RESET_REASON_MIN} caracteres.`,
    };
  }

  if (reason.length > TWO_FACTOR_RESET_REASON_MAX) {
    return {
      ok: false,
      code: 'INVALID_INPUT',
      message: `O motivo deve ter no máximo ${TWO_FACTOR_RESET_REASON_MAX} caracteres.`,
    };
  }

  return { ok: true, email, reason };
}

export type TwoFactorResetEligibility =
  | { ok: true }
  | { ok: false; code: 'SELF_RESET_FORBIDDEN' | 'NOT_ENABLED'; message: string };

export function evaluateTwoFactorResetEligibility(input: {
  targetUserId: string;
  actorUserId?: string | null;
  twoFactorEnabled: boolean;
  hasTwoFactorRecord: boolean;
}): TwoFactorResetEligibility {
  if (input.actorUserId && input.targetUserId === input.actorUserId) {
    return {
      ok: false,
      code: 'SELF_RESET_FORBIDDEN',
      message: 'Desative o seu próprio segundo fator em Minha conta.',
    };
  }

  if (!input.twoFactorEnabled && !input.hasTwoFactorRecord) {
    return {
      ok: false,
      code: 'NOT_ENABLED',
      message: 'Esta conta não está com o segundo fator ativo.',
    };
  }

  return { ok: true };
}
