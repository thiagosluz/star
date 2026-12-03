# FASE 169 — Endurecimento de Produção

## 1. Sumário Executivo

A FASE 168 fechou o que impedia a subida. Esta fecha o que deixaria um erro pequeno virar um
incidente grande: cabeçalho forjado, sessão roubada, HTML injetado e, principalmente, o
superusuário do banco dentro do processo que atende a internet. Não há recurso novo nem
migração de tabela.

### Entregas

| # | Item | O que mudou |
|---|---|---|
| 8 | Política de conteúdo | CSP com nonce por resposta, HSTS em HTTPS, `X-Powered-By` removido (ADR-593) |
| 9 | Superusuário na aplicação | role `eventflow_platform` em web e worker; contrato e catracas (ADR-594) |
| 10 | Portas e senhas da infraestrutura | apoio só em `127.0.0.1`, senha no Redis, `docker-compose.prod.yml` (ADR-592) |
| 11 | IP do cliente | `TRUSTED_PROXY_HOPS`; sem proxy declarado não há IP (ADR-588) |
| 12 | Cabeçalhos internos | `x-ef-*` de fora é descartado (ADR-589) |
| 13 | Sessão revogada | toda ação confere a sessão no banco (ADR-591) |
| 14 | Formulários sem sessão | limite por IP e por alvo (ADR-590) |
| 15 | Dependências | 0 falhas no `npm audit`; CI reprova falha alta |

### Números da fase

- **Migrações:** 0 · **Permissões novas:** 0 · **Dívidas:** 35 (sem mudança)
- **Vitest:** 5369/5369 aprovados/total (365 arquivos)
- **Playwright:** 601/602 aprovados/total, 1 skip
- **Arquivos com `adminPrisma` fora de `src/lib/platform` e `src/lib/db`:** 29 → **15**
- **JavaScript enviado ao navegador:** 3.303.181 → **2.871.470** bytes (efeito colateral da CSP)
- **ADRs:** 588 … 594

---

## 2. O Problema Mais Difícil da Fase

**Tirar o superusuário sem quebrar o que atravessa instituições.** Login, governança e "a quais
instituições eu pertenço?" não cabem sob a RLS: precisam de uma conexão que a atravesse. Trocar
o superusuário por outra role poderosa só mudaria o nome do problema.

A role nova atravessa a RLS e mais nada. Tem 25 tabelas, cada uma com as operações que usa;
auditoria só recebe `SELECT` e `INSERT`. O único DDL que a aplicação fazia, criar a partição do
mês, virou uma função do banco que só sabe fazer isso. A lista existe no SQL e no contrato, e o
`db:verify` exige **igualdade**: tabela nova nasce fora.

---

## 3. Decisões Técnicas

- **`BYPASSRLS` limitado por tabela** (escolha do humano): 69 policies por papel seriam mais
  fortes e muito mais arriscadas de introduzir de uma vez.
- **Nonce em todas as páginas** (escolha do humano). `/validar` perde o `s-maxage`: resposta com
  nonce guardada em CDN repetiria o nonce. `style-src 'unsafe-inline'` fica, porque cor e medida
  que são dado vivem no atributo `style`.
- **`TRUSTED_PROXY_HOPS=0` por padrão** (escolha do humano): IP ausente é honesto, IP forjado não.
- **Podar partição continua só na CLI.** A aplicação não destrói a própria auditoria.
- **Catorze arquivos deixaram a conexão de plataforma** para ler o vínculo por
  `src/lib/tenancy/membership.ts`, sob RLS. Os que sobraram estão numa lista que só diminui.
- **`#node-crypto`**: regras de domínio usadas em tela traziam o `crypto` do Node para o
  navegador (435 KB), e ele sonda `eval`. O `package.json` passou a entregar um substituto que
  falha alto no navegador.

---

## 4. ADRs

### ADR-588 — O IP do cliente vem só de proxy declarado

- **Contexto:** `x-forwarded-for` e `x-real-ip` são escritos por quem pede; iam para a auditoria e para os limites.
- **Decisão:** contar `TRUSTED_PROXY_HOPS` posições a partir do fim da lista; sem declaração, lista curta ou valor que não é IP, não há IP.
- **Consequências:** sem proxy declarado, os limites valem por conta e por alvo. O web avisa no log ao subir.

