-- Índices únicos parciais para fechamento de corridas de concorrência (Fatias 3 e 4):
-- 1. Idempotência de sincronização offline no credenciamento (`qrNonce`).
CREATE UNIQUE INDEX IF NOT EXISTS attendances_credential_qr_nonce_key
  ON "attendances" ("tenantId", "eventId", "qrNonce")
  WHERE "qrNonce" IS NOT NULL AND source <> 'SELF_DECLARED';

-- 2. Unicidade de posição na lista de espera de evento (`activityId IS NULL`).
CREATE UNIQUE INDEX IF NOT EXISTS registrations_event_waitlist_position_key
  ON "registrations" ("eventId", "waitlistPosition")
  WHERE "activityId" IS NULL AND status = 'WAITLISTED' AND "waitlistPosition" IS NOT NULL;

-- 3. Unicidade real de certificados por evento (`activityId IS NULL`),
--    cujo índice composto padrão no PostgreSQL não deduplica NULLs.
CREATE UNIQUE INDEX IF NOT EXISTS certificates_event_level_unique_key
  ON "certificates" ("tenantId", "userId", "eventId", kind)
  WHERE "activityId" IS NULL;
