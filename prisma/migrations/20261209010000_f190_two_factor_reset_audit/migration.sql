-- FASE 190 (E68): evento de trilha crítica para resgate de 2FA pelo suporte
ALTER TYPE "IdentityAuditEvent" ADD VALUE IF NOT EXISTS 'TWO_FACTOR_RESET_BY_SUPPORT';
