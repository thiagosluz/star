# ═══════════════════════════════════════════════════════════════════════════════
#  Koveno — imagem de produção
#
#  Build multi-stage, com o modo `standalone` do Next.js:
#
#    deps     instala dependências (cacheável enquanto o lockfile não muda)
#    builder  roda `prisma generate` e `next build`
#    runner   servidor mínimo: apenas `.next/standalone` + estáticos + Prisma
#    worker   Node puro + o worker empacotado (`dist/worker`) + o `sharp` (FASE 174)
#
#  ─────────────────────────────────────────────────────────────────────────────
#  TRÊS DETALHES QUE ESSA IMAGEM PRECISA RESPEITAR (FASES 1 E 2)
#  ─────────────────────────────────────────────────────────────────────────────
#
#  1. O gerador `prisma-client` do Prisma 7 emite **código TypeScript** em
#     `src/generated/prisma`, não JavaScript compilado. Por isso:
#       • os estágios `deps`/`builder` precisam do diretório completo de fontes;
#       • `prisma generate` roda no builder, antes do `next build`;
#       • o cliente gerado é copiado explicitamente para o estágio final, porque
#         o output standalone não o inclui por padrão.
#
#  2. `NEXT_TELEMETRY_DISABLED=1` — não enviamos telemetria em build de imagem.
#
#  3. O usuário não é root (`nextjs`, uid 1001). Containers de aplicação não
#     devem rodar privilegiados.
# ═══════════════════════════════════════════════════════════════════════════════

# ───────────────────────────────────────────────────────────────────────────────
#  Estágio 1 — dependências
# ───────────────────────────────────────────────────────────────────────────────
FROM node:24-alpine AS deps

# `libc6-compat` é exigido pelos binários nativos que o Prisma/swc carregam.
RUN apk add --no-cache libc6-compat

WORKDIR /app

COPY package.json package-lock.json ./
COPY prisma ./prisma

# `--ignore-scripts` evita que o postinstall do Prisma tente baixar engines:
# usamos driver adapter (`@prisma/adapter-pg`), que é JavaScript puro e dispensa
# o engine binário. Dependências ficam determinísticas e o build mais rápido.
RUN npm ci --ignore-scripts --no-audit --no-fund

# ───────────────────────────────────────────────────────────────────────────────
#  Estágio 2 — build
# ───────────────────────────────────────────────────────────────────────────────
FROM node:24-alpine AS builder

RUN apk add --no-cache libc6-compat

WORKDIR /app

ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production

# ───────────────────────────────────────────────────────────────────────────────
#  O BUILD NÃO SONDAR A REDE (armadilha 61)
# ───────────────────────────────────────────────────────────────────────────────
#  `npx` e o próprio Prisma consultam o registro / o `checkpoint.prisma.io` ao
#  subir. Com o registro fora de alcance, essa sondagem vira MINUTOS parados no
#  passo de `generate` (não é o comando que trava: é a espera antes dele).
#  O binário LOCAL é chamado direto e a telemetria fica desligada — assim o build
#  não depende de serviço externo nenhum (as fontes moram em `src/app/fontes`).
ENV CHECKPOINT_DISABLE=1

# ───────────────────────────────────────────────────────────────────────────────
#  Segredo de COMPILAÇÃO (não é usado em runtime)
# ───────────────────────────────────────────────────────────────────────────────
#  A etapa `Collecting page data` do `next build` IMPORTA os módulos das rotas
#  para analisá-las. Nessa importação `src/lib/auth/auth.ts` é avaliado, e o
#  Better Auth lança:
#
#      BetterAuthError: You are using the default secret.
#
#  fazendo o build falhar com "Failed to collect page data".
#
#  Este valor existe apenas para a compilação. Ele NÃO chega à imagem final com
#  efeito: o estágio `runner` não herda o `ENV` do `builder`, e o docker-compose
#  injeta o `BETTER_AUTH_SECRET` real em runtime.
ARG BUILD_BETTER_AUTH_SECRET=build-time-placeholder-not-used-at-runtime-000000
ENV BETTER_AUTH_SECRET=$BUILD_BETTER_AUTH_SECRET

COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Gera o cliente Prisma antes do build: o TypeScript da aplicação importa tipos
# de `src/generated/prisma`, então o diretório precisa existir para o `tsc`.
# O binário é chamado pelo CAMINHO, não por `npx` (que sondaria o registro).
RUN ./node_modules/.bin/prisma generate

# `next build` roda, por padrão, o `prisma generate` de novo via `postinstall`?
# Não — o Next apenas compila. Mas o type-check do build precisa do client, que
# já foi gerado acima.
RUN npm run build

# ───────────────────────────────────────────────────────────────────────────────
#  Estágio 3 — runtime da aplicação web
# ───────────────────────────────────────────────────────────────────────────────
FROM node:24-alpine AS runner

