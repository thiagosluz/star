# AGENTS.md — Protocolo de trabalho da Koveno

> **Este arquivo é o primeiro que uma sessão de agente deve ler.**
> Ele existe porque a memória durável deste projeto é o **repositório**, não a
> conversa: uma sessão nova não lembra de nada do chat anterior, mas encontra aqui o
> combinado de como trabalhar, o que verificar e onde as coisas estão.

---

## 1. O que é este projeto

**Koveno** (ex-**EventFlow**) — plataforma SaaS multi-tenant para eventos acadêmicos, corporativos e
comunitários: eventos e inscrições, submissão de trabalhos com avaliação por pares,
gamificação (XP, cartas, missões) e certificação com validação pública por QR Code.

**Estado atual:**

```text
Fases concluídas ........ 1 a 17, 21 a 25, **29 a 180** (**F56 a F180 entregues**)
Testes ................. **5700/5700** aprovados/total (Vitest: unit + integração, 400 arquivos) + **621/622** (Playwright E2E) + 1 skip
ADRs ................... 636 (numeração GLOBAL e sequencial — a próxima é ADR-637)
Permissões ............. 66 (11 papéis, 4 escopos)
Tabelas de tenant ...... 69 sob RLS + FORCE (+ as partições mensais de audit_logs)
Tabelas de plataforma .. job_runs, two_factor, identity_audit_logs e cookie_consents — sem RLS (ou sem tenant) e SEM acesso para a role de runtime (verificado no contrato)
Qualidade .............. ESLint 0 · tsc 0 · next build OK
```

Stack: Next.js 16 (App Router, Server Actions) · React 19 · PostgreSQL 18 com
Row-Level Security · Prisma 7 · Redis + BullMQ · MinIO · Tailwind 4 · Vitest · Playwright.

---

## 2. O PROTOCOLO DE FASES (leia antes de escrever código)

O projeto é construído em **fases numeradas**, com um contrato rígido:

```
┌─────────────────────────────────────────────────────────────────────────────┐
│  1. O humano define a fase (requisitos, entregáveis obrigatórios).          │
│  2. O agente entrega a fase COMPLETA:                                       │
│        • código (domínio → aplicação → interface)                           │
│        • testes (unitários + integração + E2E)                              │
│        • documentação em docs/fase-NN-*.md                                  │
│        • comandos exatos de verificação                                     │
│  3. O agente PARA e escreve: "Aguardando APROVADO: AVANÇAR".                │
│  4. Só com a string literal "APROVADO: AVANÇAR" a próxima fase começa.      │
└─────────────────────────────────────────────────────────────────────────────┘
```

**Regras que não se negociam:**

- **Nunca** gerar o sistema inteiro de uma vez, nem "adiantar" partes da fase
  seguinte sem autorização.
- **Nunca** iniciar uma fase nova sem a string de aprovação da anterior — mesmo que
  o pedido pareça implícito ("e agora?").
- Se a fase for interrompida (falha, reinício da máquina), **retomá-la e concluí-la**
  antes de qualquer outra coisa.
- Ao terminar: rodar a bateria de verificação da seção 4 e **reportar os números
  reais**, não os esperados.

### Documento de fase — estrutura esperada

`docs/fase-NN-<tema>.md` deve conter:

1. Sumário executivo com **tabela de entregas** e **números da fase** (arquivos,
   testes, migrações).
2. O problema mais difícil da fase e por que ele define o desenho.
3. Decisões técnicas explicadas (o "porquê", com alternativas descartadas).
4. **ADRs** — contexto, decisão, justificativa, consequências. Numeração global.
5. **Lições aprendidas** — tabela de defeitos REAIS encontrados por testes, com
   sintoma → causa raiz → correção. Sem inventar: só o que aconteceu.
6. **Evidência de verificação** — saída real dos comandos.
7. Comandos operacionais.
8. **Dívidas técnicas** e pontos de atenção.
9. **Checklist de aceite** com todos os requisitos marcados.

Depois de criar/atualizar uma fase: a linha nova vai em [`docs/indice.md`](docs/indice.md), a
capacidade nova em [`docs/capacidades.md`](docs/capacidades.md) e as contagens no `README.md`
(teto de 40 KB desde a F175; dívidas, 30 KB — o quitado vai para `docs/dividas-quitadas.md`).

**O teto deste arquivo: ~64.800 bytes.** O harness corta o `AGENTS.md` em **65.244 bytes** — e
o corte **apaga conteúdo em silêncio** (aconteceu na FASE 68: uma linha da tabela de fases
desapareceu, e o arquivo continuou válido, só menor do que deveria). Por isso quem atualiza o
estado **confere o tamanho no fim** (`(Get-Item AGENTS.md).Length`) e, se passar do teto, a
primeira opção é **mover o próximo bloco para o histórico**, não condensar: o mais antigo ainda
na tabela da §9 vai para [`docs/fases-historico.md`](docs/fases-historico.md), que guarda as
fases **1 a 25**, **29 a 30**, **31 a 35**, **36 a 42**, **43 a 49**, **50 a 59**, **60**, **61 a 62**, **63 a 65**, **66 a 67**, **68 a 69**, **70 a 71**, **72 a 74**, **75 a 76**, **77 a 78**, **79 a 80**, **81 a 82**, **83** (FASE 101), **84** (FASE 102), **85** (FASE 103), **86** (FASE 104), **87** (FASE 106), **88** (FASE 107), **89** (FASE 108), **90 a 91** (FASE 109), **92 a 93** (FASE 110), **94 a 95** (FASE 111), **96 a 97** (FASE 113), **98 a 99** (FASE 114) **100** (FASE 115), **101** (FASE 116), **102** (FASE 117), **103** (FASE 118), **104** (FASE 119), **105** (FASE 122), **106** (FASE 123), **107** (FASE 124), **108** (FASE 125), **109** (FASE 126), **110** (FASE 127), **111** (FASE 128), **112** (FASE 130), **113** (FASE 131), **114** (FASE 132), **115** (FASE 133), **116** (FASE 134), **117** (FASE 135), **118** (FASE 136), **119** (FASE 137), **120** (FASE 138), **121** (FASE 139), **122** (FASE 140), **123** (FASE 144), **124** (FASE 146), **125** (FASE 147), **126** (FASE 148), **127** (FASE 149), **128** (FASE 150), **129** (FASE 151), **130** (FASE 152), **131** (FASE 153), **132** (FASE 154), **133** (FASE 155), **134** (FASE 156), **135** (FASE 157), **136** (FASE 158), **137** (FASE 159), **138** (FASE 160), **139** (FASE 161), **140** (FASE 162), **141** (FASE 163), **142** (FASE 164), **143** (FASE 165), **144** (FASE 166), **145** (FASE 167), **146** (FASE 168), **147** (FASE 169), **148** (FASE 170), **149** (FASE 171) **150** (FASE 172), **151** (FASE 173), **152** (FASE 174), **153** (FASE 175), **154** (FASE 178) e **155** (FASE 179),
movidas como estavam — o cabeçalho de lá registra cada movimento e o byte count —
e a **§9 carrega a tabela corrente**
(as fases recentes) + o ponteiro para o histórico. Condensar **apaga detalhe**; mover
**preserva**. Só quando não der para mover é que se **condensa a linha mais antiga ainda na tabela** —
corte em ~300 caracteres, num limite de palavra, fechando a linha com ` … | ✅ |` —, e o
registro completo do que foi condensado segue no `docs/fase-NN-*.md` e no `README.md`.

---

## 3. Convenções de código

| Regra | Detalhe |
|---|---|
| **Idioma** | Português em código, comentários, mensagens de erro, documentação e UI (produto para instituições brasileiras) |
| **Comentários** | Explicam **POR QUE**, nunca "o que". O código já diz o que faz. Comentário que só repete o código é ruído — e é removido |
| **Domínio puro** | `src/domain/**` não importa Prisma nem Next. Regras são funções puras, testáveis sem infraestrutura |
| **Sem `any`** | Tipos explícitos; uniões de string espelham os enums do schema (o domínio não importa o ORM) |
| **Erros como valor** | Serviços devolvem `{ ok: true, ... } | { ok: false, code, message, details? }` — não lançam para o chamador |
| **Comentários de bloco** | Decisões não óbvias ganham um bloco `// ───` explicando a armadilha evitada |
| **Nomes de arquivo** | `kebab-case.ts`; domínio em `src/domain/<área>/<área>-rules.ts` |
| **Seed** | `prisma/seed.ts` executa os **serviços reais** (não grava à mão) para que o dado de demonstração nasça consistente |

---

## 4. Bateria de verificação (rodar SEMPRE antes de declarar concluído)

