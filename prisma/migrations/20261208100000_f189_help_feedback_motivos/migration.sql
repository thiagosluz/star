-- Complemento da FASE 189 (ADR-684): o motivo do "Não", em três respostas FECHADAS.
--
-- Continua só contagem: três contadores a mais por artigo, sem pessoa, sem sessão, sem
-- texto livre (que abriria a porta para dado pessoal numa tabela que não tem nenhum).
--
-- O motivo só existe depois de um "Não", então a soma dos motivos nunca passa do
-- número de "Não" — a aplicação incrementa com UPDATE condicional e o CHECK é a última
-- linha, para que um envio forjado não invente motivos sem voto.
ALTER TABLE "help_feedback"
    ADD COLUMN "reasonNotFound" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "reasonMissingCase" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "reasonDidNotWork" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "help_feedback"
    ADD CONSTRAINT "help_feedback_reasons_check" CHECK (
        "reasonNotFound" >= 0 AND "reasonMissingCase" >= 0 AND "reasonDidNotWork" >= 0
        AND "reasonNotFound" + "reasonMissingCase" + "reasonDidNotWork" <= "notHelpful"
    );
