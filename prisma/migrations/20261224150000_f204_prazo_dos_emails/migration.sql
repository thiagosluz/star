-- FASE 204 — prazo dos e-mails guardados.
--
-- A linha fica (a `dedupeKey` impede o reenvio); o conteúdo sai. A data diz à tela por que
-- não há mais o que reenviar, e tira a linha da próxima passada.
ALTER TABLE "email_messages" ADD COLUMN "contentPurgedAt" TIMESTAMPTZ(6);

-- Parcial: a rotina só procura o que ainda tem conteúdo.
CREATE INDEX "email_messages_com_conteudo_idx" ON "email_messages" ("createdAt")
  WHERE "contentPurgedAt" IS NULL;