```bash
npm run lint          # esperado: 0 erros, 0 warnings
npm run typecheck     # esperado: 0 erros
npm test              # esperado: 5700/5700 (400 arquivos). A suíte INTEIRA, toda fase:
                      # reporte aprovados/TOTAL — recorte por arquivo não é evidência (F168)
npm run build         # esperado: "Compiled successfully" e a rota nova listada
npm run db:verify     # esperado: "Contrato íntegro." (inclui: nenhuma tabela de plataforma
                      #           alcançável pela role de runtime)
npm run db:verify:isolation   # esperado: "9/9 verificações passaram."
npm run db:partitions         # esperado: partições do mês atual e dos seguintes já criadas

# Pooling (opcional, exige o perfil `pooler` no ar) — rode com a árvore PARADA
# (armadilha 85: ele escolhe os tenants por conta própria e o cleanup do E2E apaga um deles):
docker compose --profile pooler up -d pooler
npm run db:verify:pooling     # esperado: "Pooling íntegro: contexto por transação preservado sob PgBouncer."

# E2E exige o container rodando o código NOVO:
docker compose --profile app up -d --build web worker
docker images | grep eventflow/web        # conferir que a imagem é recente
npm run test:e2e      # esperado: **621 passando + 1 skip**; nenhum vermelho
```

**Armadilha crítica de verificação:** se o `--build` falhar, o `docker compose`
**mantém o container anterior no ar** e o E2E passa a medir código que não existe.
Um `docker compose ps` dizendo "healthy" **não prova** que a imagem é a nova. Por
isso: (a) leia a saída completa do build, (b) confirme a data da imagem,
(c) confirme que a rota nova responde (307/200, não 404).

---

## 5. Armadilhas conhecidas (custaram depuração real)

> **A tabela COMPLETA — 107 armadilhas, cada uma com sintoma, causa raiz e correção — vive em
> [`docs/armadilhas.md`](docs/armadilhas.md)**, e a seção 10 manda lê-la antes de mexer em
> qualquer coisa. Os números são estáveis e citados no código e nos documentos de fase — não
> renumere. As duas mais recentes, como amostra do que a regra protege:

* **100 — Satori exige `display: flex` em `<div>` com mais de um filho**: `Conquistada por {nome}`
  são DOIS nós, a rota de imagem responde 500 e a prévia do link nasce vazia. O erro não aparece no
  `build` nem no `tsc`; o E2E **baixa o `og:image`** anunciado na página, e é isso que prende.
* **101 — O provisionamento RELIGA o privilégio que a migração revogou**: o `db:rls` (parte de
  `db:setup`) concede CRUD em TODAS as tabelas e depois revoga as restritas — e a lista tinha só
  `job_runs`, então a tabela da semente TOTP voltava a ser alcançável pela role de runtime a cada
  subida. Corrigir caso a caso garante que o próximo caso volte: a lista sai da FONTE ÚNICA
  (`PLATFORM_ONLY_TABLES` + `IDENTITY_ONLY_TABLES`) e um teste catraca a prende.

---

## 6. Ambiente e acesso

```bash
cp .env.example .env
npm install
docker compose up -d            # postgres, redis, minio (+ provisionamento de buckets)
npm run db:setup                # migrate + rls + verify + isolation + seed
npm run dev                     # http://localhost:3000
docker compose --profile app up -d --build   # + web e worker (certificados e e-mails)
docker compose --profile pooler up -d pooler # + PgBouncer (opcional, porta 6432)
docker compose --profile backup up -d        # + backup (exige BACKUP_*; runbook em docs/fase-170-operacao.md §7)
```

Portas: **3000** app · **5432** postgres · **6379** redis · **6380** redis do cache · **9000/9001** MinIO ·
**6432** PgBouncer (perfil `pooler`, opcional).

### Observabilidade (FASE 13)

`/api/metrics` expõe métricas no formato Prometheus. **Sem `METRICS_TOKEN` definido, em produção,
o endpoint responde 404** — de propósito (em desenvolvimento responde 200, para inspeção local).
As métricas são de cada processo e o primário as soma (`WEB_PROCESSES`, F171): o Proxy conta requisição por rota/método/status
(o slug do tenant vira curinga) e o scrape lê `getJobCounts()`/`getWorkersCount()` do BullMQ —
é assim que se sabe se o worker está vivo. O log estruturado redige senha/token e mascara
e-mail.

### PgBouncer (FASE 13)

Pool em modo **transação**: seguro porque o contexto de tenant é `SET LOCAL` (invariante nº 2) e o
projeto não usa recurso de sessão (advisory lock, `LISTEN`/`NOTIFY`, prepared statement nomeado).
Prova: `npm run db:verify:pooling`.

### Partições da auditoria (FASE 13 · operação desde a FASE 36)

`audit_logs` é particionada por mês em `createdAt`, com partição `DEFAULT` para que gravar
auditoria nunca falhe. **Quem mantém é a rotina `audit-partitions` do WORKER** (diária às 3h,
registrada em `job_runs`): cria o mês atual e os seguintes e resgata o que caiu na `DEFAULT`,
aplicando RLS + FORCE e concessões em cada partição nova. A CLI `npm run db:partitions` chama o
MESMO serviço. Retenção é `DROP TABLE audit_logs_<AAAA_MM>` — decisão em aberto (dívida B8): a
manutenção **cria** e nunca **apaga**.

### Inspeção antivírus (FASE 36)

