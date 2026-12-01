-- ═══════════════════════════════════════════════════════════════════════════════
--  FASE 153 — Pesquisa de Satisfação Pós-Evento (ADR-555)
--
--  1. Tabela `event_surveys` (1 por evento, status, anonimato, política de
--     certificado, recompensa em XP e perguntas em JSONB).
--  2. Tabela `event_survey_responses` (1 resposta por participante por pesquisa,
--     NPS 0..10, estrelas 1..5, respostas estruturadas, acertos e melhorias).
--  3. RLS + FORCE + policy `tenant_isolation` + GRANTs para `eventflow_app`.
-- ═══════════════════════════════════════════════════════════════════════════════

CREATE TABLE "event_surveys" (
  "id" UUID NOT NULL,
  "tenantId" UUID NOT NULL,
  "eventId" UUID NOT NULL,
  "title" VARCHAR(200) NOT NULL,
  "description" TEXT,
  "status" VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
  "anonymousResponses" BOOLEAN NOT NULL DEFAULT true,
  "certificateGate" VARCHAR(32) NOT NULL DEFAULT 'SOFT_PROMPT',
  "xpReward" INTEGER NOT NULL DEFAULT 50,
  "questions" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "openedAt" TIMESTAMPTZ(6),
  "closedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "event_surveys_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "event_survey_responses" (
  "id" UUID NOT NULL,
  "tenantId" UUID NOT NULL,
  "eventId" UUID NOT NULL,
  "surveyId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "npsScore" INTEGER NOT NULL,
  "overallRating" INTEGER NOT NULL,
  "answers" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "highlightsText" TEXT,
  "improvementsText" TEXT,
  "isAnonymous" BOOLEAN NOT NULL DEFAULT true,
  "submittedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "event_survey_responses_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "event_surveys_eventId_key"
  ON "event_surveys"("eventId");
CREATE UNIQUE INDEX "event_surveys_tenantId_eventId_key"
  ON "event_surveys"("tenantId", "eventId");
CREATE INDEX "event_surveys_tenantId_status_idx"
  ON "event_surveys"("tenantId", "status");

CREATE UNIQUE INDEX "event_survey_responses_surveyId_userId_key"
  ON "event_survey_responses"("surveyId", "userId");
CREATE INDEX "event_survey_responses_tenantId_eventId_submittedAt_idx"
  ON "event_survey_responses"("tenantId", "eventId", "submittedAt");
CREATE INDEX "event_survey_responses_tenantId_userId_idx"
  ON "event_survey_responses"("tenantId", "userId");

ALTER TABLE "event_surveys"
  ADD CONSTRAINT "event_surveys_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "event_surveys_eventId_fkey"
    FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "event_survey_responses"
  ADD CONSTRAINT "event_survey_responses_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "event_survey_responses_eventId_fkey"
    FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "event_survey_responses_surveyId_fkey"
    FOREIGN KEY ("surveyId") REFERENCES "event_surveys"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "event_survey_responses_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ── RLS + FORCE + GRANTs para a role de runtime ───────────────────────────────
ALTER TABLE "event_surveys" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "event_surveys" FORCE ROW LEVEL SECURITY;
ALTER TABLE "event_survey_responses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "event_survey_responses" FORCE ROW LEVEL SECURITY;

DO $$
DECLARE
  tabela text;
BEGIN
  FOREACH tabela IN ARRAY ARRAY['event_surveys', 'event_survey_responses']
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

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "event_surveys", "event_survey_responses" TO eventflow_app;