### ADR-589 — Cabeçalho `x-ef-*` de fora não existe

- **Contexto:** o Proxy escreve a instituição resolvida nesses cabeçalhos, e rotas de plataforma os repassavam como vieram.
- **Decisão:** apagar todos na entrada. Forçar instituição por cabeçalho só em desenvolvimento ou na bancada local declarada.

### ADR-590 — Formulário sem sessão tem limite por IP e por alvo

- **Contexto:** proposta de mídia kit, contato institucional, descadastro e consentimento gravavam sem teto.
- **Decisão:** duas cotas no Redis antes de gravar, com o alvo em hash; a do IP é conferida primeiro e não gasta a do alvo.
- **Consequências:** uma catraca exige guarda ou limite em toda action. Redis fora do ar não bloqueia, como na ADR-582.

### ADR-591 — Escrita confere a sessão no banco

- **Contexto:** o cookie em cache mantinha a sessão revogada agindo por até 5 minutos.
- **Decisão:** `getAuthenticatedUser` e a guarda móvel leem do banco. As páginas seguem com o cache.
- **Consequências:** custo medido de 1,3 ms por leitura na mediana (3,3 → 4,6 ms) e 4,2 ms no p95 (4,0 → 8,3 ms). Uma página ainda pode ser **lida** por até 5 minutos depois da revogação.

### ADR-592 — A máquina só expõe a aplicação

- **Decisão:** portas de apoio em `127.0.0.1`; senha no Redis; `docker-compose.prod.yml` sem porta de apoio, sem valor padrão de segredo e com o web atrás do proxy. O boot recusa Redis sem senha.
- **Consequências:** exige Docker Compose 2.24+. O storage precisa ser publicado pelo proxy.

### ADR-593 — Política de conteúdo com nonce, HSTS só em HTTPS

- **Decisão:** `script-src` por nonce e `strict-dynamic`, montada no Proxy; `CSP_REPORT_ONLY` e `CSP_REPORT_URI` para observar antes de aplicar. O matcher exclui extensões conhecidas, e não "qualquer caminho com ponto".
- **Consequências:** script inline sem nonce e `eval` não rodam. HSTS sem `includeSubDomains`: o domínio da instituição tem serviços que não são nossos.

### ADR-594 — A conexão de plataforma não é superusuária

- **Decisão:** `PLATFORM_DATABASE_URL` com `eventflow_platform`; o boot recusa `MIGRATE_DATABASE_URL`, `DATABASE_URL` ou `POSTGRES_PASSWORD` no processo.
- **Consequências:** tabela nova usada por `adminPrisma` precisa entrar em `PLATFORM_ROLE_GRANTS` e no `03-platform-role.sql`. Os testes usam a credencial da CLI: quem prova a lista é o E2E, o `db:verify` e `f169-role-de-plataforma`.

---

## 5. Lições Aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| `npm run db:rls` devolvia à role de runtime a senha publicada | o `ELSE` do `00-roles.sql` regravava a senha a cada execução: **abriria o banco de produção a cada migração** | senha só no nascimento; depois vem do ambiente, com teste |
| Todo login respondia 500 no container, com a suíte unitária verde | em produção o Next entrega um `Proxy` no lugar da requisição, e `new Request(request, …)` lê campo privado | `withTrustedIp` monta campo a campo; teste com `Proxy` |
| A mensagem de "denúncia registrada" sumia da tela | a leitura fresca regravava o cookie, e o Next refaz a página após toda action que grava um | segunda leitura com `disableRefresh` |
| Trocar a senha ou excluir a conta levava ao login em vez do retorno | a página `/conta` lia a sessão já revogada na mesma resposta | a página volta a usar o cache; só a escrita é fresca |
| 129 violações de `eval` na primeira rodada em modo relatório | o zod testa `Function('')`; o polyfill de `crypto` testa geradores | zod sem JIT no navegador; `#node-crypto` |
| `tsc` acusou 943 erros depois de editar o `package.json` | chave `imports` duplicada apagou a existente, e o cache incremental guardou o estado quebrado | chaves unidas, `tsconfig.tsbuildinfo` refeito |
| Apelido de módulo no Turbopack não valeu para `node:crypto` | causa não investigada | `imports` do `package.json` |