O arquivo de terceiro passa por inspeção antes de ser servido ao comitê, **quando a inspeção está
ligada**. O driver padrão é `none` — **não inspecionar** —, e aí o arquivo nasce `SKIPPED` ("não
inspecionado"), é servido normalmente e a tela diz isso.

```bash
docker compose --profile av up -d clamav   # perfil próprio; ~1 GB de assinaturas
# .env: SCAN_DRIVER=clamav · CLAMAV_HOST=clamav · CLAMAV_PORT=3310
```

Três regras que quebram fácil: **`INFECTED` nunca é servido** (nem com a inspeção desligada
depois); **`PENDING` só é bloqueado ENQUANTO a inspeção está ligada** (sem inspeção, o estado
honesto é `SKIPPED`); e **inspeção indisponível NÃO é veredito** — o arquivo segue `PENDING` para
a próxima passada. O portão vale onde a aplicação media os bytes (submissão e material de
palestrante) e **não** em `media_assets`, bucket público (ADR-187).

### Rotinas automáticas (FASE 36)

As cinco rotinas — prazos de parecer, presenças em aberto, confirmação de vaga, inspeção de
arquivos e partições — abrem e fecham um registro em `job_runs`.

```bash
# /superadmin/rotinas  → catálogo, saúde, histórico e "Executar agora"
psql "$DATABASE_URL" -c 'SELECT job, status, trigger, items, error FROM job_runs ORDER BY "startedAt" DESC LIMIT 20'
```

Quatro regras que quebram fácil: **a linha em `job_runs` é o registro E a reserva** (índice único
parcial `WHERE status = 'RUNNING'`, e **não** advisory lock — o PgBouncer em transação não preserva
lock de sessão, ADR-183); **execução órfã tem prazo de validade** (meia hora; sem isso o worker que
morre trava a rotina para sempre); **a tela lê o CATÁLOGO, não as execuções** (ADR-184); e **o atraso
é medido contra a cadência da rotina** (ADR-185). O botão do painel **enfileira** e responde na hora: quem
roda é o worker (ADR-186). `job_runs` é **tabela de plataforma**: sem RLS e **sem privilégio para
a role de runtime**, com a revogação em `docker/postgres/init/00-roles.sql` e a verificação de
contrato reprovando se ela voltar (ADR-191, armadilhas 82–83).


### Quotas e planos (FASE 14)

O plano da instituição define **três** quotas, e `planQuotas(plan)` é a fonte única
(o provisionamento já nasceu errado uma vez por não gravar `maxStorageBytes`):
eventos, **membros da equipe** e armazenamento — **todas aplicadas** desde a FASE 21.
A quota de membros conta vínculos `kind = MEMBER` com situação `ACTIVE` ou `INVITED`
— **participante de evento não consome quota**, senão um evento de 300 pessoas
estouraria o plano gratuito sozinho.

```
Painel de governança ....... /superadmin/tenants/<id>  → "Plano e quotas" e "Vincular membro"
Instituição ................ /t/<slug>/administracao/equipe  (tenant:member:invite)
```

Vincular quem **já tem conta** é ato de PLATAFORMA (`addTenantMember`), e é onde a quota
é aplicada; convidar quem não tem conta é a F15 (Comunicação), porque exige e-mail e
prova de posse do endereço. `MembershipKind` (`MEMBER` × `PARTICIPANT`) é o que separa
equipe de público — regra pura em `src/domain/tenancy/membership-rules.ts`, com a
mesma função usada pela migração de backfill e pelo seed de teste.

### Membros e armazenamento (FASE 21)

A FASE 14 vinculava membro; a FASE 21 fecha o ciclo — **trocar papéis** e **remover** pela
tela de equipe, e a quota de armazenamento **aplicada** de verdade em todo envio.

```
Equipe ................. /t/<slug>/administracao/equipe  → coluna "Ações" (papéis e remoção)
Armazenamento .......... /t/<slug>/administracao         → seção "Armazenamento"
```

Quatro regras que quebram fácil: **a decisão de papéis recebe `RoleRef = { role, scope }`**,
nunca só o NOME do papel — `REVIEWER` por EVENTO tem o mesmo nome do papel de instituição e
seria revogado em silêncio (ADR-132 / armadilha 52); **a remoção é LÓGICA** (`status =
'REMOVED'` + `deletedAt`, com **todas** as concessões revogadas por `revokedAt`, em qualquer
escopo) e as guardas são conferidas **nesta ordem**: SELF antes de LAST_OWNER, senão quem se
remove por último recebe a mensagem errada (ADR-133); **a quota mede TUDO o que a instituição
guarda** — submissão, mídia, material de palestrante e certificado — e **bloqueia só o
upload novo**, nunca a emissão de certificado: o documento do participante não pode depender
da decisão de armazenamento da instituição (ADR-131); e a conferência acontece **antes de
assinar a URL de upload** nos três caminhos (submissão, mídia, material), com desconto do
arquivo substituído no rascunho — código `QUOTA_EXCEEDED`.

**Manter o RBAC como está é decisão, não esquecimento:** `OWNER` tem `tenant:role:assign`,
`ADMIN` só tem `tenant:member:remove`. Trocar papéis é ato de dono; a tela esconde o que a
action recusaria.


### Crachá

O crachá passou a existir de verdade — a coluna `registrations.badgeToken` era **lida por todos
e escrita por ninguém** (não havia emissão) — e o sistema separou dois fatos que estavam
misturados: **chegar ao evento** e **estar na atividade**.

```
Crachás ................. /t/<slug>/credenciamento/crachas?evento=<eventId>
                           → emitir (individual/em massa), imprimir a folha, revogar
Folha em PDF ............ /api/t/<slug>/credenciamento/crachas/folha?eventId=<id>
                           → A4, 8 por página: QR + CÓDIGO do crachá + NOME
Balcão (modo monitor) ... /t/<slug>/credenciamento?evento=<eventId>
                           → contexto (portaria × atividade) + câmera/leitor USB/digitação
Crachá do participante .. /t/<slug>/meu-cracha?evento=<eventId>
```

Cinco regras que quebram fácil: **o crachá é da PESSOA no evento** (um código por par evento ×
pessoa em `event_credentials`), e é o **CONTEXTO da leitura** que decide onde o fato é gravado
(ADR-148) — com o código na inscrição, quem tivesse evento + 2 minicursos teria três crachás;
**chegada ≠ frequência** (ADR-149): a portaria grava com `activityId` nulo, a atividade grava
**uma sessão por visita** (entrada, saída, minutos) e a chave de idempotência é a SESSÃO, nunca a
inscrição — usar `checkIn` na 2ª visita respondia "já credenciado" e a tarde da pessoa
desaparecia; **os minutos têm teto no fim da ATIVIDADE** (ADR-150); **leitura fora da inscrição
registra e AVISA** (ADR-151) — a presença existe, o XP não; e **o QR carrega só o código**
(ADR-152), sem dado pessoal.

### Central do participante

A instituição só via pessoas **por evento**; esta fase deu a visão da PESSOA — e um canal de
comunicação com ela dentro da plataforma.

```
Diretório ............... /t/<slug>/participantes?busca=&evento=&certificado=1&presente=1&pagina=
                           → abrir ficha · enviar recado (seleção) · exportar CSV
Ficha 360 ............... /t/<slug>/participantes/<userId>
Panorama ................ /t/<slug>/panorama?periodo=ALL|30D|90D|YEAR|CUSTOM&de=&ate=
Caixa de entrada ........ /t/<slug>/minhas-mensagens        (participante)
Exportação CSV .......... /api/t/<slug>/participantes/exportar?<mesmos filtros>
```

Cinco regras que quebram fácil: **quem é participante é uma UNIÃO** (vínculo `PARTICIPANT` ∪
qualquer inscrição) — olhar só um lado esconde gente real —, e a ficha confere o pertencimento
antes de ler qualquer seção (o `user` é global: a RLS não o protege); **a leitura da ficha entra
na trilha** (`AuditAction.READ`, criada aqui) e o e-mail sai **mascarado na lista**, completo só
na ficha; **o recado é o FATO e o e-mail é consequência** — a mensagem nasce em
`participant_messages` e o e-mail sai pelo outbox com `dedupeKey` do ID DA MENSAGEM, então falha
de provedor não apaga a comunicação; **a caixa de entrada é aberta por POSSE** (o `userId` vem da
sessão) enquanto ENVIAR exige `participant:message`; e **`null` não é `0`** — taxa de
comparecimento e média de minutos vêm `null` sem denominador, e a tela mostra "—".


### Chamadas de propostas (FASE 33)

A chamada deixou de ser UMA (a janela do evento) e de servir só ao artigo: cada chamada tem
tipo, texto, janela, cegueira, rubrica e limite por autor próprios — e a proposta entra pelo
MESMO motor de avaliação da FASE 4.

```
Painel .................. /t/<slug>/administracao/eventos/<eventId>/chamadas
                           → criar/editar/publicar/despublicar/excluir (event:manage),
                             rubrica própria da chamada, e as propostas recebidas
Formulário público ...... /t/<slug>/eventos/<eventSlug>/chamada/<callSlug>
                           → ler é público; enviar exige sessão (login/signup com volta)
Bloco na página ......... "Chamadas de propostas" no editor de blocos (FASE 17)
Aceite .................. /t/<slug>/comite/<submissionId> → "Protocolo de aceite"
```

Cinco regras que quebram fácil: **a chamada é ENTIDADE, não trilha** (a trilha é o eixo
temático e é permanente; a chamada é temporária e pode não ter tema — ADR-158); **a
precedência da rubrica e da cegueira é CHAMADA → TRILHA → PADRÃO**
(`resolveEffectiveRubric`), usada pelos três caminhos — sem ela a rubrica da chamada seria
coluna sem leitor (armadilha 75); **fora da ciência (`PAPER`/`POSTER` são científicos)
trilha não é obrigatória e "sem arquivo" é AVISO, não bloqueio** (ADR-162); **a proposta É
uma `Submission`** (`callId` nulável + `proposalData` JSON) e o **limite por autor conta
NESTA chamada** (ADR-161/164); e **o aceite registra a decisão pelo motor do comitê e trata
criar a atividade e convidar o palestrante como ESCOLHAS do organizador** — a atividade
nasce com a carga horária DECLARADA na proposta e a agenda é da organização, e a falha dela
não desfaz a decisão (vira aviso) — ADR-165/166. O convite por e-mail quita a dívida
**E25** (ADR-167).

A página pública lê a chamada na RENDERIZAÇÃO (o bloco guarda só decoração e o filtro
"incluir encerradas") — copiá-la para o bloco mentiria sobre o prazo no dia seguinte (ADR-168).

### Vaga com prazo

A inscrição deixou de ser um ato único: quando a atividade cobra algo para valer (taxa,
doação, item), a vaga fica **RETIDA** até a equipe registrar a confirmação — e vence sozinha.

```
Escolha do organizador .... Programação → criar/editar atividade → "Confirmação de vaga"
                              (Automática × Exige confirmação · prazo 1–30 dias ·
                               o que é preciso · onde confirmar)
Fila da equipe ............ /t/<slug>/administracao/eventos/<eventId>/confirmacoes
Participante .............. /t/<slug>/minhas-inscricoes (prazo, checklist e local, SEM botão)
Relógio (produção) ........ npm run registrations:expire [-- --lembretes] [-- --agora=<ISO>]
                              + job do worker de hora em hora
```

Cinco regras que quebram fácil: **a inscrição `PENDING` RETÉM a vaga** — da atividade **e** o
lugar no evento (ADR-171); **quem confirma é a EQUIPE**, então o aviso ao participante é
INSTRUÇÃO e a transição é `updateMany` condicional (ADR-172); **o prazo é por inscrição, no fuso
do evento, vencendo às 23:59 do dia local**, com o rótulo pronto do serviço (ADR-173);
**`REQUIRED` exige dizer o que e onde**, e desligar a política com pendentes é RECUSADO (ADR-174);
e **a liberação é idempotente e promove o próximo na MESMA transação** (ADR-175/178). Os cinco
avisos saem por e-mail **e** na caixa de entrada com a mesma `dedupeKey` do fato (ADR-176). A fila
ordena por **urgência**, não por agenda (ADR-177 / armadilha 80).

### Crachá em etiqueta e impressora térmica · Confirmação por item (FASE 37)

A impressão deixou de ser só a folha A4 para recortar, e a confirmação de vaga deixou de ser do
conjunto: cada exigência tem estado próprio, e a vaga se confirma quando as obrigatórias acabam
— pelo mesmo caminho que a equipe usaria.

```
Etiquetas e térmica .... /t/<slug>/credenciamento/crachas → "Etiqueta adesiva e impressora
                          térmica (medidas)" (grade da folha e rolo, editáveis)
Rota ................... GET /api/t/<slug>/credenciamento/crachas/impressao?eventId=<id>
                          &formato=etiquetas|zpl + as medidas (ou userIds) na query
Balcão (item por item) . /t/<slug>/administracao/eventos/<eventId>/confirmacoes
Participante ........... /t/<slug>/minhas-inscricoes (checklist com estado, SEM botão)
```

Quatro regras que quebram fácil: **a geometria é DADO, não constante** — folhas e rolos variam
por modelo, então mm é a fonte e o padrão é 3 × 8 de 63,5 × 33,9 mm (A4) e 203 dpi · 100 × 50 mm
(ADR-192); **medida que o sistema não entende é RECUSADA**, não substituída: DPI fora de
{203, 300} imprimiria a etiqueta fisicamente menor (ADR-193 / armadilha 87); **o nome sai INTEIRO
no ZPL** (ADR-194/195); e **o checklist é SNAPSHOT da inscrição**, criado na inscrição retida **e**
na promoção da lista de espera — a vaga continua sendo `registrations.status`, confirmada por
`confirmRegistration` quando as obrigatórias acabam, com `WAIVED` valendo como resolvido
(ADR-196…199).

### Quadro de demandas internas do evento (FASE 38)

O trabalho da EQUIPE ganhou lugar: um quadro por evento
(`/t/<slug>/administracao/eventos/<eventId>/demandas`, com `/equipes` ao lado), com colunas
configuráveis, cartões com responsáveis, prazo, equipe, conversa e histórico. **Não confunda
com a Programação**: "atividade" é a sessão com sala, vagas e presença; a demanda é o trabalho
da organização. A rotina `demand-due` avisa os prazos de hora em hora.

Cinco regras que quebram fácil: **a coluna é o estado e `isDone` é DADO** — renomear
"Concluído" não pode zerar o histórico (ADR-201); **mover é escrita CONDICIONAL** pelo que a tela
viu, e o segundo movimento recebe `ALREADY_MOVED` (ADR-203); **a posição não é única** e reordenar
reescreve o bloco de 10 em 10 (ADR-202); **o prazo é o fim do DIA local do evento** e "vence hoje"
não é atrasado (ADR-207); e **a menção é LINHA, não texto procurado** (ADR-204). Quem é atribuído
é **vínculo `MEMBER` ativo** (ADR-205) e o **líder da equipe** é DADO (`isLead`, um por equipe por
índice único parcial — ADR-206). O quadro **funciona sem JavaScript**: quitou a METADE da **E50**.

### Rubrica com número livre de critérios (FASE 39)

O organizador escolhe **quantos critérios** a rubrica tem — de **1 a 12** (ADR-214) — na chamada e
na **trilha**, que ganhou **tela de edição** (antes a trilha nunca podia ser editada). Quatro
regras: **a chave do critério é DERIVADA do rótulo**, e a chave já gravada é PRESERVADA quando o
formulário a manda — renomear o rótulo não pode invalidar o parecer que a referencia (ADR-213);
**a rubrica CONGELA no primeiro parecer** (chaves, pesos e notas máximas; rótulo, descrição e
ORDEM seguem livres — ADR-215/216) e a comparação usa a rubrica **EFETIVA** (CHAMADA → TRILHA →
PADRÃO); **o editor funciona sem JavaScript** (12 linhas no `<noscript>`, linha sem rótulo
descartada — ADR-218); e **peso ou nota que não é número cai no padrão**, em vez de virar `NaN`.

### Editor visual do certificado (FASE 40)

O desenho do certificado deixou de ser código: **arte de fundo** da instituição e elementos
posicionados em **milímetros**, com o texto montado por **variáveis**.

```
Modelos ..... /t/<slug>/administracao/certificados/modelos  (galeria, editor e prévia)
```

Quatro regras que quebram fácil: **o desenho é DADO e vive CONGELADO no certificado**
(`layoutSnapshot` + as variáveis de conteúdo gravadas na emissão — editar o modelo não muda
documento emitido); **o documento tem VERSÃO** — com layout é a 2, sem layout continua a 1, e a
versão é DERIVADA do snapshot, nunca uma coluna; **a arte entra no PDF como está**
(`/DCTDecode`, sem recomprimir) e a orientação EXIF vira matriz, com CMYK e progressivo
RECUSADOS (a régua da armadilha 87); e **sem modelo configurado vale o desenho fixo da FASE
6** — o editor é opt-in. A precedência é EVENTO+TIPO → EVENTO → INSTITUIÇÃO+TIPO → INSTITUIÇÃO
→ padrão, com UM modelo por combinação garantido por índices únicos parciais.



### Comunicação (FASE 15)

O e-mail transacional saiu do papel: **Resend** atrás de um driver com o padrão em **não
enviar**, fila `emails` no BullMQ e um **outbox** (`email_messages`) que guarda o assunto,
o HTML e o texto de cada mensagem **antes** da entrega.

```
Fila e entrega .......... src/lib/communication/{mailer,email-queue,email-service}.ts
Templates (23) .......... src/domain/communication/email-templates.ts   (funções puras)
Convite de equipe ....... /t/<slug>/administracao/equipe   → /t/<slug>/convite?codigo=<TOKEN>
Caixa de saída .......... /t/<slug>/administracao/comunicacao   (communication:read)
Confirmação de e-mail ... /verificacao  (destino do link; sem login)
```

Quatro regras que quebram fácil: **o driver só é `resend` com declaração explícita** (ou
produção com chave) — em qualquer outro caso `log` grava e não envia, e
`EMAIL_DRIVER=resend` **sem** chave falha com o motivo escrito em vez de cair para `log`
(ADR-128); **o HTML é gravado no enfileiramento** e o `dedupeKey` (único) carrega o FATO,
não o momento — é o que impede a mesma conquista de virar duas mensagens; **o convite é
promessa, não vínculo** (`tenant_invitations`, token só como SHA-256, um PENDENTE por
endereço por índice parcial, `MEMBER` + papel criados **no aceite**, onde a quota do plano
é aplicada — ADR-127); e **nenhuma notificação lança** (D3/D5/D6 são disparadas do serviço
que já conhece o fato, **fora** da transação — ADR-129).

A conta do Resend **ainda não tem domínio verificado**: o remetente tem de ser
`onboarding@resend.dev` e a entrega só alcança o endereço dono da conta (qualquer outro volta
403, falha DEFINITIVA visível em "Falhas"). O driver `log` é o modo de desenvolvimento e de
teste — a suíte **força** `log`, para uma chave real no `.env` nunca disparar e-mail de teste.

### Carta premium e compartilhamento (FASE 48)

```
Álbum ................. /t/<slug>/cartas            → inclina sob o ponteiro
A carta ............... /t/<slug>/cartas/<slug>     → palco 3D, ficha, destaque, link
Link público .......... /t/<slug>/carta/<TOKEN>     → só a carta, sem sessão (+ og:image)
Opt-in ................ /t/<slug>/administracao/cartas → brilho, inclinação, arte do verso
```

Quatro regras: **a apresentação é DADO no `art`** (`holo`, `sheen`, `tilt`, `backUrl`), então carta
gravada antes da fase não muda e não há migração de dado; **o efeito é enfeite** — sem JavaScript e
com movimento reduzido a carta e a ficha continuam na página, e a ficha sai do MESMO
`cardBackContent` que o verso; **foil acende o brilho sozinho** e a raridade não mexe na
intensidade; e **o link é POR CARTA**, com token SELADO (AES-GCM: o dono reexibe, o banco sozinho
não abre), índice por SHA-256, revogação imediata e o nome pela régua da FASE 44. A prévia do link
é imagem vetorial gerada no servidor (`next/og`).

### Exportação com prazo e trilha de identidade (FASE 49)

```
Diretório ....... /t/<slug>/participantes → "Gerar exportação" (+ "Exportações recentes")
Contatos ........ patrocínio → "Exportar contatos (CSV)"    (mesmo prazo e mesma marca)
Download ........ GET /api/t/<slug>/exportacoes/<exportId>/arquivo   (sessão; 410 se vencida)
Auditoria ....... /superadmin/auditoria  → governança + segurança das contas
Histórico ....... /conta → "Segurança e acessos"
```

Quatro regras: **o arquivo não é guardado** — o que expira é o direito de baixar de novo;
**a marca d'água vai no topo E em cada linha** (a cópia de uma linha sobrevive) e sempre na
ÚLTIMA coluna, porque a ordem das colunas do dado é contrato; **o download é por SESSÃO, não
por link assinado** (a fase existe para saber quem baixou); e **a trilha de identidade não tem
`tenantId`** — a proteção é o PRIVILÉGIO (armadilha 101) e ela **nunca grava segredo**.

### Mutirão de dívidas II (FASE 50)

```
Equipe .......... /t/<slug>/administracao/equipe → "Converter em participante"
Quadro .......... Alt + ↑/↓ reordena na coluna · ?cartoes=N ajusta a janela
Certificado ..... setas movem a caixa (1 mm; Shift = 10 mm) no palco
Acessibilidade ... npx playwright test tests/e2e/accessibility.spec.ts  (WCAG AA)
```

Quatro regras: **sair da equipe não é perder o acesso de participante** (o vínculo vira
`PARTICIPANT` e as inscrições, certificados e cartas continuam); **cancelar devolve o XP** por
lançamento no livro-razão (append-only) e **quem cancelou pode voltar** — a regra de "inscrição
viva" é a MESMA do índice parcial do banco (armadilha 103); **o checksum da conferência é o do
STORAGE** (armadilha 102) — metadado declarado pelo cliente seria tautologia; e **o que a tela
esconde, ela anuncia** (coluna truncada mostra "N de M" e o caminho para ver o resto).

### Mutirão de dívidas III (FASE 51)

```
Carta .......... /t/<slug>/cartas/<cardSlug> → "Compartilhar" (prazo, aberturas, histórico)
Rascunho ....... /t/<slug>/submissoes/<id>  → campo "Trilha" (só sem parecer/atribuição)
Sorteios ....... /t/<slug>/administracao/eventos/<eventId>/sorteios → interruptor do telão
Equipes ........ /t/<slug>/administracao/eventos/<eventId>/equipes → ordem ↑/↓
Acervo ......... .../pagina/midia?busca=&tipo=&evento=&emUso=1
Arquivados ..... /t/<slug>/administracao/cartas?arquivados=1  (e /missoes)
Certificados ... /validar/lote   (até 50 códigos por consulta)
```

Quatro regras: **a integridade faz parte da autenticidade** — a assinatura entrou no veredito
público e no download (conteúdo alterado responde `TAMPERED` e não é baixável; certificado sem
assinatura gravada é "não verificável", não adulterado); **cada dívida de alcance usou a régua
que já existia** (a restauração usa as permissões e a trilha da exclusão; os filtros usam o
`collectUsages` da própria tela; a ordem das equipes usa a reescrita da FASE 38; o lote chama a
mesma validação de um código); **o que a tela esconde, ela anuncia** (arquivados com data e autor,
"N de M" no acervo, "ninguém baixou ainda" na exportação); e **a trilha do rascunho só troca
enquanto nada depende dela** — depois, a resposta diz que é do comitê.

### Fechar o que abrimos (FASE 52)

```
Aviso .......... dois tons medidos: `warning-strong` (#92400e) no claro, `-on-dark` (#fcd34d) no telão
Acessibilidade . npx playwright test tests/e2e/accessibility.spec.ts   (SEM isenções)
Landmark ....... um único <main> por tela — a casca deixou de ser o landmark
Crachá ......... /t/<slug>/credenciamento/crachas → emissão à mão aceita inscrição ∪ vínculo
```

Quatro regras: **não existe um tom de aviso que sirva às duas superfícies** (2,89:1 no painel
claro e 4,15:1 no telão escuro com o mesmo `#d97706`) — a escolha é **medida** e presa por
catraca que lê o CSS e calcula o contraste do WCAG; **a casca não é o landmark** (o `<main>` é o
conteúdo da tela, e a auditoria das 82 páginas achou 16 sem nenhum — dívida I2); **a emissão à
mão usa a população da TELA** (`registration` ∪ `user_tenant_profile`): a secretaria escolhia a
pessoa inscrita e recebia "nenhum participante"; e **teste que interage com formulário
controlado precisa da prova de que o React assumiu** — a caixa marcada no DOM e vazia no estado
envia o formulário vazio (armadilha 106).


### Painel de prontidão e áreas do evento (FASE 53)

```
Prontidão ..... /t/<slug>/administracao/eventos/<eventId> → o que falta para o evento ficar pronto
Áreas ......... a mesma tela: grade de cartões em Configurar · Vitrine · Operar · Resultado
Vitrine ....... Editar página (o editor) × Ver página pública (o site, outra aba)
Regras ........ npx vitest run tests/unit/f53-prontidao-e-areas.test.ts
Navegador ..... npx playwright test tests/e2e/f53-painel-e-areas.spec.ts
```

Quatro regras: **a prontidão é REGRA DE DOMÍNIO com alvo declarado** (o que falta, por que
importa, com que gravidade e onde se resolve — provado sem navegador); **pendência que não é
acionável não entra** (trilha só com chamada científica publicada, patrocínio nunca,
programação e inscrição vazias só depois que o evento está no ar) — painel que acusa o que
não importa ensina a ser ignorado; **o painel é LEITURA do que a tela já carrega** (nenhuma
consulta nova: é impossível divergir do que está logo abaixo); e **a navegação do evento NÃO
vira casco** — o casco lateral foi tentado nesta mesma fase, rejeitado no uso e desfeito
(ADR-297): quem já tem sidebar não ganha um segundo.
### Selo de contagem nos cartões (FASE 54)

```
Selo .......... /t/<slug>/administracao/eventos/<eventId> → "3 chamadas", "nenhuma vaga retida"
Contagem ...... src/lib/events/event-area-counts.ts (uma leitura, por EVENTO, só o que vale)
Frase ......... src/domain/events/event-areas.ts → eventAreaMetric (zero ≠ null)
Regras ........ npx vitest run tests/unit/f54-selo-de-contagem.test.ts
Banco ......... npx vitest run tests/integration/f54-area-counts.test.ts
```

Duas regras: **zero e `null` são coisas diferentes** — zero é "contei e não há" e aparece no selo
("nenhuma chamada"); `null` é "não contei" e o cartão sai **sem selo**, porque afirmar um número não
conferido é pior do que não afirmar nada; e **fato contado pela tela não é recontado pelo serviço** —
as vagas retidas vêm do número que a página já calculou (o serviço devolve `null` ali, com teste
prendendo), senão o selo e o painel de prontidão poderiam divergir no dia seguinte.
### As seções da raiz viram páginas (FASE 55)

```
Reconhecimento ... /t/<slug>/administracao/eventos/<eventId>/reconhecimento   (CARD_GRANT)
Dados do evento ... /t/<slug>/administracao/eventos/<eventId>/dados            (EVENT_UPDATE)
Salas ............ /t/<slug>/administracao/eventos/<eventId>/salas            (EVENT_UPDATE)
Programação ...... /t/<slug>/administracao/eventos/<eventId>/programacao    (EVENT_UPDATE)
Cartões .......... identificador estável: `legacyTestId ?? event-area-<id>`
Navegador ........ npx playwright test tests/e2e/f53-painel-e-areas.spec.ts
```

**Cada área da raiz é um cartão que leva a uma tela** — nada volta a ser sanfona embutida
(ADR-301); **mover uma seção não muda o `data-testid` dela** (ADR-302) e a ordem das fatias é por
ENTRELAÇAMENTO (ADR-303). **As quatro fatias estão entregues.**

### Contas do seed — **não têm senha**

`ana@`, `bruno@`, `carla@`, `diego@example.test` existem para exercitar RBAC e tenancy;
elas **não têm linha em `account`**, então login por senha falha — é intencional. Para
usá-las na interface: crie uma conta em `/signup`, vincule-a (`user_tenant_profiles`, `status =
ACTIVE`, com `tenantId`) e conceda um papel (`role_assignments`) — o caminho rápido é
`tests/e2e/helpers.ts`.

### Contas de teste com senha

`npm run db:seed:dev` cria **16 contas** `@eventflow.test` (uma por perfil, mais os estados de borda; nomes e papéis em `docs/contas-de-teste.md`), com a senha de `SEED_TEST_PASSWORD` no `.env`. O script é idempotente, **regrava a senha** em cada execução e **recusa rodar com `NODE_ENV=production`**. Ele apaga e recria as PRÓPRIAS concessões (marcadas por `reason`), então mudar um escopo no script não deixa a concessão antiga vigente.
Sobre a senha: ela vive em `account.password` (scrypt do Better Auth); `user.passwordHash` é
**legado e não é usado**.

### Dados de demonstração

Dois tenants (`ufba-demo`, `fiocruz-demo`), 2 eventos, **5 atividades** (uma com confirmação de
vaga), 1 trilha com rubrica, 2 perfis de revisor, 7 cartas, 6 missões, 9 fatos de XP, **2
certificados**, **1 sorteio apurado**, **1 página pública publicada** (tema próprio, **2 cotas de
patrocínio com cor e tamanho diferentes**), **11 versões no histórico**, a página do simpósio com
**janela de exibição** (fuso `America/Bahia`), o **acervo de mídia**, **1 palestrante** (Bruno) com
perfil, vínculo, conta e material, **2 chamadas publicadas** com **1 proposta recebida**, **1 vaga
RETIDA** (carla) e **1 QR de estande** (FASE 42). Percursos no `README.md` §6.

---

## 7. Onde as coisas estão

```
docs/                  documentação por fase (ADRs, lições, evidências)
README.md              instalação, seed, contas, variáveis e índice dos docs
src/domain/**          regras puras por área (tenancy, rbac, events, review,
                       gamification, certificates, raffles, platform, communication)
src/lib/**             aplicação e infraestrutura (db, auth, events, review,
                       gamification, certificates, raffles, admin, storage, communication)
src/lib/platform/**    governança global (único uso de adminPrisma na aplicação — inclui o
                       e-mail de plataforma: verificação e redefinição de senha)
src/app/actions/**     Server Actions — TODA autorização é verificada aqui
src/app/t/[slug]/**    (public) landing pages · (app) painel autenticado
src/app/verificacao/** resultado da confirmação de e-mail (Better Auth redireciona para cá)
src/app/(public)/organizacoes/**  diretório público de instituições
src/app/superadmin/**  painel de governança (404 para quem não é SuperAdmin)
src/app/instituicao-bloqueada/**  página de bloqueio de instituição suspensa
src/app/validar/**     validação pública de certificado (sem login)
src/workers/           worker BullMQ (filas `certificates` e `emails` + varredura de prazos)
prisma/schema.prisma   modelo de dados (camelCase citado nas colunas)
prisma/migrations/**   migrações (algumas escritas à mão: índices parciais, policies,
                       particionamento de audit_logs)
docker/postgres/init/  roles, extensões e parâmetros (as policies de RLS migraram para
                       a migração 20260917191000; 02-rls-policies.sql é só um ponteiro)
src/lib/observability/ métricas (Prometheus), log estruturado e rótulo de rota
tests/{unit,integration,e2e}
```

---

## 8. Invariantes do sistema (não quebre)

1. **RUNTIME NUNCA** usa a role admin: `withTenant()` (role `eventflow_app`, sujeita
   a RLS) para tudo da aplicação; `adminPrisma` só para CLI/seed/provisionamento,
   `src/lib/platform/**` e a lista CONGELADA em `f169-csp-e-infra` (só diminui). Em produção ele
   entra como `eventflow_platform` (BYPASSRLS sem DDL; tabela nova = `PLATFORM_ROLE_GRANTS` + SQL 03).
2. **Contexto de tenant por transação** (`set_config(..., true)` = `SET LOCAL`). Nunca
   `SET` global — vaza entre requisições no pool.
3. **RLS é a última linha, não a única:** layout, páginas e Server Actions autorizam;
   a policy garante que um filtro esquecido não vire vazamento.
4. **Permissão `:own` exige posse explícita** (`can(..., { ownerId })`); sem isso a
   negação é intencional (fail-closed).
5. **Concorrência é decidida no banco:** índice único parcial, `UPDATE` condicional,
   `SELECT ... FOR UPDATE`. O retorno de 0 linhas é resposta de negócio.
6. **Idempotência por chave do fato** (XP, certificado, sorteio): repetir não duplica.
7. **Documento é dado, não tela:** snapshot imutável + hash sobre conteúdo canônico;
   renderizador (PDF/SVG) é apresentação. Ordem de chaves canônicas é CONTRATO.
8. **A recompensa nunca derruba o fluxo acadêmico:** ganchos de gamificação **e de
   comunicação** falham em silêncio (log), nunca bloqueiam submissão, parecer, emissão de
   certificado ou aceite de convite.

---

## 9. Estado por fase e próximos passos

> As fases **1 a 25**, **29 a 30**, **31 a 35**, **36 a 42**, **43 a 49**, **50 a 59**, **60**, **61 a 62**, **63 a 65**, **66 a 67**, **68 a 69**, **70 a 71**, **72 a 74**, **75 a 76**, **77 a 78**, **79 a 80**, **81 a 82**, **83** (FASE 101), **84** (FASE 102), **85** (FASE 103), **86** (FASE 104), **87** (FASE 106), **88** (FASE 107), **89** (FASE 108), **90 a 91** (FASE 109), **92 a 93** (FASE 110), **94 a 95** (FASE 111), **96 a 97** (FASE 113), **98 a 99** (FASE 114), **100** (FASE 115), **101** (FASE 116), **102** (FASE 117), **103** (FASE 118), **104** (FASE 119), **105** (FASE 122), **106** (FASE 123), **107** (FASE 124), **108** (FASE 125), **109** (FASE 126), **110** (FASE 127), **111** (FASE 128), **112** (FASE 130), **113** (FASE 131), **114** (FASE 132), **115** (FASE 133), **116** (FASE 134), **117** (FASE 135), **118** (FASE 136), **119** (FASE 137), **120** (FASE 138), **121** (FASE 139), **122** (FASE 140), **123** (FASE 144), **124** (FASE 146), **125** (FASE 147), **126** (FASE 148), **127** (FASE 149), **128** (FASE 150), **129** (FASE 151), **130** (FASE 152), **131** (FASE 153), **132** (FASE 154), **133** (FASE 155), **134** (FASE 156), **135** (FASE 157), **136** (FASE 158), **137** (FASE 159), **138** (FASE 160), **139** (FASE 161), **140** (FASE 162), **141** (FASE 163), **142** (FASE 164), **143** (FASE 165), **144** (FASE 166), **145** (FASE 167), **146** (FASE 168), **147** (FASE 169), **148** (FASE 170), **149** (FASE 171), **150** (FASE 172), **151** (FASE 173), **152** (FASE 174), **153** (FASE 175), **154** (FASE 178) e **155** (FASE 179) foram movidas
> **como estavam** para [`docs/fases-historico.md`](docs/fases-historico.md); o cabeçalho de lá
> registra cada movimento e o byte count. O registro de cada uma segue em `docs/fase-NN-*.md`
> e no `README.md`. A tabela abaixo é a corrente (**156 a 179**).

| Fase | Tema | Situação |
|---|---|---|
| 156 | **Ergonomia de Salvamento, Status Real e Rodapé Fixo no Editor de Mídia Kit** — `evaluateMediaKitSaveState` (`media-kit-editor-rules.ts`, `ADR-562`) separando snapshot salvo no servidor do rascunho local (selo `Publicado`/`Rascunho` fiel ao banco + badge de pendência `Alterações não salvas`/`Publicação pendente` + CTA contextual), topo agrupado para compartilhar/exportar e rodapé fixo (`sticky bottom-3`) na coluna do editor com toggle `Publicar link público`, `Descartar`, `Ctrl+S` e guarda `beforeunload`. **5 Vitest** + **1 E2E**; Vitest **5169** (343 arquivos); E2E **596 passando + 1 skip**; **36 dívidas abertas**. ADR-562 | ✅ |
| 157 | **Rodada de Higiene Global (`npm test` 100% Verde) e Fatiamento SRP do `MediaKitEditor`** — 17 falhas acumuladas em 11 catracas zeradas na raiz (remoção de `withTenant` da página pública do evento, `<PageHeader>` em `pesquisa/page.tsx`, validação UUID explícita por param em `lista-presenca`, extração de `SegmentConfirmationCard`, higiene de `certificate-service.ts`, sincronia documental `I8` e atualização de âncoras `f61`/`f76`/`f77`/`f78`/`f97`/`f107`/`f109`/`f131`) + fatiamento de `media-kit-editor.tsx` (`1419 → ~340`L) em 8 subcomponentes `<= 300`L (`ADR-563`). **3 Vitest**; Vitest **5172** (344 arquivos); E2E **596 passando + 1 skip**; **36 dívidas abertas**. ADR-563 | ✅ |
| 158 | **Módulos Ativáveis por Evento (Perfis de Complexidade)** — `event-modules-rules.ts` (8 módulos opcionais, 3 perfis prontos `SIMPLE`/`SYMPOSIUM`/`FULL` e leitor *fail-open* preservando o núcleo essencial, `ADR-564`), `saveEventModules` em `Event.settings.modules` (sem migração, com auditoria `UPDATE`), `saveEventModulesAction` + `<EventModulesPanel />` em `/dados#modulos` e filtragem da raiz do evento com banner discreto *"N módulos opcionais ocultos — Gerenciar módulos"* sem 6ª `<section>` (`f77`). **5 Vitest** + **1 E2E**; Vitest **5177** (345 arquivos); E2E **597 passando + 1 skip**; **36 dívidas abertas**. ADR-564 | ✅ |
| 159 | **Resiliência Sob Pico de Abertura de Inscrições (`P2028` Zerado + Duplo Clique na Fila de Espera)** — `resolveRuntimeTxOptions` (`DB_TX_TIMEOUT_MS`/`DB_TX_MAX_WAIT_MS`) em `tenant-client.ts` + `DB_POOL_MAX=25`/`DB_CONN_TIMEOUT_MS=10000`/`DB_TX_MAX_WAIT_MS=15000` em `docker-compose.yml` zerando `P2028` sob `k6` (`4.000/4.000` HTTP 200 com 100 VUs, antes 1% erro) e mapeamento de `already-in-event` para `RegistrationError('DUPLICATE')` em `enqueueEventRegistration` (duplo clique 20×: `1 ok / 19 DUPLICATE / 0 INTERNAL`, `ADR-565`). **4 Vitest**; Vitest **5181** (346 arquivos); E2E **597 passando + 1 skip**; **36 dívidas abertas**. ADR-565 | ✅ |
| 160 | **Streaming Skeletons em Rotas-Folha (`loading.tsx`) e Toast Global Acessível (`<Toaster />`)** — `<PageSkeleton />` Server Component puro em 5 `loading.tsx` de rotas-folha (`/eventos`, `/dashboard`, `/panorama`, `/minhas-inscricoes`, `/minha-agenda`) preservando `ADR-410` em layouts pais + `toast-rules.ts` (dedupe `1.5s`, FIFO `4`) e `<Toaster />` (`useSyncExternalStore`, `aria-live="polite"`) no `RootLayout` integrado ao `<CopyButton />` (`ADR-566`). **6 Vitest** + **1 E2E**; Vitest **5187** (347 arquivos); E2E **598 passando + 1 skip**; **36 dívidas abertas**. ADR-566 | ✅ |
| 161 | **Command Palette (`Ctrl+K`), Code-Splitting (`next/dynamic`) e UI Otimista** — `command-palette-rules.ts` + `<CommandPalette />` (`Ctrl+K`/`Cmd+K`, busca sem acento, 12 atalhos contextuais do evento ativo, `<dialog>` nativo, `0 px` fechado) no `AppShell` (`ADR-567`), `next/dynamic` com `<PageSkeleton />` em `midiakit`/`pesquisa` e `useOptimistic` + `toast` no `EventModulesPanel` (`ADR-568`). **5 Vitest** + **1 E2E**; Vitest **5192** (348 arquivos); E2E **599 passando + 1 skip**; **36 dívidas abertas**. ADR-567 … 568 | ✅ |
| 162 | **Onda 3: Fatiamento SRP (`platform-forms` & `account-forms`), `<MediaImage />` e Web Vitals E2E** — decomposição de `platform-forms.tsx` (`898 → 9`L) e `account-forms.tsx` (`928 → 151`L) em 11 submódulos `<= 300`L preservando `f96`/`f109` (`ADR-569`), `<MediaImage />` server-safe com sanitização/anti-CLS no `AppShell` (`ADR-570`) e regressão de Core Web Vitals (`LCP <= 2500ms`, `CLS <= 0.10`, `TTFB <= 1500ms`) em `/`, `/para-instituicoes` e `/eventos` (`ADR-571`). **5 Vitest** + **1 E2E**; Vitest **5197** (349 arquivos); E2E **600 passando + 1 skip**; **36 dívidas abertas**. ADR-569 … 571 | ✅ |
| 163 | **Crachá Virtual com Verso Personalizável e Giro 3D** — `badge-back-rules.ts` (`Event.settings.badgeBack`, fail-open, 3 estilos, sanitização de URL, foil, Wi-Fi e patrocinador, `ADR-572`), `saveEventBadgeBack`/`saveEventBadgeBackAction`, giro 3D acessível com fallback `prefers-reduced-motion` em `globals.css`, `<BadgeBackFace />` único com `<CopyButton />` em `/meu-cracha` e prévia ao vivo em `/dados#cracha-verso` (`ADR-573`). **5 Vitest** + **1 E2E**; Vitest **5202** (350 arquivos); E2E **601 passando + 1 skip**; **36 dívidas abertas**. ADR-572 … 573 | ✅ |
| 164 | **API Mobile v1 (Flutter) — Etapa 1: Auth Bearer, Guard Multi-Tenant e `/me`** — `mobile-api-rules.ts` (envelope `v1`, HTTP status, `extractBearerToken`, `resolveMobileTenantCapabilities` via `can()`, `ADR-574`), plugin `bearer()` antes de `nextCookies()` em `auth.ts`, `guardMobileTenantRoute` (`401 → 404 → 403`) + `GET /api/mobile/v1/me` com capacidades por papel (`ADR-575`). **8 Vitest** (**5** unit. + **3** integr.); Vitest **5210** (352 arquivos); E2E **601 passando + 1 skip**; **36 dívidas abertas**. ADR-574 … 575 | ✅ |
| 165 | **API Mobile v1 (Flutter) — Etapa 2: Endpoints REST do Participante** — `mobile-participant-rules.ts` + 8 rotas sob `/api/mobile/v1/t/[tenantSlug]/` (`eventos`, `minhas-inscricoes`, `minha-agenda`, `meu-cracha` com `badgeBack`, `certificados`, `minhas-mensagens` + `ler`, `gamificacao`) delegando a `src/lib/**` via `guardMobileTenantRoute` (`ADR-576`) e omitindo `onlineRooms`/`eventOnlineUrl` brutos (`ADR-577`). **20 Vitest** (**14** unit. + **6** integr.); Vitest **5230** (354 arquivos); E2E **601 passando + 1 skip**; **36 dívidas abertas**. ADR-576 … 577 | ✅ |
| 166 | **API Mobile v1 (Flutter) — Etapa 3: Credenciamento & Sync Offline** — `mobile-checkin-rules.ts` (lote até `200` ordenado por `readAt`, `mapCheckinServiceErrorToMobileCode` → `CONFLICT`) + 4 rotas REST (`contexto`, `ler`, `sync` idempotente por `qrNonce`, `fechar-sessoes`) autorizando `TENANT` + `EVENT` (`STAFF`, `ADR-578` … `579`). **9 Vitest** (**7** unit. + **2** integr.); Vitest **5239** (356 arquivos); E2E **601 passando + 1 skip**; **36 dívidas abertas**. ADR-578 … 579 | ✅ |
| 167 | **API Mobile v1 (Flutter) — Etapa 4: OpenAPI 3.1.0 (`/openapi.json`) e Catraca Spec × Disco** — `mobile-openapi-spec.ts` (OpenAPI `3.1.0`, `bearerAuth`, 13 operações, `maxItems: 200`), endpoint público `GET /api/mobile/v1/openapi.json` (`ADR-580`) e suíte de contrato/segurança exigindo sincronia 1:1 Spec × Disco e zero `adminPrisma` em `/t/[tenantSlug]/**` (`ADR-581`). **4 Vitest**; Vitest **5243** (357 arquivos); E2E **601 passando + 1 skip**; **36 dívidas abertas**. ADR-580 … 581 | ✅ |
| 168 | **Portão Verde e Bloqueadores de Produção** — `.github/workflows/ci.yml` (qualidade + integração em todo push; E2E noturno, `ADR-587`); `auth-limit-rules.ts` (conta + IP antes de todo `auth.api.*` sensível, `ADR-582`); convite de palestrante com código OU e-mail confirmado (`ADR-583`, quita **E30**); `resolveOperationalTenant` → `TENANT_SUSPENDED` em todas as portas (`ADR-584`); `decideBoot` recusa subir com segredo publicado (`ADR-585`); `--primary-text` no escuro, axe nos dois modos (`ADR-586`). Vitest **5311/5311** (362 arquivos); E2E **601 + 1 skip**; **35 dívidas abertas**. ADR-582 … 587 | ✅ |
| 169 | **Endurecimento de Produção** — IP só de proxy declarado (`TRUSTED_PROXY_HOPS`, `ADR-588`); `x-ef-*` de fora descartado (`ADR-589`); limite nos formulários sem sessão (`ADR-590`); sessão conferida no banco em toda ação (`ADR-591`); portas só em `127.0.0.1`, Redis com senha e `docker-compose.prod.yml` (`ADR-592`); CSP com nonce e HSTS (`ADR-593`); role `eventflow_platform` no lugar do superusuário em web e worker (`ADR-594`). Vitest **5369/5369** (365 arquivos); E2E **601 + 1 skip**; **35 dívidas abertas**. ADR-588 … 594 | ✅ |
| 170 | **Operação** — backup cifrado de banco e arquivos em contêiner próprio (`eventflow_backup`, `ADR-595`), restauração comprovada por `backup:verify` (`ADR-596`), erros de web/worker/navegador sem dado pessoal (`ADR-597`), Redis de fila e de cache separados (`ADR-598`), ensaio do compose de produção com TLS (a fila não enviava a senha do Redis). Vitest **5413/5413** (369 arquivos); E2E **601 + 1 skip**; **35 dívidas abertas**. ADR-595 … 598 | ✅ |
| 171 | **Desempenho sob acesso simultâneo** — `npm run perf`; vários processos do web com pool dividido e métricas somadas (`ADR-599`); leituras da página na mesma transação (`readTenant`, só leitura, `ADR-600`); formatador de data reaproveitado (`ADR-601`); SSE com uma amostra para todas as telas (`ADR-602`); tamanhos menores de imagem pelo nome do objeto (`ADR-603`). Vitest **5487/5487** (374 arquivos); E2E **602 + 1 skip**; **35 dívidas abertas**. ADR-599 … 603 | ✅ |
| 172 | **Painel do evento e navegação** — um só número de inscrições (`ADR-604`); período que deixaria atividades de fora é recusado, com trava `FOR NO KEY UPDATE` (`ADR-605`); pendências primeiro e grupos pelo momento do evento (`ADR-606`); menu organizador × participante, só apresentação, cookie `ef_modo` com consentimento (`ADR-607`). Vitest **5516/5516** (376 arquivos); E2E **612 + 1 skip**; **35 dívidas abertas**. ADR-604 … 607 | ✅ |
| 173 | **Linguagem, contraste do tema e aviso de cookies** — ~200 textos concordam com o número (`concordarPt`) e papel/plano saem pelo nome, com catraca contra "(s)" novo (`ADR-608`); rótulo do botão e do topo medido ao desenhar e texto × fundo ilegível recusado ao salvar, com a razão (`ADR-609`); aviso de cookies numa faixa no topo, no fluxo, sem nome técnico e sem cobrir nada (`ADR-610`). Vitest **5540** (377 arquivos); E2E **616 + 1 skip**; **35 dívidas abertas**. ADR-608 … 610 | ✅ |
| 174 | **Antes do piloto: storage, worker e índices** — `storage:reconcile` só apaga objeto de dono conhecido sem referência e relata o desconhecido, com catraca dos gravadores (`ADR-611`); worker empacotado por esbuild, imagem 1,58 GB → 303 MB (`ADR-612`); `npm run db:indexes` e 3 índices redundantes removidos por migração (`ADR-613`); limpezas de contas (9.930) e storage executadas com confirmação; candidatos a cópia de patrocinador com desempate por idade (E2E noturno). Vitest **5568/5568** (380 arquivos); E2E **616 + 1 skip**; **35 dívidas abertas**. ADR-611 … 613 | ✅ |
| 175 | **Testes de comportamento e documentação enxuta** — 8 arquivos em `tests/componentes/` (jsdom + Testing Library, 52 testes, cada um conferido quebrando o código) no lugar de buscas de texto; catracas de varredura num só arquivo e teto dos testes que leem `src` (96 → 78, só desce); domínio puro pelo ESLint (`ADR-614`/`615`); README 219 → 38 KB e dívidas 163 → 27 KB, o resto movido como estava para `docs/` (`ADR-616`). Vitest **5553/5553** (385 arquivos); E2E **616 + 1 skip**; **35 dívidas abertas**. ADR-614 … 616 | ✅ |
| 176 | **Onboarding em 4 passos, templates e sino** — guia "Coloque seu evento no ar em 4 passos" com barra de progresso e botão **Abrir inscrições agora** por `UPDATE` condicional ao rascunho (`ADR-618`); templates Simpósio Acadêmico, Semana Acadêmica e Workshop Rápido montando módulos, página em rascunho e modelo de certificado só onde está vazio (`ADR-617`); sino de notificações lendo os fatos existentes + `notificationsSeenAt` (`ADR-619`). Vitest **5589/5589** (389 arquivos); E2E **617 + 1 skip**; **35 dívidas abertas**. ADR-617 … 619 | ✅ |
| 177 | **UI otimista e desempenho medido** — quadro de demandas e recados reagem antes do servidor e voltam com o motivo, devolvendo o rascunho (`ADR-620`/`621`); `<Suspense>` medido (quadro 116 → 49 ms) e desfeito: sem JavaScript o conteúdo transmitido fica escondido (`ADR-622`); `next/dynamic` nos editores medido e não aplicado (+12 a +35 KB, `ADR-623`); `ops/perf/` com carga de 3.000 pessoas; **E96** declarada. Vitest **5605/5605** (391 arquivos); E2E **618 + 1 skip**; **36 dívidas abertas**. ADR-620 … 623 | ✅ |
| 178 | **Missões e cartas que dizem a verdade** — catálogo único de fatos na ordem da jornada, lido por formulários, álbum, extrato e sino (`ADR-624`); meta 0/3, "Como ganhar" no álbum e verso "Prêmio da missão" pelo `sourceRef` (`ADR-625`); formulário de missão só aceita o que o fato carrega, pesquisa entra e ajuste administrativo sai (`ADR-626`); chance de cair e limite por pessoa decididos depois da trava (`ADR-627`); botão para a ação, prazo, lembrete no sino e prévia da carta (`ADR-628`); **E97** declarada. Vitest **5636/5636** (394 arquivos); E2E **619 + 1 skip**; **37 dívidas abertas**. ADR-624 … 628 | ✅ |
| 179 | **Funil, pacote pronto e ranking por evento** — "pronta para resgatar" com uma régua só, a de `claimMission` (painel, sino e Conquistas davam três números, `ADR-629`); lembrete no topo do painel e resgate automático como opção da missão, depois do commit e pelo mesmo `claimMission` (`ADR-630`); funil em pessoas com `null` sem denominador e quem está a uma ação (`ADR-631`); pacotes Simpósio, Semana Acadêmica e Workshop que preenchem o vazio (`ADR-632`); ranking pelo saldo de XP do evento (`ADR-633`). Vitest **5669/5669** (397 arquivos); E2E **620 + 1 skip**; **37 dívidas abertas**. ADR-629 … 633 | ✅ |
| 180 | **Coleção, troca de repetidas e missões em sequência** — coleção do evento com carta-bônus, conferida em toda carta do evento sob `pg_advisory_xact_lock` por pessoa × evento (as duas últimas cartas simultâneas davam zero bônus, `ADR-634`); 3 repetidas além da primeira viram XP pela raridade ou a holográfica e sobem o nível da carta até 5, num fato só via `applyRewardInTx` (`ADR-635`); missão com uma anterior, travada no motor e na tela pela mesma leitura, ciclo recusado (`ADR-636`). Vitest **5700/5700** (400 arquivos); E2E **621 + 1 skip**; **37 dívidas abertas**. ADR-634 … 636 | ✅ |
> **Numeração de tema, não de ordem.** O número identifica o TEMA, e o humano o escolhe
> pelo nome: por isso a F16, a F17, a F23, a F24 e a F25 vieram antes da F15, e a F21 foi
> entregue depois de todas. A tabela segue a ordem cronológica.

**Dívidas técnicas:** o levantamento consolidado (**37 itens abertos**; A=4, **B=0**, **C=0**, D=3, **E=25**, F=5, **H=0**, **I=0**) está em **`docs/dividas-tecnicas.md`**; a contagem é **medida linha por linha** e a §3 daquele documento bate com ela desde a FASE 69. Quitados recentemente: **F51**, **F52**, **F56** (as nove do tema E), **F60** (**E79, I1, I2, I3**), **F61** (**H3**), **F62** (**H6, I3, E80, E81**), **F64** (a **E84** da página da instituição), **F69** (**E86, E82, E83, E88 e E84**), **F72** (o upload presigned do MinIO novo), **F78** (a **H1**), **F86** (a **E92**), **F88** (**I10, B10 e I9**), **F89** (**E89 e E90**), **F110** (**B6 e B9**) **F119** (**B11, E95 e I8** — zerando o tema I) e **F168** (**E30**). As fases **F66, F73, F74, F75, F77, F80, F81, F83, F87, F90, F91 e F92** não quitaram nem declararam item. Declaradas no caminho: **E91** (F84), **E93** e **E94** (F86), **E96** (F177) e **E97** (F178).
Seguem abertas: **E76, E77, E78, E85** (assinatura `webcal` + revogação individual), **E87** (sem revogação individual do descadastro), **E91** (`tenant:billing:manage` sem leitor), **E93** (detalhamento congelado não assinado), **E94** (`Activity.minAttendancePercent`/`requiresAttendance` sem leitor) e **A7** (casamento por fragmento de tipo sensível).

---

## 10. Primeira ação de uma sessão nova

1. Ler `README.md`, `docs/design-system.md`, `docs/dividas-tecnicas.md`,
   `docs/armadilhas.md` (a tabela COMPLETA das 107 armadilhas) e o documento da **última
   fase entregue** (`docs/fase-180-colecao-troca-sequencia.md`; antes, F179, F178, F177, F176, F175, F174, F173, F172, F171, F170, F169, F168, F167, F166, F165, F164, F163, F162, F161, F160, F159, F158, F157, F156, F155, F154, F153, F152, F151, F150, F149, F148, F147, F146, F145, F144, F143, F142, F141, F140, F139, F138, F137, F136, F135, F134, F133, F132, F131, F130, F129, F128, F127, F126, F125, F124, F123, F122, F121, F120, F119, F118, F117, F116, F115, F114, F113, F112, F111, F110, F97, ..., F68; a
   comunicação é `docs/fase-15-comunicacao.md`).
2. Rodar a bateria da seção 4 para confirmar que a árvore está verde **antes** de
   mexer em qualquer coisa (se algo falhar, isso é o primeiro trabalho).
3. Apresentar ao humano o **plano da fase pedida** (domínio → aplicação → interface →
   testes → documentação) e **aguardar** a definição/requisitos dela.
4. Implementar, verificar, documentar e **parar** em `Aguardando APROVADO: AVANÇAR`.
