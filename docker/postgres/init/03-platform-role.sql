-- ═══════════════════════════════════════════════════════════════════════════════
--  03-platform-role.sql — a role da conexão de PLATAFORMA (FASE 169 · ADR-594)
--
--  Login, governança e resolução de instituição acontecem fora de uma instituição e por
--  isso atravessam a RLS. Até a FASE 168 quem fazia isso era o SUPERUSUÁRIO, dentro do
--  processo web. Esta role atravessa a RLS e mais nada: sem DDL, sem superusuário, e só
--  nas tabelas e operações da lista.
--
--  A lista é a MESMA de `PLATFORM_ROLE_GRANTS` (src/lib/db/schema-contract.ts), e o
--  `db:verify` exige igualdade. Reexecutado por `npm run db:rls`; no primeiro boot as
--  tabelas ainda não existem, e o `to_regclass` as pula.
-- ═══════════════════════════════════════════════════════════════════════════════

\set ON_ERROR_STOP on

-- A senha abaixo só vale no nascimento da role; `99-passwords.sh` (primeiro boot) e
-- `npm run db:rls` a trocam pela do ambiente.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'eventflow_platform') THEN
    CREATE ROLE eventflow_platform
      WITH LOGIN NOINHERIT CONNECTION LIMIT 60 PASSWORD 'eventflow_platform_password';
  END IF;
END
$$;

ALTER ROLE eventflow_platform NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION BYPASSRLS;

COMMENT ON ROLE eventflow_platform IS
  'Conexao de plataforma da aplicacao. Atravessa a RLS, limitada por tabela e operacao.';

GRANT CONNECT ON DATABASE eventflow TO eventflow_platform;
GRANT USAGE ON SCHEMA public TO eventflow_platform;

-- Recomeça do zero: o que saiu da lista perde o privilégio.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM eventflow_platform;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM eventflow_platform;

DO $$
DECLARE
  concessao record;
  particao record;
BEGIN
  FOR concessao IN
    SELECT * FROM (VALUES
      ('user', 'SELECT, INSERT, UPDATE'),
      ('session', 'SELECT, INSERT, UPDATE, DELETE'),
      ('account', 'SELECT, INSERT, UPDATE, DELETE'),
      ('verification', 'SELECT, INSERT, UPDATE, DELETE'),
      ('two_factor', 'SELECT, INSERT, UPDATE, DELETE'),
      ('tenants', 'SELECT, INSERT, UPDATE'),
      ('user_tenant_profiles', 'SELECT, INSERT, UPDATE'),
      ('role_assignments', 'SELECT, INSERT, UPDATE'),
      ('audit_logs', 'SELECT, INSERT'),
      ('identity_audit_logs', 'SELECT, INSERT'),
      ('job_runs', 'SELECT, INSERT, UPDATE'),
      ('email_messages', 'SELECT, INSERT, UPDATE'),
      ('cookie_consents', 'SELECT, INSERT'),
      ('help_feedback', 'SELECT, INSERT, UPDATE'),
      ('mobile_devices', 'SELECT, INSERT, UPDATE, DELETE'),
      ('push_deliveries', 'SELECT, INSERT, DELETE'),
      ('institution_leads', 'SELECT, INSERT, UPDATE'),
      ('profile_reports', 'SELECT, UPDATE'),
      ('events', 'SELECT'),
      ('registrations', 'SELECT'),
      ('certificates', 'SELECT'),
      ('attendances', 'SELECT'),
      ('submissions', 'SELECT'),
      ('xp_transactions', 'SELECT'),
      ('submission_files', 'SELECT'),
      ('media_assets', 'SELECT'),
      ('speaker_materials', 'SELECT'),
      ('certificate_templates', 'SELECT')
    ) AS lista(tabela, operacoes)
  LOOP
    IF to_regclass(format('public.%I', concessao.tabela)) IS NOT NULL THEN
      EXECUTE format('GRANT %s ON TABLE public.%I TO eventflow_platform', concessao.operacoes, concessao.tabela);
    END IF;
  END LOOP;

  -- O painel de rotinas mostra o tamanho de cada partição da auditoria.
  FOR particao IN
    SELECT c.relname FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_inherits i ON i.inhrelid = c.oid
     WHERE i.inhparent = to_regclass('public.audit_logs')
  LOOP
    EXECUTE format('GRANT SELECT ON TABLE public.%I TO eventflow_platform', particao.relname);
  END LOOP;
END
$$;

-- ─── Criar partição da auditoria, e só isso ───────────────────────────────────
--  É o único DDL que a aplicação precisa. Em vez de dar DDL à role, dá-se UMA função que
--  roda como a dona do schema e só sabe criar a partição de um mês. `search_path` fixo:
--  sem ele, quem chama escolheria qual `audit_logs` a função enxerga.
--
--  Devolve quantas linhas foram resgatadas da DEFAULT, ou -1 se a partição já existia.
CREATE OR REPLACE FUNCTION public.ensure_audit_partition(p_month date)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_start date := date_trunc('month', p_month)::date;
  v_end date := (date_trunc('month', p_month) + interval '1 month')::date;
  v_name text := 'audit_logs_' || to_char(p_month, 'YYYY_MM');
  v_from timestamptz := v_start::timestamp AT TIME ZONE 'UTC';
  v_to timestamptz := v_end::timestamp AT TIME ZONE 'UTC';
  v_rescued integer := 0;
BEGIN
  IF p_month IS NULL OR p_month < DATE '2000-01-01' OR p_month > DATE '2199-12-31' THEN
    RAISE EXCEPTION 'mes fora da faixa aceita: %', p_month;
  END IF;

  IF to_regclass('public.' || v_name) IS NOT NULL THEN
    RETURN -1;
  END IF;

  -- O PostgreSQL recusa criar a partição enquanto a DEFAULT tiver linhas da faixa.
  CREATE TEMP TABLE audit_partition_rescue ON COMMIT DROP AS
    SELECT * FROM public.audit_logs_default
     WHERE "createdAt" >= v_from AND "createdAt" < v_to;
  GET DIAGNOSTICS v_rescued = ROW_COUNT;

  DELETE FROM public.audit_logs_default WHERE "createdAt" >= v_from AND "createdAt" < v_to;

  EXECUTE format(
    'CREATE TABLE public.%I PARTITION OF public.audit_logs FOR VALUES FROM (%L) TO (%L)',
    v_name, v_from, v_to);

  INSERT INTO public.audit_logs SELECT * FROM pg_temp.audit_partition_rescue;
  DROP TABLE pg_temp.audit_partition_rescue;

  -- Partição sem policy é uma faixa de auditoria invisível para a aplicação.
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO eventflow_app', v_name);
  EXECUTE format('GRANT SELECT ON public.%I TO eventflow_platform', v_name);
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_name);
  EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', v_name);
  EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON public.%I', v_name);
  EXECUTE format(
    'CREATE POLICY tenant_isolation ON public.%I FOR ALL TO eventflow_app
       USING ("tenantId" = app_current_tenant_id())
       WITH CHECK ("tenantId" = app_current_tenant_id())', v_name);

  RETURN v_rescued;
END
$$;

-- O 00-roles.sql concede EXECUTE em todas as funções ao runtime; esta não é dele.
REVOKE ALL ON FUNCTION public.ensure_audit_partition(date) FROM PUBLIC, eventflow_app;
GRANT EXECUTE ON FUNCTION public.ensure_audit_partition(date) TO eventflow_platform;
