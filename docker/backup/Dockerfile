# ═══════════════════════════════════════════════════════════════════════════════
#  koveno/backup — cópia e restauração (FASE 170 · ADR-595)
#
#  A base é a MESMA imagem do servidor: `pg_dump` mais velho que o banco recusa copiar, e
#  mais novo pode gerar o que o servidor não lê. O Node vem pronto de outra imagem.
# ═══════════════════════════════════════════════════════════════════════════════
FROM node:24-trixie-slim AS node

WORKDIR /app
COPY docker/backup/package.json docker/backup/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund

FROM postgres:18-trixie

RUN apt-get update \
 && apt-get install -y --no-install-recommends age ca-certificates libatomic1 \
 && rm -rf /var/lib/apt/lists/*

COPY --from=node /usr/local/bin/node /usr/local/bin/node

WORKDIR /app
COPY --from=node /app/node_modules ./node_modules
COPY docker/backup/package.json ./
COPY ops/backup ./ops/backup
COPY src/domain/platform/backup-rules.ts ./src/domain/platform/backup-rules.ts

RUN mkdir -p /var/tmp/backup && chown postgres:postgres /var/tmp/backup
ENV NODE_ENV=production
USER postgres

# Sem o entrypoint do Postgres: este contêiner não é um servidor de banco.
ENTRYPOINT ["node", "--disable-warning=ExperimentalWarning", "ops/backup/main.ts"]
CMD ["loop"]
