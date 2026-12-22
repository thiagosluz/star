-- FASE 196 — o sorteado não está presente.
--
-- A ausência é um fato à parte do resultado apurado: as colunas são novas e nada do que
-- foi assinado muda. Quem está com o prêmio é calculado a partir de "absentAt".
ALTER TABLE "raffle_winners"
  ADD COLUMN "absentAt" TIMESTAMPTZ(6),
  ADD COLUMN "absentById" UUID,
  ADD COLUMN "rewardGrant" JSONB;

ALTER TABLE "raffle_winners" ADD CONSTRAINT "raffle_winners_absentById_fkey"
  FOREIGN KEY ("absentById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Ausente não recebe prêmio, e quem recebeu não estava ausente: garantido aqui mesmo que
-- a aplicação falhe.
ALTER TABLE "raffle_winners" ADD CONSTRAINT "raffle_winners_absent_not_delivered"
  CHECK ("absentAt" IS NULL OR "deliveredAt" IS NULL);

-- A rodada que sorteia outra pessoa aponta para a rodada que ficou sem ninguém.
ALTER TABLE "raffle_rounds" ADD COLUMN "replacesRoundId" UUID;

ALTER TABLE "raffle_rounds" ADD CONSTRAINT "raffle_rounds_replacesRoundId_fkey"
  FOREIGN KEY ("replacesRoundId") REFERENCES "raffle_rounds"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "raffle_rounds_replacesRoundId_idx" ON "raffle_rounds"("replacesRoundId");
