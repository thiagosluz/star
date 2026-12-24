-- ═══════════════════════════════════════════════════════════════════════════════
--  04-backup-role.sql — a role que COPIA o banco (FASE 170 · ADR-595)
--
--  Uma cópia que respeitasse a RLS sairia vazia, então ela lê tudo e não escreve nada. Por
--  ler tudo, a credencial só existe no contêiner de backup: nunca no web nem no worker.
--
--  Reexecutado por `npm run db:rls`.
-- ═══════════════════════════════════════════════════════════════════════════════

\set ON_ERROR_STOP on

-- A senha abaixo só vale no nascimento da role (ver 99-passwords.sh).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'eventflow_backup') THEN
    CREATE ROLE eventflow_backup
      WITH LOGIN INHERIT CONNECTION LIMIT 5 PASSWORD 'eventflow_backup_password';
  END IF;
END
$$;

ALTER ROLE eventflow_backup NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION BYPASSRLS;
ALTER ROLE eventflow_backup SET default_transaction_read_only = on;

COMMENT ON ROLE eventflow_backup IS 'Copia o banco. Le tudo, nao escreve nada.';

GRANT CONNECT ON DATABASE eventflow TO eventflow_backup;
-- Vale para tabela que ainda não existe: cópia que esquece tabela nova só é descoberta
-- no dia da restauração.
GRANT pg_read_all_data TO eventflow_backup;

-- ─── Registrar a própria execução, e só isso ──────────────────────────────────
--  A exceção ao "não escreve": duas funções que só sabem incluir uma linha, da rotina
--  `backup` ou da `backup-cleanup` (FASE 204). O nome da rotina é fixo em cada uma: com ele
--  por parâmetro, esta role poderia declarar em dia qualquer rotina da plataforma.
CREATE OR REPLACE FUNCTION public.record_backup_run(
  p_status text, p_started timestamptz, p_items integer, p_error text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF p_status IS NULL OR p_status NOT IN ('OK', 'FAILED') THEN
    RAISE EXCEPTION 'situacao invalida';
  END IF;
  -- Data no futuro manteria o alerta apagado para sempre.
  IF p_started IS NULL OR p_started > now() + interval '1 minute' THEN
    RAISE EXCEPTION 'inicio invalido';
  END IF;

  INSERT INTO public.job_runs (id, job, status, trigger, "startedAt", "finishedAt", items, error, host)
  VALUES (gen_random_uuid(), 'backup', p_status, 'SCHEDULE', p_started, now(),
          greatest(coalesce(p_items, 0), 0), left(p_error, 2000), 'backup');
END
$$;

REVOKE ALL ON FUNCTION public.record_backup_run(text, timestamptz, integer, text) FROM PUBLIC, eventflow_app;
GRANT EXECUTE ON FUNCTION public.record_backup_run(text, timestamptz, integer, text) TO eventflow_backup;

CREATE OR REPLACE FUNCTION public.record_backup_cleanup(
  p_status text, p_started timestamptz, p_items integer, p_error text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF p_status IS NULL OR p_status NOT IN ('OK', 'FAILED') THEN
    RAISE EXCEPTION 'situacao invalida';
  END IF;
  IF p_started IS NULL OR p_started > now() + interval '1 minute' THEN
    RAISE EXCEPTION 'inicio invalido';
  END IF;

  INSERT INTO public.job_runs (id, job, status, trigger, "startedAt", "finishedAt", items, error, host)
  VALUES (gen_random_uuid(), 'backup-cleanup', p_status, 'SCHEDULE', p_started, now(),
          greatest(coalesce(p_items, 0), 0), left(p_error, 2000), 'backup');
END
$$;

REVOKE ALL ON FUNCTION public.record_backup_cleanup(text, timestamptz, integer, text) FROM PUBLIC, eventflow_app;
GRANT EXECUTE ON FUNCTION public.record_backup_cleanup(text, timestamptz, integer, text) TO eventflow_backup;
