-- Notificações no celular (Firebase Cloud Messaging).
--
-- `mobile_devices`: um aparelho por linha, preso à SESSÃO que o registrou. Sessão
-- revogada (troca de senha, "sair dos outros aparelhos", encerramento da conta) apaga a
-- linha em cascata, e o celular para de receber sem ninguém precisar lembrar dele.
--
-- `push_deliveries`: o que já foi avisado a cada aparelho. A chave primária é o que impede
-- o segundo aviso do mesmo fato, mesmo com duas passadas ao mesmo tempo.
--
-- As duas são de PLATAFORMA (a pessoa pode ter várias instituições): sem `tenantId`, sem
-- RLS e sem privilégio para a role de runtime.
CREATE TABLE "mobile_devices" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "installationId" VARCHAR(255) NOT NULL,
    "platform" VARCHAR(16) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "mobile_devices_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "mobile_devices_platform_check" CHECK ("platform" IN ('android', 'ios'))
);

CREATE TABLE "push_deliveries" (
    "deviceId" UUID NOT NULL,
    "factKey" VARCHAR(80) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "push_deliveries_pkey" PRIMARY KEY ("deviceId", "factKey")
);

CREATE UNIQUE INDEX "mobile_devices_installationId_key" ON "mobile_devices"("installationId");
CREATE INDEX "mobile_devices_userId_idx" ON "mobile_devices"("userId");
CREATE INDEX "mobile_devices_sessionId_idx" ON "mobile_devices"("sessionId");
CREATE INDEX "push_deliveries_createdAt_idx" ON "push_deliveries"("createdAt");

ALTER TABLE "mobile_devices" ADD CONSTRAINT "mobile_devices_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "mobile_devices" ADD CONSTRAINT "mobile_devices_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "session"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "push_deliveries" ADD CONSTRAINT "push_deliveries_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "mobile_devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

REVOKE ALL ON TABLE "mobile_devices", "push_deliveries" FROM "eventflow_app";
REVOKE ALL ON TABLE "mobile_devices", "push_deliveries" FROM PUBLIC;
