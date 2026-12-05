-- A conversa do recado ganha fim e escolha de resposta.
--
-- `closedAt`/`closedById`: a equipe marca a conversa como resolvida (reabrir volta a
-- NULO). O encerramento por inatividade NÃO é gravado: é derivado na leitura.
-- `allowReplies`: o aviso que não pede resposta. O padrão `true` preserva o que já
-- existe — todo recado gravado até aqui aceitava resposta.
ALTER TABLE "participant_messages"
  ADD COLUMN "closedAt" TIMESTAMPTZ(6),
  ADD COLUMN "closedById" UUID,
  ADD COLUMN "allowReplies" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "participant_messages"
  ADD CONSTRAINT "participant_messages_closedById_fkey"
  FOREIGN KEY ("closedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "participant_messages_tenantId_direction_readAt_idx"
  ON "participant_messages"("tenantId", "direction", "readAt");
