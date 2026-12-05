-- FASE 180 — coleção do evento, troca de repetidas e missões em sequência.
--
-- Dois valores novos de enum e uma coluna. Nenhuma tabela nova: a coleção é lida das
-- cartas do evento, a troca é um lançamento no livro-razão de XP (origem própria, para o
-- extrato dizer de onde veio) e a sequência é uma aresta na própria definição da missão.
ALTER TYPE "CardTrigger" ADD VALUE 'COLLECTION_COMPLETE';
ALTER TYPE "XpSourceKind" ADD VALUE 'CARD_TRADE';

-- SET NULL: excluir de vez a missão anterior não pode trancar a seguinte para sempre.
ALTER TABLE "task_definitions" ADD COLUMN "prerequisiteTaskId" UUID;
ALTER TABLE "task_definitions"
  ADD CONSTRAINT "task_definitions_prerequisiteTaskId_fkey"
  FOREIGN KEY ("prerequisiteTaskId") REFERENCES "task_definitions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "task_definitions_prerequisiteTaskId_idx" ON "task_definitions"("prerequisiteTaskId");
