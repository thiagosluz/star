-- FASE 189 (ADR-684): "Isto ajudou?" da central de ajuda.
--
-- Só a contagem por artigo. Nenhuma coluna identifica quem respondeu — nem pessoa, nem
-- sessão, nem IP, nem o momento de cada voto: o que não se guarda não vaza.
--
-- Tabela de PLATAFORMA: o artigo é do produto, não de uma instituição, então não há
-- `tenantId` por onde isolar. O que a protege é a revogação (a role de runtime não a
-- alcança); quem escreve é a conexão de plataforma (`03-platform-role.sql`).
CREATE TABLE "help_feedback" (
    "articleSlug" VARCHAR(80) NOT NULL,
    "helpful" INTEGER NOT NULL DEFAULT 0,
    "notHelpful" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "help_feedback_pkey" PRIMARY KEY ("articleSlug"),
    CONSTRAINT "help_feedback_counts_check" CHECK ("helpful" >= 0 AND "notHelpful" >= 0)
);

REVOKE ALL ON TABLE "help_feedback" FROM "eventflow_app";
REVOKE ALL ON TABLE "help_feedback" FROM PUBLIC;
