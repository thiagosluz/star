-- ═══════════════════════════════════════════════════════════════════════════════
--  FASE 144 — Convite direto por evento (`scope = 'EVENT'`) · ADR-543
--
--  Permite que `tenant_invitations` carregue um `eventId` opcional:
--    • `eventId IS NULL`  → convite de instituição (comportamento anterior, `scope = 'TENANT'`).
--    • `eventId IS NOT NULL` → convite restrito a um evento (`scope = 'EVENT'`).
--
--  O índice único parcial `tenant_invitations_live_email_key` passa a considerar
--  o alvo (`COALESCE("eventId", '00000000-0000-0000-0000-000000000000'::uuid)`),
--  permitindo convidar a mesma pessoa para dois eventos distintos ao mesmo tempo
--  sem violar a unicidade de convite vivo por (instituição, e-mail, alvo).
-- ═══════════════════════════════════════════════════════════════════════════════

ALTER TABLE "tenant_invitations"
    ADD COLUMN "eventId" UUID;

CREATE INDEX "tenant_invitations_tenantId_eventId_idx"
    ON "tenant_invitations"("tenantId", "eventId");

ALTER TABLE "tenant_invitations"
    ADD CONSTRAINT "tenant_invitations_eventId_fkey"
    FOREIGN KEY ("eventId") REFERENCES "events"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

DROP INDEX IF EXISTS "tenant_invitations_live_email_key";

CREATE UNIQUE INDEX "tenant_invitations_live_email_key"
    ON "tenant_invitations"(
        "tenantId",
        "email",
        COALESCE("eventId", '00000000-0000-0000-0000-000000000000'::uuid)
    )
    WHERE "status" = 'PENDING';
