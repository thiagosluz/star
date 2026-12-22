# Koveno

[![CI](https://github.com/thiagosluz/star/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/thiagosluz/star/actions/workflows/ci.yml)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-18%20%C2%B7%20RLS-4169E1?logo=postgresql&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-7-2D3748?logo=prisma&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-4-06B6D4?logo=tailwindcss&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-unit%20%C2%B7%20integra%C3%A7%C3%A3o%20%C2%B7%20componentes-6E9F18?logo=vitest&logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-E2E-2EAD33?logo=playwright&logoColor=white)

Plataforma SaaS multi-tenant para gestão de **eventos acadêmicos, corporativos e
comunitários** — da inscrição ao certificado, passando por submissão de trabalhos,
avaliação por pares e gamificação.

> **Estado:** FASES 1 a 17, 21 a 25, 29 a 195 concluídas · **F195 entregue** (**Sorteios: confirmar antes de apurar** — resumo antes de "Confirmar e sortear", "Como vai anunciar?", um cartão por sorteio com o telão, prova técnica recolhida, `ADR-696` … `699`); **36 dívidas abertas** · **6332 testes** unitários/integração (469 arquivos) · **648 testes E2E** aprovados
> · ESLint e `tsc` sem erros · isolamento multi-tenant provado contra o banco real
> (inclusive sob PgBouncer em modo transação) · métricas em `/api/metrics`, `audit_logs`
> particionada por mês · **quotas de plano aplicadas** (eventos, membros da equipe e
> **armazenamento**), com **ciclo de vida do membro** (trocar papéis e remover),
> **página pública editável** pela instituição com patrocínio, autoria, **biblioteca de
> mídia** com reaproveitamento, **janela de exibição** agendada no fuso do evento,
> **portal do palestrante** com convite (que aparece na área do próprio palestrante), materiais
> e certificado · **inscrição no EVENTO** que já inclui as atividades abertas, com
> programação editável (rótulos em português) · **credenciamento por crachá** (um crachá por
> pessoa, contexto da leitura, folha A4 e crachá na tela) · **central do participante**
> (diretório de todos os eventos, ficha 360, recados com caixa de entrada e panorama da
> instituição) · **resiliência de balcão e palco** (credenciamento offline-first em IndexedDB,
> modos estritos contra bipes duplos, edição imediata de anúncio no telão e controles de roleta)
> · **rotinas automáticas com painel de operação** (`/superadmin/rotinas`: histórico, saúde e
> "executar agora"), **inspeção antivírus** dos arquivos enviados (com o padrão em não
> inspecionar), **lote de certificados em ZIP** por evento e **aviso de decisão** ao proponente
> da chamada · **crachá em etiqueta adesiva** (PDF com a grade da folha em milímetros) e em
> **impressora térmica** (ZPL II, com dpi e medida do rolo) e **confirmação de vaga por ITEM**
> (cada exigência com o próprio estado, e a vaga confirmada quando as obrigatórias acabam)
> · **quadro de demandas internas do evento** (Kanban com colunas configuráveis, equipes com
> líder, prazo no fuso do evento, comentários com menção, avisos por e-mail e caixa de entrada,
> e o cartão movido por arrastar **ou** por formulário — o quadro funciona sem JavaScript)
> · **rubrica de avaliação com número livre de critérios** (até 12, na trilha e na chamada, com a
> chave derivada do rótulo e a FORMA congelada a partir do primeiro parecer — a régua da nota não
> muda debaixo de quem já avaliou)
> · **editor visual do certificado** (arte de fundo da instituição, texto montado com variáveis,
> posicionamento por arrastar **ou** por milímetro digitado — funciona sem JavaScript —, cinco
> modelos prontos para personalizar e o desenho **congelado** em cada certificado emitido)
> · **equipe do evento na página pública** (bloco que o organizador adiciona ou não, com o corpo
> lido das equipes reais — nome e equipe são do evento, foto e contato são da pessoa)
> · **toda imagem enviada é gravada em WebP** (convertida no servidor, com o original apagado, os
> dados da câmera fora e logotipo sem perda) e **a organização publica a foto do palestrante que
> não tem conta**, com declaração de autorização na trilha e a pessoa podendo trocá-la ou removê-la

---

## Índice

1. [O que a plataforma faz](#1-o-que-a-plataforma-faz)
2. [Stack](#2-stack)
3. [Requisitos](#3-requisitos)
4. [Instalação inicial (passo a passo)](#4-instalação-inicial-passo-a-passo)
5. [Stack completa em containers (com worker)](#5-stack-completa-em-containers-com-worker)
6. [Dados de demonstração (seed)](#6-dados-de-demonstração-seed)
7. [Usuários padrão do seed](#7-usuários-padrão-do-seed)
8. [Variáveis de ambiente](#8-variáveis-de-ambiente)
9. [Scripts disponíveis](#9-scripts-disponíveis)
10. [Testes](#10-testes)
11. [Documentação centralizada](#11-documentação-centralizada)
12. [Arquitetura em uma página](#12-arquitetura-em-uma-página)
13. [Segurança e isolamento multi-tenant](#13-segurança-e-isolamento-multi-tenant)
14. [Solução de problemas](#14-solução-de-problemas)
15. [Limitações conhecidas](#15-limitações-conhecidas)

---

## 1. O que a plataforma faz

Eventos e inscrições, submissão de trabalhos com avaliação por pares, credenciamento por
crachá, gamificação (XP, cartas, missões), certificados com validação pública por QR Code,
página pública editável, patrocínio, comunicação e governança da plataforma — tudo
multi-tenant, com isolamento por Row-Level Security e controle de acesso por papel
(11 papéis e 66 permissões, em quatro escopos).

**A lista completa, domínio por domínio e com a fase de cada capacidade, está em
[`docs/capacidades.md`](docs/capacidades.md).**

---

## 2. Stack

| Camada | Tecnologia |
|---|---|
| Aplicação | Next.js 16 (App Router, Server Components, Server Actions, Route Handlers) · React 19 |
| Arquitetura | Clean Architecture / DDD adaptado ao Next.js (domínio puro, aplicação, infraestrutura) |
| Banco | PostgreSQL 18 com **Row-Level Security** · Prisma 7 (driver adapter `pg`) |
| Cache e filas | Redis 8 · BullMQ (geração de certificados e entrega de e-mails) |
| Storage | MinIO (S3-compatível), buckets privados com URLs pré-assinadas |
| Interface | Tailwind CSS 4 · Shadcn/UI (primitivas) · Lucide · Canvas Confetti |
| Autenticação | Better Auth 1.7 + adapter Prisma |
| E-mail | Resend (API oficial) atrás de um driver com modo `log` para desenvolvimento e teste |
| Qualidade | Vitest · Testing Library · Playwright |
| Infra | Docker · Docker Compose multi-stage |

---

## 3. Requisitos

| Requisito | Versão | Observação |
|---|---|---|
| Node.js | **≥ 24** | `package.json` declara `engines.node` |
| npm | ≥ 10 | os comandos deste README usam `npm` (o projeto versiona `package-lock.json`) |
| Docker + Compose | Docker Desktop recente | precisa estar **em execução** |
| Portas livres | 3000, 5432, 6379, 9000, 9001 | configuráveis em `.env` |

---

## 4. Instalação inicial (passo a passo)

```bash
# 1. Variáveis de ambiente
cp .env.example .env
#    O .env.example já traz valores funcionais para desenvolvimento local.
#    Leia a seção 8 antes de subir para qualquer ambiente compartilhado.

# 2. Dependências
npm install

# 3. Infraestrutura (PostgreSQL, Redis, MinIO + provisionamento de buckets)
docker compose up -d
docker compose ps          # aguarde os três serviços como "healthy"

# 4. Banco: migrações, RLS, verificação do contrato, prova de isolamento e seed
npm run db:setup

# 5. Aplicação
npm run dev                # http://localhost:3000
```

O que o passo 4 faz, em ordem:

| Comando interno | O que garante |
|---|---|
| `db:migrate` | aplica as migrações e regenera o cliente Prisma |
| `db:rls` | (re)aplica as policies de Row-Level Security — **rode sempre que criar tabela com `tenantId`** (desde a FASE 13 elas também vivem em migração: um banco novo nasce íntegro com `db:migrate:deploy`) |
| `db:verify` | falha se alguma tabela de tenant (ou partição) estiver sem RLS/policy ou se a role de runtime puder ignorar a RLS |
| `db:verify:isolation` | executa **9 ataques** reais de isolamento entre instituições |
| `db:seed` | popula os dados de demonstração (seção 6) |

**URLs depois de subir:**

```text
Aplicação .......... http://localhost:3000
Landing pages ...... http://localhost:3000/t/ufba-demo/eventos
Console do MinIO ... http://localhost:9001   (eventflow_minio / eventflow_minio_secret)
Subdomínios ........ http://ufba-demo.lvh.me:3000/eventos   (ROOT_DOMAIN=lvh.me)
```

---

## 5. Stack completa em containers (com worker)

Na FASE 6 a geração de certificados passou a rodar em um **worker BullMQ** separado.
Para exercitar esse caminho (e rodar os E2E), suba a stack completa:

```bash
docker compose --profile app up -d --build
docker compose --profile app ps
docker logs eventflow-worker --tail 30     # fila "certificates"
# O worker roda EMPACOTADO (FASE 174): `dist/worker/index.mjs` + o `sharp`, imagem de ~300 MB.

# Opcional (FASE 13): pool de conexões PgBouncer, porta 6432
docker compose --profile pooler up -d pooler
npm run db:verify:pooling                  # prova que o contexto de tenant não vaza
```

> **Atenção:** se o `--build` falhar, o Compose **mantém o container anterior no ar**.
> Um `docker compose ps` mostrando "healthy" não prova que a imagem é a nova. Confira
> com `docker images | grep eventflow/web` antes de concluir que o código subiu.

---

## 6. Dados de demonstração (seed)

`npm run db:seed` recria **dois** tenants de demonstração de forma idempotente
(remove e recria os dados identificados pelos slugs/e-mails do seed).

### Instituições

| Slug | Nome | Fuso |
|---|---|---|
| `ufba-demo` | Universidade Federal da Bahia | America/Bahia |
| `fiocruz-demo` | Fundação Oswaldo Cruz | America/Sao_Paulo |

### Conteúdo criado

```text
Eventos ......... 2 (Congresso de Tecnologia e Educação 2026 · Simpósio de Saúde Coletiva 2026)
Salas ........... 2 no congresso (Auditório 300 lugares · Sala de Oficinas 40)
Atividades ...... 4 (no congresso: abertura e minicurso Rust — 30 vagas + lista de
                  espera — e mesa-redonda; no simpósio: palestra de epidemiologia).
                  Abertura e a palestra do simpósio são ABERTAS a todos os inscritos
                  do evento (sem inscrição individual); mesa-redonda e minicurso
                  seguem com inscrição por atividade)
Chamada ......... 1 trilha "Tecnologia Educacional": rubrica de 4 critérios (pesos 3/3/1/1),
                  2 pareceres exigidos, aceite ≥ 70, rejeição < 45, revisão cega.
                  E 2 CHAMADAS DE PROPOSTAS publicadas (palestrantes, sem trilha, e
                  minicursos, com rubrica própria de 5 critérios de oficina), com 1
                  proposta de minicurso recebida (protocolo impresso no seed)
Revisores ....... 2 perfis: Bruno declara a UFBA (gera conflito no painel do comitê)
                  e Diego é de outra instituição (candidato elegível)
Gamificação ..... 7 cartas (comum → mítica; duas com tiragem limitada de 50 e 10),
                  6 missões e 9 fatos de XP — Ana com 700 XP/nível 5/2 cartas,
                  Bruno com 920 XP/nível 5/3 cartas (1 foil)
Certificação .... presença medida de 240 min (Bruno) + 1 trabalho aceito (Ana)
                  e 2 certificados emitidos, com código e PDF válidos.
                  E 1 MODELO VISUAL de certificado para o minicurso, criado a partir
                  do "Clássico institucional" (o certificado do Bruno nasce com ele;
                  a arte de fundo é da instituição e o editor está em
                  /t/ufba-demo/administracao/certificados/modelos)
Página pública .. 6 blocos publicados no congresso (texto, trilhas, perguntas
                  frequentes, chamada de inscrição, chamadas de propostas e
                  patrocinadores), tema próprio e 2 cotas (Ouro e Prata) com 3
                  patrocinadores — cores e tamanhos diferentes (FASE 41)
Conteúdo ........ 11 versões no histórico da página do congresso (restauráveis no
                  editor) e a página do simpósio com JANELA completa — entra no ar
                  em 7 dias e sai sozinha em 21 (datas no fuso America/Bahia)
Mídia ........... acervo da instituição com as imagens de capa, logotipos e galeria
                  registradas (autor, tamanho, checksum e uso por imagem)
Palestrantes .... Bruno como palestrante do minicurso de Rust (perfil, vínculo com a
                  atividade, conta vinculada e 1 material público de apoio)
Patrocinador .... 1 QR de estande no patrocinador Ouro (80 XP por visita, autorização de
                  90 dias) — o endereço público sai no fim do seed (FASE 42)
```

Os **códigos de validação** dos certificados são aleatórios a cada execução e são
impressos no fim do seed:

```text
Certificação (FASE 6):
  Bruno (minicurso): CERT-XXXXXXXX (emitido) · http://localhost:3000/validar/CERT-XXXXXXXX
  Ana (autoria):     CERT-YYYYYYYY (emitido) · http://localhost:3000/validar/CERT-YYYYYYYY
```

Abra a URL em uma **janela anônima**: a validação pública funciona sem login.

### Percursos de demonstração

```text
Painel público ..... /t/ufba-demo/eventos
Landing do evento .. /t/ufba-demo/eventos/congresso-2026
Inscrição no evento  /t/ufba-demo/eventos/congresso-2026/inscricao   (inclui as atividades abertas)
Inscrição .......... /t/ufba-demo/eventos/congresso-2026/atividades/minicurso-rust
Submissões ......... /t/ufba-demo/submissoes        (autor)
Revisões ........... /t/ufba-demo/revisoes          (revisor)
Comitê ............. /t/ufba-demo/comite            (presidente do comitê)
Conquistas ......... /t/ufba-demo/conquistas        (XP, missões, ranking)
Cartas ............. /t/ufba-demo/cartas            (álbum)
Certificados ....... /t/ufba-demo/certificados
Credenciamento ..... /t/ufba-demo/credenciamento    (equipe: busca e leitor de QR)
Painel admin ....... /t/ufba-demo/administracao     (gestão, quotas de uso + trilha de auditoria)
Equipe ............. /t/ufba-demo/administracao/equipe       (convidar, trocar papéis, remover)
Comunicação ........ /t/ufba-demo/administracao/comunicacao  (caixa de saída do e-mail)
Convite de equipe .. /t/ufba-demo/convite?codigo=<TOKEN>     (aceite; público, autenticado)
Confirmação de e-mail /verificacao                            (resultado do link)
Sorteios ........... /t/ufba-demo/administracao/eventos/<id>/sorteios
Editor da página ... /t/ufba-demo/administracao/eventos/<id>/pagina
Pré-visualização ... /t/ufba-demo/administracao/eventos/<id>/pagina/previa
Patrocínio ......... /t/ufba-demo/administracao/eventos/<id>/patrocinadores
Chamadas de propostas /t/ufba-demo/administracao/eventos/<id>/chamadas   (criar, publicar, rubrica)
Chamada pública .... /t/ufba-demo/eventos/congresso-2026/chamada/chamada-palestrantes
Validação pública .. /validar/<código>              (sem login)
Diretório público .. /organizacoes                  (sem login: todas as instituições)
Área do patrocinador /t/ufba-demo/patrocinador      (só leitura; por vínculo com o patrocinador)
Leitura do QR ...... /t/ufba-demo/patrocinio/<código>   (sem login; o código sai no seed)
Meus compartilhamentos /t/ufba-demo/meus-compartilhamentos  (participante revoga o contato)
Governança ......... /superadmin                    (só SuperAdmin; 404 para os demais)
Instituição suspensa /instituicao-bloqueada?slug=<slug>
```

---

## 7. Usuários padrão do seed

> ### ✅ Quer entrar e testar agora? Use as **contas de teste**
>
> ```bash
> npm run db:seed:dev     # uma conta por perfil, todas com senha Koveno@2026
> ```
>
> Tabela completa (perfil → o que testar → onde clicar) em
> [`docs/contas-de-teste.md`](docs/contas-de-teste.md). O script **se recusa a rodar
> em produção**.
>
> As contas abaixo são as do seed principal, que servem para exercitar RBAC no banco —
> e que **não têm senha**, de propósito.

| Conta | Papéis | Vínculo |
|---|---|---|
| `ana@example.test` | ADMIN em `ufba-demo` · CHAIR + PARTICIPANT em `fiocruz-demo` | dois tenants ativos |
| `bruno@example.test` | ORGANIZER + REVIEWER + STAFF (escopo de evento) em `ufba-demo` | ativo |
| `carla@example.test` | PARTICIPANT em `ufba-demo` | **convite PENDENTE** |
| `diego@example.test` | REVIEWER em `ufba-demo` | ativo |

> ### ⚠️ Essas contas **não têm senha**
>
> Elas existem para exercitar **RBAC, multi-tenancy e gamificação**, não para login
> por senha: uma conta só consegue autenticar se tiver uma linha em `account`
> (`providerId = 'credential'`), e o seed não cria nenhuma para elas. Tentar entrar com
> qualquer senha falha, e isso é intencional.
>
> **Para usar a interface com um usuário real:** crie uma conta em `/signup` e
> vincule-a à instituição de demonstração:
>
> ```bash
> # 1. crie a conta pela interface: http://localhost:3000/signup
> # 2. descubra o id do usuário e vincule + conceda papel (exemplo com psql via container)
> docker exec -it eventflow-postgres psql -U eventflow_admin -d eventflow -c \
>   "SELECT id, email FROM \"user\" WHERE email = 'seu.email@exemplo.test';"
> ```
>
> Com o `id` em mãos, use o Prisma Studio (`npm run db:studio`) para inserir a linha
> em `user_tenant_profiles` (`status = ACTIVE`) **com `tenantId` preenchido** e a
> linha correspondente em `role_assignments` (`role = 'ADMIN'`, `scope = 'TENANT'`).
> Também é possível reaproveitar `tests/e2e/helpers.ts`, que faz exatamente isso
> (`linkUser` + `grantRole`).
>
> **Observação sobre `carla@example.test`:** o vínculo com status `INVITED` **não
> concede contexto** — a plataforma é *fail-closed*: sem vínculo ativo, a
> instituição não aparece no seletor e o acesso é negado.

### Primeiro SuperAdmin (governança da plataforma)

O seed **não** cria um SuperAdmin, e isso é deliberado: a primeira concessão não pode
depender de alguém que já a tenha. Crie a conta em `/signup` e conceda o papel pela
conexão administrativa (a única que enxerga concessões de plataforma, que têm
`tenantId = NULL`):

```bash
docker exec -it eventflow-postgres psql -U eventflow_admin -d eventflow -c "
INSERT INTO role_assignments (id, \"tenantId\", \"userId\", role, scope, \"grantedAt\", \"updatedAt\", reason)
SELECT gen_random_uuid(), NULL, id, 'SUPERADMIN', 'PLATFORM', now(), now(), 'Concessão inicial'
FROM \"user\" WHERE email = 'seu.email@exemplo.test';"
```

A partir daí o painel `/superadmin/governanca` concede e revoga os demais — e
`/superadmin` responde **404** para quem não tem o papel.

---

## 8. Variáveis de ambiente

O `.env.example` é a fonte da verdade; abaixo estão as que realmente importam para
entender o comportamento do sistema.

### Banco de dados — **três papéis, de propósito**

| Variável | Papel |
|---|---|
| `MIGRATE_DATABASE_URL` | role **admin/dona do schema** (`eventflow_admin`): usada por CLI, seed e testes. **Não entra** nos containers web/worker, que recusam subir com ela em produção |
| `PLATFORM_DATABASE_URL` / `PLATFORM_DB_PASSWORD` | role de **plataforma** (`eventflow_platform`): login e governança. Atravessa a RLS, sem superusuário nem DDL, só na lista de `PLATFORM_ROLE_GRANTS`. Sem ela, fora do container, vale a da CLI |
| `APP_DB_PASSWORD` | senha da role de runtime; `npm run db:rls` aplica esta e a de plataforma no banco |
| `APP_DATABASE_URL` | role de **runtime** (`eventflow_app`, `NOSUPERUSER`, `NOBYPASSRLS`): é a conexão que sofre RLS |

Usar a mesma conexão para tudo faria a RLS perder sentido: o dono da tabela a ignora
sem `FORCE ROW LEVEL SECURITY`, e o runtime **nunca** pode ter esse privilégio.

### Segredos

| Variável | Observação |
|---|---|
| `BETTER_AUTH_SECRET` | obrigatória em qualquer ambiente real; o build falha com o valor padrão |
| `CERTIFICATE_SIGNING_KEY_ID` | identificador da chave de assinatura (permite rotação auditável) |
| `CERTIFICATE_HMAC_SECRET` | segredo HMAC dos certificados — **o web e o worker precisam do MESMO valor**, senão todo certificado parece adulterado |
| `RATE_LIMIT_ENABLED` | nos E2E precisa ser `false` (o contador agora vive no Redis, mas a suíte dispara dezenas de cadastros do mesmo IP) |
| `TRUSTED_PROXY_HOPS` | quantos proxies confiáveis há na frente do web. **Vazio ou 0: o IP do cliente é ignorado** na auditoria e nos limites |
| `REDIS_PASSWORD` | senha do Redis; vazia só em desenvolvimento |
| `REDIS_CACHE_URL` | Redis do cache de leitura; vazia, usa o das filas |
| `WEB_PROCESSES` | processos do web no contêiner (1 por padrão; 4 em produção). `DB_POOL_MAX` e `ADMIN_DB_POOL_MAX` são do contêiner e se dividem |
| `BACKUP_*` / `BACKUP_DB_PASSWORD` | destino, chave pública e intervalo do backup; role que só lê (perfil `backup`) |
| `ERROR_TRACKING_DSN` | coletor de erros (Sentry ou GlitchTip). Recebe também as falhas do app sem Crashlytics (`POST /api/mobile/v1/erros`, tag `app_version`). **Vazia: nada sai do processo** |
| `MOBILE_MIN_APP_BUILD` | build mínima do app (o número depois do `+` em `version` no `pubspec.yaml` do koveno-mobile). Abaixo dela, toda rota da API mobile responde **426** e o app pede atualização. **Vazia: portão desligado.** Só defina **depois** que a versão nova estiver na loja; passo a passo em `koveno-mobile/docs/versoes-e-atualizacao.md` |
| `FIREBASE_SERVICE_ACCOUNT` | notificações no celular: conta de serviço do Firebase em base64. **Segredo. Vazia: desligadas.** Como ligar e testar: [`docs/notificacoes-no-celular.md`](docs/notificacoes-no-celular.md) |
| `WEB_PUSH_PRIVATE_KEY` | avisos no navegador (Web Push). **Segredo. Vazia: desligados.** Como gerar: [`docs/avisos-no-navegador.md`](docs/avisos-no-navegador.md) |
| `CSP_REPORT_ONLY` / `CSP_REPORT_URI` | política de conteúdo só em relatório, e o endereço que recebe as violações |
| `METRICS_TOKEN` | token do `/api/metrics`; **sem ele, em produção, o endpoint responde 404** (a rota não existe para quem sonda) |
| `DATABASE_URL_POOLED` / `PGBOUNCER_PORT` | endereço do pooler (`6432`) usado pela prova de pooling |
| `PARTITION_MONTHS_AHEAD` | quantos meses à frente o `db:partitions` mantém criados (padrão `2`) |
| `RESEND_API_KEY` | chave da API do Resend. **Não é usada enquanto o driver for `log`** |
| `EMAIL_DRIVER` | `resend` (envia de verdade) ou `log` (**grava e NÃO envia** — padrão em dev e nos testes). Sem a variável, só vira `resend` em produção com chave presente |
| `EMAIL_FROM` | remetente. **Sem domínio verificado no Resend**, precisa ser `onboarding@resend.dev` — e a entrega só alcança o endereço dono da conta |
| `EMAIL_REPLY_TO` | opcional; vazio = o destinatário responde ao próprio remetente |
| `REVIEW_REMINDER_HOURS` | antecedência do aviso "seu parecer está vencendo" (padrão `48`) |

### Serviços e portas

| Variável | Padrão |
|---|---|
| `APP_PORT` / `APP_URL` | `3000` / `http://localhost:3000` |
| `POSTGRES_PORT` | `5432` |
| `PGBOUNCER_PORT` | `6432` (perfil `pooler`, opcional) |
| `REDIS_URL` | `redis://localhost:6379` |
| `MINIO_API_PORT` / `MINIO_CONSOLE_PORT` | `9000` / `9001` |
| `S3_ENDPOINT` / `S3_PUBLIC_ENDPOINT` | `http://localhost:9000` |
| `S3_BUCKET_SUBMISSIONS` / `_CERTIFICATES` / `_ASSETS` / `_AVATARS` | buckets privados |
| `ROOT_DOMAIN` / `NEXT_PUBLIC_ROOT_DOMAIN` | `lvh.me` (subdomínios por instituição) |
| `E2E_BASE_URL` | base usada pelos testes Playwright |

---

## 9. Scripts disponíveis

| Script | O que faz |
|---|---|
| `npm run dev` | servidor de desenvolvimento |
| `npm run build` | build de produção (**usa `cross-env NODE_ENV=production`** — não rode `next build` direto, veja a seção 14) |
| `npm run start` | serve o build de produção |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run db:setup` | `migrate` + `rls` + `verify` + `verify:isolation` + `seed` |
| `npm run db:setup:dev` | o de cima + contas de teste com senha (ver `docs/contas-de-teste.md`) |
| `npm run db:migrate` | migrações + regeneração do cliente Prisma |
| `npm run db:rls` | reaplica as policies de RLS (idempotente) |
| `npm run db:verify` | verifica o contrato de isolamento (tabelas, policies, roles) |
| `npm run db:verify:isolation` | 9 ataques de isolamento entre tenants |
| `npm run db:verify:pooling` | prova, contra o PgBouncer, que o contexto de tenant não vaza entre transações (exige `--profile pooler`) |
| `npm run db:partitions` | cria as partições mensais futuras de `audit_logs` e resgata linhas da partição `DEFAULT` |
| `npm run db:seed` | dados de demonstração |
| `npm run db:seed:dev` | **só em desenvolvimento**: uma conta por perfil, com senha padrão (recusa-se a rodar em produção) |
| `npm run db:studio` | Prisma Studio |
| `npm test` | Vitest (unit + integração) |
| `npm run test:e2e` | Playwright (contra o container em `http://localhost:3000`) |
| `npm run test:e2e:ui` / `:report` | modo interativo / relatório |
| `npm run infra:up` / `down` / `reset` / `logs` / `ps` | atalhos do Docker Compose |
| `npm run backup:keygen` / `:now` / `:list` / `:restore` / `:verify` | backup cifrado e restauração comprovada (docs/fase-170-operacao.md) |
| `npm run perf` | bancada de carga contra o container local (docs/fase-171-desempenho.md) |
| `npm run storage:reconcile` [`-- --confirmar`] | arquivos sem dono no storage: simula por padrão; só apaga o que tem dono conhecido e não tem mais referência (docs/fase-174-antes-do-piloto.md) |
| `npm run db:indexes` [`-- --zerar`] | uso dos índices desde o último reset: redundantes e sem leitura; não altera nada |
| `npm run build:worker` | empacota o worker em `dist/worker` (a imagem do worker usa isso) |
| `npm run infra:buckets` | reprovisiona os buckets do MinIO |

---

## 10. Testes

```bash
npm test                  # 6332 testes (469 arquivos) — unit + integração com banco real
npm run test:e2e          # 648 testes E2E contra o container de produção
npm run typecheck         # 0 erros
npm run lint              # 0 erros / 0 warnings
npm run db:verify         # contrato de RLS íntegro (tabelas, partições e tabelas de plataforma
                          # sem acesso para a role de runtime)
npm run db:verify:isolation   # 9/9 ataques de isolamento barrados
npm run db:verify:pooling     # contexto por transação preservado sob PgBouncer
npm run db:partitions         # partições mensais de audit_logs em dia
```

- **Integração** roda contra o PostgreSQL e o MinIO **reais** (a RLS é a fronteira de
  segurança; testá-la com mock testaria o mock). Os testes de observabilidade usam o
  **Redis real** (TTL e expiração do rate limit) e leem o catálogo do PostgreSQL para
  provar onde cada linha de auditoria foi gravada.
- **E2E** exige a stack no ar (`docker compose --profile app up -d --build`) e cobre,
  entre outros: isolamento entre instituições, jornada de inscrição, avaliação por
  pares, gamificação, certificação, convite de equipe com aceite, comunicação (caixa de
  saída e verificação de e-mail), a jornada administrativa completa e o **fechamento
  do endpoint de métricas em produção** (404 sem token).
- `tests/unit/**` não toca banco; `tests/integration/**` exige a infraestrutura.

---

## 11. Documentação centralizada

> **Trabalhando com um agente de código?** Leia primeiro o [`AGENTS.md`](AGENTS.md):
> ele traz o protocolo de fases, a bateria de verificação, as convenções e as
> armadilhas conhecidas do projeto.

Toda a documentação técnica vive em `docs/`, uma fase por arquivo. Cada documento
traz **ADRs** (decisões com contexto e consequências), **lições aprendidas** (defeitos
reais encontrados por testes), **evidências de verificação** e **comandos**.

> **O nome do produto é Koveno.** O rebrand foi feito em novembro de 2026: wordmark, casca,
> metadados, e-mails e este README dizem **Koveno**. Os documentos de fase
> (`docs/fase-NN-*.md`) continuam dizendo **EventFlow** porque são **registro do que foi
> entregue** e não se reescrevem — e o mesmo vale para os **identificadores internos** que
> nasceram com o nome antigo (roles `eventflow_app`/`eventflow_admin`, buckets
> `eventflow-*`, cookies `ef_*`): renomeá-los custa sessão, migração e dado, e o ganho é
> zero. A divergência é intencional e a régua está em
> [`docs/fase-87-rebrand-koveno.md`](docs/fase-87-rebrand-koveno.md) (ADR-389/390).

> A numeração de ADRs é **sequencial e global** ao projeto (não reinicia por fase):
> são **689 decisões** registradas até aqui.


**O índice completo — um documento por fase, com o tema e os ADRs de cada um — está em
[`docs/indice.md`](docs/indice.md).** Os documentos de referência:

| Documento | Conteúdo |
|---|---|
| [`docs/indice.md`](docs/indice.md) | Índice de todos os documentos de fase |
| [`docs/capacidades.md`](docs/capacidades.md) | O que a plataforma faz, domínio por domínio |
| [`docs/limitacoes.md`](docs/limitacoes.md) | Limitações conhecidas, cada uma ligada à sua dívida |
| [`docs/dividas-tecnicas.md`](docs/dividas-tecnicas.md) | **Levantamento consolidado:** 36 dívidas abertas, com o histórico das quitadas em [`docs/dividas-quitadas.md`](docs/dividas-quitadas.md) |
| [`docs/armadilhas.md`](docs/armadilhas.md) | **Armadilhas conhecidas do projeto:** as 107 que custaram depuração real, com sintoma, causa raiz e correção |
| [`docs/design-system.md`](docs/design-system.md) | Sistema de design: tokens, primitivos e o que a trava reprova |
| [`docs/contas-de-teste.md`](docs/contas-de-teste.md) | Uma conta por perfil, com o que testar em cada uma |
| [`docs/fases-historico.md`](docs/fases-historico.md) | As linhas antigas da tabela de fases do `AGENTS.md` |

### Convenções da documentação

- **Português** em código, comentários de decisão, documentação e mensagens de erro
  (o produto é para instituições brasileiras).
- Comentários explicam **por que**, nunca "o que" — o código já diz o que faz.
- Decisões não óbvias viram **ADR**; defeitos encontrados por testes viram **lição
  aprendida** com sintoma, causa raiz e correção.
- Números de teste nas evidências são os **reais** do momento da fase.

---

## 12. Arquitetura em uma página

```text
src/
├── domain/            regras puras, sem Prisma e sem Next (testáveis isoladamente)
│   ├── tenancy/       resolução de instituição, slugs e validação; papéis e ciclo de
│   │                  vida do membro (remoção lógica, guarda do último proprietário)
│   ├── rbac/          papéis, permissões e o `can()` (fail-closed)
│   ├── events/        ciclo de vida, inscrições, agenda, landing page
│   ├── review/        submissão, rubrica, afinidade, conflito de interesse e
│   │                  inspeção de arquivos (portão do download)
│   ├── platform/      catálogo das rotinas automáticas (cadência, estados e saúde)
│   ├── gamification/  XP, níveis, cartas, missões
│   └── certificates/  elegibilidade, carga horária, código e conteúdo canônico
├── lib/               aplicação e infraestrutura
│   ├── db/            cliente com contexto de tenant (RLS), cliente admin, erros do Prisma
│   ├── auth/          sessão, guarda de páginas
│   ├── events/        inscrições, credenciamento
│   ├── review/        submissões, avaliação por pares e varredura de arquivos
│   ├── gamification/  motor de recompensas, serviços, ganchos
│   ├── certificates/  assinatura, renderização (PDF/SVG), serviço, fila
│   ├── documents/     escritor de ZIP sem dependência (lote de certificados)
│   ├── admin/         trilha de auditoria e catálogo do painel
│   ├── platform/      governança global: repositório administrativo, serviços,
│   │                  diretório público, guarda de plataforma (404), registro das
│   │                  execuções (`job_runs`) e manutenção das partições
│   ├── storage/       cliente S3/MinIO (URLs pré-assinadas), quota e driver de inspeção
│   └── tenancy/       resolução e cache de instituição
├── app/               Next.js
│   ├── actions/       Server Actions (toda autorização é verificada aqui)
│   ├── api/           Route Handlers (auth, health, download, exportação e lote em ZIP)
│   ├── (public)/organizacoes     diretório público de instituições
│   ├── superadmin/               painel de governança da plataforma
│   ├── instituicao-bloqueada/    página de bloqueio (instituição suspensa)
│   ├── t/[tenantSlug]/(public)  landing pages sem autenticação
│   ├── t/[tenantSlug]/(app)     painel autenticado
│   └── validar/[code]           validação pública de certificado
├── components/        UI por domínio (review, gamification, certificates, admin…)
└── workers/           entrypoint do worker BullMQ (certificados, e-mails e as 8 rotinas)
prisma/
├── schema.prisma      modelo de dados
├── migrations/        migrações (índices parciais, policies e particionamento à mão)
├── scripts/           RLS, contrato de schema, isolamento, pooling e partições
└── seed.ts            dados de demonstração
tests/
├── unit/              regras puras e de formato (sem banco)
├── integration/       com banco, Redis e storage reais
└── e2e/               648 testes Playwright contra o container
```

**Cinco decisões que explicam o resto:**

1. **Domínio puro e sem ORM.** As regras (`src/domain`) não importam Prisma nem Next,
   então podem ser testadas isoladamente e reusadas no cliente (paleta de carta,
   tema de página).
2. **Todo acesso a dados passa por `withTenant()`.** O contexto da instituição é
   aplicado por transação (`SET LOCAL app.tenant_id`), propagado por
   `AsyncLocalStorage` — nunca por `SET` global, que vazaria entre requisições. É
   exatamente isso que torna o PgBouncer em modo transação seguro.
3. **A RLS é a última linha de defesa, não a única.** Autorização é verificada em
   layouts, páginas e Server Actions; a policy garante que um filtro esquecido não
   vire vazamento — e vale também para cada partição da auditoria.
4. **O banco decide o que é concorrência.** Vaga, posição na fila, tiragem de carta e
   crédito de XP usam índice único e `UPDATE` condicional — o retorno de 0 linhas é a
   resposta de negócio.
5. **Documento é dado, não tela.** Certificado tem snapshot imutável, hash e
   assinatura sobre conteúdo canônico; o renderizador (PDF/SVG) é apresentação.

---

## 13. Segurança e isolamento multi-tenant

```bash
npm run db:verify              # contrato: RLS + FORCE + policy em toda tabela de tenant
npm run db:verify:isolation    # 9 ataques reais entre instituições
npm run db:verify:pooling      # o mesmo isolamento, através do PgBouncer (perfil `pooler`)
```

Os 9 cenários provam, contra o banco real:

```text
[A1] sem contexto de tenant, nenhuma linha é visível (fail-closed)
[A2] tenant A enxerga apenas os próprios eventos
[A3] UPDATE em dado de outro tenant afeta 0 linhas
[A4] DELETE em dado de outro tenant afeta 0 linhas
[A5] INSERT com tenantId de outro tenant é rejeitado pelo WITH CHECK
[A6] vínculos de usuário isolados
[A7] COUNT(*) agregado conta apenas o próprio tenant
[A8] contexto não vaza para a conexão seguinte do pool (SET LOCAL)
[A9] a role de runtime não desliga a RLS nem escala privilégio
```

E a prova de pooling (FASE 13) mostra que a garantia sobrevive à reutilização de
conexão, que é o que o modo transação faz:

```text
✓ depois do COMMIT a mesma conexão não carrega contexto
✓ nenhuma das 8 transações concorrentes viu o contexto de outra
✓ 8 clientes simultâneos couberam em no máximo 5 conexões de servidor
```

Duas consequências práticas:

- **Criou tabela com `tenantId`?** Rode `npm run db:rls` e depois `npm run db:verify`.
  Uma tabela com RLS habilitada e sem policy é *fail-closed*: a aplicação não lê nada.
- **Nunca** conceda `BYPASSRLS` ou `SUPERUSER` à role de runtime: `db:verify` falha e
  o isolamento deixa de existir.
- **Criou tabela particionada?** A verificação das partições é automática: o contrato
  exige RLS + FORCE + policy em toda tabela com `relispartition`.

---

## 14. Solução de problemas

| Sintoma | Causa | Solução |
|---|---|---|
| Container `postgres` reinicia em loop | Volume montado em `/var/lib/postgresql/data`; o PostgreSQL 18 usa `/var/lib/postgresql` (diretório pai) | Corrija o volume em `docker-compose.yml` ou recrie com `npm run infra:reset` |
| Build falha em `/_global-error` com `useContext` nulo | `.env` define `NODE_ENV=development`, carregado pelo Next durante o build | Use `npm run build` (aplica `NODE_ENV=production`) — **não** rode `next build` direto |
| Build falha com "You are using the default secret" | `BETTER_AUTH_SECRET` ausente no momento do build | Defina a variável no `.env` (e nos `args` do Dockerfile em produção) |
| Rota nova responde **404** e o container parece saudável | O `--build` falhou e o Compose manteve o container anterior | Veja o log completo do build; confirme `docker images \| grep eventflow/web` e recrie |
| "Server Actions must be async functions" | Arquivo `'use server'` exporta função não-async | Torne a função `async` ou mova o utilitário para outro módulo |
| Tabela nova não retorna nada | RLS habilitada sem policy (fail-closed) | `npm run db:rls` → `npm run db:verify` |
| E2E derruba com HTTP 429 | Rate limiter do Better Auth | `RATE_LIMIT_ENABLED=false` no `.env` do container (desde a FASE 13 o contador é no Redis e vale entre instâncias) |
| `/api/metrics` responde **404** | Em produção, sem `METRICS_TOKEN`, o endpoint não existe de propósito | Defina `METRICS_TOKEN` no `.env` e consulte com `Authorization: Bearer <token>` |
| `npm run db:verify:pooling` falha com "connect ECONNREFUSED 6432" | O PgBouncer está no perfil `pooler` e não sobe por padrão | `docker compose --profile pooler up -d pooler` |
| Linhas de auditoria caem em `audit_logs_default` | Mês sem partição criada | Agende `npm run db:partitions` (host/cron); ele cria a partição e **move** as linhas da `DEFAULT` |
| `CREATE TABLE ... PARTITION OF ... FOR VALUES` falha com "bind message supplies 2 parameters" | O PostgreSQL não aceita parâmetro em DDL | Interpole o limite da partição como literal `'AAAA-MM-01'` |
| Certificado inválido na página pública | Chaves de assinatura diferentes entre web e worker | Use o mesmo `CERTIFICATE_HMAC_SECRET` (e `KEY_ID`) nos dois serviços |
| Seed falha com "nenhuma linha visível" | O seed precisa de contexto: ele usa `set_config` por tenant | Rode via `npm run db:seed` (nunca copie o SQL sem o contexto) |
| `docker compose up` sem MinIO | As imagens oficiais do MinIO foram removidas do Docker Hub/Quay (2025) | O projeto já usa a imagem da Chainguard + `docker/minio/Dockerfile.probe`; rode `docker compose build minio` |

---

## 15. Limitações conhecidas

Registradas nas dívidas técnicas de cada fase — nenhuma escondida. A lista, com o que cada
limitação significa na prática, está em [`docs/limitacoes.md`](docs/limitacoes.md); o
levantamento das dívidas abertas, em [`docs/dividas-tecnicas.md`](docs/dividas-tecnicas.md).
