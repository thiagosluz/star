#!/usr/bin/env bash
# Primeiro boot: troca as senhas publicadas nos .sql pelas do ambiente (FASE 169).
# Depois disso, quem troca é `npm run db:rls`.
#
# O entrypoint pode executar ou fazer `source` deste arquivo: por isso nada de `set -e`
# próprio nem de função com nome genérico vazando para ele.
for pair in "eventflow_app=${APP_DB_PASSWORD:-}" "eventflow_platform=${PLATFORM_DB_PASSWORD:-}" \
  "eventflow_backup=${BACKUP_DB_PASSWORD:-}"; do
  ef_role="${pair%%=*}"
  ef_password="${pair#*=}"
  [ -n "$ef_password" ] || continue

  psql -v ON_ERROR_STOP=1 -v role="$ef_role" -v password="$ef_password" \
    --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL' || exit 1
ALTER ROLE :"role" WITH PASSWORD :'password';
SQL
done
