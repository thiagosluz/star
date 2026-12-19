-- Avisos no navegador (Web Push): o navegador entra na MESMA tabela dos celulares.
--
-- Assim a posse por sessão, a trava contra repetição (`push_deliveries`) e a rotina valem
-- para os dois. `installationId` guarda o hash do endereço do navegador, que pode passar de
-- 255 caracteres; o endereço e as chaves que cifram o aviso ficam nas colunas novas.
ALTER TABLE "mobile_devices"
  ADD COLUMN "webEndpoint" VARCHAR(2048),
  ADD COLUMN "webP256dh" VARCHAR(128),
  ADD COLUMN "webAuth" VARCHAR(64);

ALTER TABLE "mobile_devices" DROP CONSTRAINT "mobile_devices_platform_check";
ALTER TABLE "mobile_devices" ADD CONSTRAINT "mobile_devices_platform_check" CHECK ("platform" IN ('android', 'ios', 'web'));
ALTER TABLE "mobile_devices" ADD CONSTRAINT "mobile_devices_web_check" CHECK (
  ("platform" = 'web') = ("webEndpoint" IS NOT NULL)
  AND ("webEndpoint" IS NULL) = ("webP256dh" IS NULL)
  AND ("webEndpoint" IS NULL) = ("webAuth" IS NULL)
);
