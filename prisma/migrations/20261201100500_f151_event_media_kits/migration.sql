-- ═══════════════════════════════════════════════════════════════════════════════
--  FASE 151 — Mídia Kit de Patrocínio e Propostas Comerciais do Evento
--
--  1. Tabela `event_media_kits` (1 por evento, 3 layouts, paleta, capa/avatar,
--     conteúdo estruturado em JSONB, publicação e contador de visualizações).
--  2. Tabela `media_kit_inquiries` (propostas enviadas pelo link público).
--  3. RLS + FORCE + policy `tenant_isolation` + GRANTs para `eventflow_app`.
-- ═══════════════════════════════════════════════════════════════════════════════

CREATE TABLE "event_media_kits" (
  "id" UUID NOT NULL,
  "tenantId" UUID NOT NULL,
  "eventId" UUID NOT NULL,
  "isPublished" BOOLEAN NOT NULL DEFAULT false,
  "publishedAt" TIMESTAMPTZ(6),
  "layout" VARCHAR(20) NOT NULL DEFAULT 'CORPORATE',
  "primaryColor" VARCHAR(40),
  "secondaryColor" VARCHAR(40),
  "coverImageUrl" TEXT,
  "avatarImageUrl" TEXT,
  "content" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "viewCount" INTEGER NOT NULL DEFAULT 0,
  "lastViewedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "event_media_kits_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "media_kit_inquiries" (
  "id" UUID NOT NULL,
  "tenantId" UUID NOT NULL,
  "eventId" UUID NOT NULL,
  "mediaKitId" UUID NOT NULL,
  "contactName" VARCHAR(160) NOT NULL,
  "companyName" VARCHAR(160) NOT NULL,
  "email" VARCHAR(255) NOT NULL,
  "phone" VARCHAR(40),
  "interestedPackage" VARCHAR(120),
  "message" TEXT NOT NULL,
  "status" VARCHAR(24) NOT NULL DEFAULT 'NEW',
  "ipAddress" VARCHAR(64),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "media_kit_inquiries_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "event_media_kits_eventId_key"
  ON "event_media_kits"("eventId");
CREATE UNIQUE INDEX "event_media_kits_tenantId_eventId_key"
  ON "event_media_kits"("tenantId", "eventId");
CREATE INDEX "event_media_kits_tenantId_isPublished_idx"
  ON "event_media_kits"("tenantId", "isPublished");

CREATE INDEX "media_kit_inquiries_tenantId_eventId_status_createdAt_idx"
  ON "media_kit_inquiries"("tenantId", "eventId", "status", "createdAt");
CREATE INDEX "media_kit_inquiries_mediaKitId_createdAt_idx"
  ON "media_kit_inquiries"("mediaKitId", "createdAt");

ALTER TABLE "event_media_kits"
  ADD CONSTRAINT "event_media_kits_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "event_media_kits_eventId_fkey"
    FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "media_kit_inquiries"
  ADD CONSTRAINT "media_kit_inquiries_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "media_kit_inquiries_eventId_fkey"
    FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "media_kit_inquiries_mediaKitId_fkey"
    FOREIGN KEY ("mediaKitId") REFERENCES "event_media_kits"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ── RLS + FORCE + GRANTs para a role de runtime ───────────────────────────────
ALTER TABLE "event_media_kits" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "event_media_kits" FORCE ROW LEVEL SECURITY;
ALTER TABLE "media_kit_inquiries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "media_kit_inquiries" FORCE ROW LEVEL SECURITY;

DO $$
DECLARE
  tabela text;
BEGIN
  FOREACH tabela IN ARRAY ARRAY['event_media_kits', 'media_kit_inquiries']
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_policy
       WHERE polrelid = format('public.%I', tabela)::regclass
         AND polname = 'tenant_isolation'
    ) THEN
      EXECUTE format(
        'CREATE POLICY tenant_isolation ON public.%I
           USING ("tenantId" = current_setting(''app.tenant_id'', true)::uuid)
           WITH CHECK ("tenantId" = current_setting(''app.tenant_id'', true)::uuid)',
        tabela
      );
    END IF;
  END LOOP;
END
$$;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.event_media_kits TO eventflow_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.media_kit_inquiries TO eventflow_app;