RUN apk add --no-cache libc6-compat

WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

RUN addgroup --system --gid 1001 nodejs \
 && adduser --system --uid 1001 nextjs

# O servidor standalone já traz o node_modules mínimo que o Next rastreou.
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
# Assets estáticos servidos pelo próprio servidor.
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
# Arquivos públicos (favicon, imagens, robots.txt). Opcional: só existe se houver.
COPY --from=builder --chown=nextjs:nodejs /app/public ./public

# Cliente Prisma gerado + schema + migrations.
# Necessários em runtime para: (a) o adapter carregar o client, (b) rodar
# `prisma migrate deploy` dentro do container quando desejado.
COPY --from=builder --chown=nextjs:nodejs /app/src/generated ./src/generated
COPY --from=builder --chown=nextjs:nodejs /app/prisma ./prisma
COPY --from=builder --chown=nextjs:nodejs /app/ops/web ./ops/web
# Os artigos da central de ajuda (FASE 189): lidos em tempo de execução de `conteudo/ajuda`.
# Sem esta linha a central sobe VAZIA — a catraca `catracas-de-codigo.test.ts` a prende.
COPY --from=builder --chown=nextjs:nodejs /app/conteudo ./conteudo
COPY --from=builder --chown=nextjs:nodejs /app/src/domain/platform/web-process-rules.ts ./src/domain/platform/web-process-rules.ts

USER nextjs

EXPOSE 3000

# O healthcheck é definido no docker-compose (que pode passar variáveis de
# ambiente); aqui deixamos o container apenas pronto para receber tráfego.

# `WEB_PROCESSES` processos na mesma porta; com 1, é o `server.js` de sempre (FASE 171).
CMD ["node", "--disable-warning=ExperimentalWarning", "ops/web/cluster.ts"]

# ───────────────────────────────────────────────────────────────────────────────
#  Estágio 4 — worker de background (BullMQ) · empacotado (FASE 174)
# ───────────────────────────────────────────────────────────────────────────────
#  Não serve HTTP: consome filas (certificados, e-mails, distribuição de cards).
#
#  Até a FASE 173 o worker rodava `tsx` sobre `src/` e levava o `node_modules` de
#  produção INTEIRO — 1,58 GB de imagem. Agora o builder empacota o grafo que o
#  worker importa num arquivo só (`npm run build:worker` → `dist/worker/index.mjs`,
#  o cliente Prisma incluído) e copia ao lado o único pacote nativo, o `sharp`. A
#  imagem parte do Node puro: não herda o servidor Next do `runner`, nem `src/`,
#  nem o `tsx`.
# ───────────────────────────────────────────────────────────────────────────────
FROM builder AS worker-bundle
RUN npm run build:worker

FROM node:24-alpine AS worker
RUN apk add --no-cache libc6-compat  && addgroup --system --gid 1001 nodejs  && adduser --system --uid 1001 nextjs
WORKDIR /app
COPY --from=worker-bundle --chown=nextjs:nodejs /app/dist/worker ./

# ───────────────────────────────────────────────────────────────────────────────
#  Prova de que o bundle carrega INTEIRO (peça faltando = build quebra)
# ───────────────────────────────────────────────────────────────────────────────
#  Sem Redis no build, o worker morre em ~1 s com "Redis inacessível" — depois de
#  já ter carregado o grafo todo. O que se afirma é o TIPO da falha: módulo não
#  encontrado é peça que o bundle deixou de fora (build PARA). O `sharp` é
#  carregado sob demanda, então é importado à parte: o binário nativo do Alpine
#  tem de estar em `node_modules/@img`.
RUN timeout 30 node index.mjs > /tmp/worker-boot.log 2>&1;     node --input-type=module -e "const s = (await import('sharp')).default; await s({ create: { width: 1, height: 1, channels: 3, background: '#000' } }).png().toBuffer(); console.log('sharp carregado')" >> /tmp/worker-boot.log 2>&1 || { cat /tmp/worker-boot.log; exit 1; };     if grep -q 'ERR_MODULE_NOT_FOUND\|Cannot find module\|Cannot find package\|Could not load the "sharp"' /tmp/worker-boot.log; then       echo '--- o worker não carrega: falta módulo ao lado do bundle ---'; cat /tmp/worker-boot.log; exit 1;     fi;     echo 'bundle do worker carregado por inteiro'; rm -f /tmp/worker-boot.log

USER nextjs

ENV NODE_ENV=production
ENV WORKER_CONCURRENCY=4

# O entrypoint real: valida Redis e PostgreSQL, registra o shutdown gracioso e
# permanece vivo.
CMD ["node", "--enable-source-maps", "index.mjs"]
