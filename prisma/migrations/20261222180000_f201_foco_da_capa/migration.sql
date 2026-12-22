-- FASE 201 — o ponto de foco da capa do evento.
--
-- O centro (50/50) é o corte que já acontecia: nenhum evento muda de aparência.
ALTER TABLE "events"
  ADD COLUMN "coverFocalX" SMALLINT NOT NULL DEFAULT 50,
  ADD COLUMN "coverFocalY" SMALLINT NOT NULL DEFAULT 50;

ALTER TABLE "events" ADD CONSTRAINT "events_cover_focal_range"
  CHECK ("coverFocalX" BETWEEN 0 AND 100 AND "coverFocalY" BETWEEN 0 AND 100);
