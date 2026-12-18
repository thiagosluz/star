-- Cartas · Fase 3 — o momento de ganhar.
-- Quantas cópias desta carta a pessoa ainda não VIU (revelação em tela cheia).
-- Cada concessão soma 1 (carta nova ou repetida); revelar zera. Linhas antigas
-- começam em 0: quem já tinha cartas não recebe uma enxurrada de revelações.
ALTER TABLE "user_cards" ADD COLUMN "toReveal" INTEGER NOT NULL DEFAULT 0;
