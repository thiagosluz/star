-- Revoga privilégios diretos da role de runtime sobre tabelas de autenticação
-- (`account`, `verification`, `session`) já operadas exclusivamente pela conexão
-- de plataforma (`adminPrisma`) e bloqueia `DELETE` direto em `user`.
DO $$
DECLARE
  tabela text;
BEGIN
  FOREACH tabela IN ARRAY ARRAY['account', 'verification', 'session']
  LOOP
    IF to_regclass('public.' || tabela) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM eventflow_app', tabela);
    END IF;
  END LOOP;

  IF to_regclass('public."user"') IS NOT NULL THEN
    REVOKE DELETE ON TABLE public."user" FROM eventflow_app;
  END IF;
END
$$;