---

## 6. Evidência de Verificação

```text
npm test ................. 5369/5369 aprovados (365 arquivos)
npm run test:e2e ......... 601 aprovados + 1 skip, 0 falhas (602 testes; 12,5 min),
                           com a CSP APLICADA e 0 violações no coletor
npm run lint ............. 0 erros, 0 warnings
npx tsc --noEmit ......... 0 erros
npm run build ............ OK
npm audit ................ 0 falhas
db:verify ................ Contrato íntegro
db:verify:isolation ...... 9/9 verificações passaram
db:partitions ............ OK
Coletor da CSP ........... recebe violação provocada; em modo aplicado o script injetado NÃO executa
Container ................ sem MIGRATE_DATABASE_URL, DATABASE_URL e POSTGRES_PASSWORD
Role de plataforma ....... 17 tentativas proibidas recusadas com 42501; nenhuma recusa vinda da
                           aplicação no log do Postgres durante o E2E; rotina audit-partitions OK no worker
Postgres novo ............ senhas do ambiente valem, as publicadas são recusadas
Boot de produção ......... sai com código 1 sem Redis com senha ou com credencial de superusuário
Compose de produção ...... aborta sem segredo; completo, publica só 127.0.0.1:3000
Formulário público ....... 40 envios com começo do XFF forjado a cada um: 5 aceitos (Redis real)
```

Antes da rodada final houve duas reprovadas, pelos defeitos da seção 5: a primeira, com o login em
500, aprovou 57; a segunda, em modo relatório, aprovou 594 com 4 falhas e 3 não executados.

---

## 7. Comandos Operacionais

```bash
npm run db:rls        # cria a role, aplica as concessões e as senhas do ambiente — ANTES de subir a imagem nova
npm run db:verify

# Produção
docker compose -f docker-compose.yml -f docker-compose.prod.yml --profile app up -d

# Observar a política antes de aplicar
CSP_REPORT_ONLY=true CSP_REPORT_URI=https://… docker compose --profile app up -d web
```

Segredos novos em produção: `PLATFORM_DB_PASSWORD`, `REDIS_PASSWORD` (`openssl rand -hex 32`) e
`TRUSTED_PROXY_HOPS` (1 com um proxy na frente). O `.env` de desenvolvimento não precisa mudar.

---

## 8. Dívidas Técnicas e Pontos de Atenção

- **Quem executa código no processo ainda atravessa instituições** nas 25 tabelas da role: o
  ganho é não haver DDL, arquivo do servidor, nem apagar auditoria. Quinze arquivos seguem com
  a conexão de plataforma.
- `style-src 'unsafe-inline'`: estilo injetado desfigura a página, não executa.
- Sem proxy declarado, a API de eventos limita todos os anônimos no mesmo contador.
- Página aberta segue legível por até 5 minutos após a revogação; escrever, não.
- O limite do formulário público foi provado contra o Redis real, não pela tela no container.
- `docker-compose.prod.yml` foi validado por configuração; não subiu num servidor com TLS.
- Fora da fase: backup e restauração, rastreamento de erros e os itens 16 a 33 da auditoria.

---

## 9. Checklist de Aceite

- [x] 15 — `npm audit` sem falha; CI reprova falha alta
- [x] 11 — cabeçalho forjado não muda auditoria nem limite
- [x] 12 — `x-ef-*` forjado sem efeito
- [x] 14 — limite por IP e por alvo, com catraca de actions
- [x] 13 — sessão revogada falha na próxima escrita; custo medido
- [x] 10 — só a aplicação escuta fora da máquina; produção sem senha no Redis não sobe
- [x] 8 — zero violações com a política aplicada; HSTS só em HTTPS; sem `X-Powered-By`
- [x] 9 — web e worker sem superusuário; `db:verify` reprova privilégio a mais; isolamento 9/9
- [x] Sem migração de tabela e sem funcionalidade nova
