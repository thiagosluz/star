-- A SAÍDA também precisa de chave de idempotência.
--
-- `qrNonce` guarda só a leitura que ABRIU a sessão. Quando a resposta de uma saída se
-- perdia na rede, o app reenviava a mesma leitura; em modo TOGGLE o servidor não a
-- reconhecia, via a pessoa do lado de fora e abria uma presença nova.
ALTER TABLE "attendances" ADD COLUMN "checkoutNonce" VARCHAR(64);

CREATE UNIQUE INDEX "attendances_checkout_nonce_key"
  ON "attendances" ("tenantId", "eventId", "checkoutNonce")
  WHERE "checkoutNonce" IS NOT NULL;
