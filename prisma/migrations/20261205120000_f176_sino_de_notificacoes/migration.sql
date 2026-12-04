-- FASE 176 — o sino de notificações.
--
-- "Nova" é o fato posterior à última abertura do sino. A coluna mora no vínculo da
-- pessoa com a instituição (já sob RLS + FORCE): o sino é por instituição, e nenhuma
-- tabela nova é preciso — os fatos são lidos das tabelas onde já estão.
ALTER TABLE "user_tenant_profiles" ADD COLUMN "notificationsSeenAt" TIMESTAMPTZ(6);
