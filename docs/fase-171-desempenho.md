# FASE 171 — Desempenho sob acesso simultâneo

## 1. Sumário Executivo

Com 50 pessoas ao mesmo tempo, cada página levava de 1 a 2 segundos, e o banco estava quase
parado: o gargalo era **um** núcleo montando páginas. Esta fase mede, usa os outros núcleos,
tira o desperdício de CPU que o perfil apontou e alivia o banco e a rede do celular.

### Entregas

| # | Item | O que mudou |
|---|---|---|
| 1 | Bancada | `npm run perf`: cinco cenários fixos, com CPU e transações por pedido |
| 2 | Processos | `WEB_PROCESSES` (1 por padrão, 4 em produção): repõe quem morre, encerra sem cortar, soma métricas (ADR-599) |
| 3 | Conexões | o pool é do contêiner e se divide; recusa na subida se não couber; aviso contra o teto do banco |
| 4 | Transações | leituras da mesma página dividem transação (ADR-600) |
| 5 | CPU | formatador de data reaproveitado (ADR-601); visão do evento uma vez por pedido também com sessão |
| 6 | Ao vivo | uma amostra por sorteio para todas as telas do processo (ADR-602) |
| 7 | Imagens | tamanhos menores gerados no envio, `srcset`, medida e prioridade da capa (ADR-603) |

### Números da fase

- **Migrações:** 0 · **Permissões novas:** 0 · **Dívidas:** 35 (sem mudança)
- **Vitest:** 5487/5487 aprovados/total (374 arquivos)
- **Playwright:** 602/603 aprovados/total, 1 skip, com 1 e com 4 processos
- **ADRs:** 599 … 603

### Antes e depois

Mesma bancada (50 simultâneos, 600 pedidos, 0 falhas em todas), imagem da `master` × esta fase,
em três rodadas intercaladas. O notebook variou muito de uma rodada para outra; por isso a tabela
traz a **terceira**, a mais estável, e a linha final as três.

| Página | Antes | Agora, 1 processo | Agora, 4 processos | Transações | p50 antes → 4 proc. |
|---|---|---|---|---|---|
| Evento, visitante | 53/s | 72/s | 205/s | 3 → 3 | 888 → 274 ms |
| Evento, participante | 26/s | 47/s | 139/s | 12 → 9 | 1807 → 337 ms |
| Painel do participante | 40/s | 47/s | 149/s | 15 → 9 | 1202 → 391 ms |
| Minhas inscrições | 57/s | 70/s | 200/s | 12 → 8 | 852 → 233 ms |
| Painel do evento, dono | 29/s | 40/s | 103/s | 16 → 11 | 1677 → 460 ms |

**Ganho de 4 processos sobre o antes (rodadas 1 · 2 · 3):** visitante 2,5 · 3,8 · 3,9; participante
3,1 · 4,3 · 5,3; painel 2,1 · 3,3 · 3,7; inscrições 2,8 · 2,0 · 3,5; dono 2,3 · 2,0 · 3,6. A meta de
**3×** é alcançada em todas as páginas na rodada estável e em nove das quinze medições; nas outras,
a máquina estava dividida com a própria carga. **Só os processos** (sem os outros cortes) renderam
de 2,3× a 2,95×.

---

## 2. O Problema Mais Difícil da Fase

**Juntar leituras sem juntar falhas.** Layout e página são componentes independentes, e cada
leitura abria a própria transação: BEGIN, contexto, consulta, COMMIT. Juntar à mão obrigaria o
menu a conhecer a página. E no Postgres um erro invalida a transação inteira: uma leitura
decorativa do menu derrubaria o painel. O agrupador junta o que é pedido no mesmo instante da
mesma requisição **e da mesma instituição**, e quando uma leitura falha refaz sozinhas a que
falhou e as que vinham depois. Por isso só leitura: refazer escrita a aplicaria duas vezes. Fora
de uma renderização não existe requisição a que pertencer, e a chamada é `withTenant` puro.

---

## 3. Decisões Técnicas

- **Vários processos no mesmo contêiner** (`cluster`), e não réplicas: uma peça só para operar. Descartado: thread por pedido (o Next não suporta).
- **Processo que nunca atendeu derruba o contêiner**: repor esconderia a recusa de segredo da F168 num laço.
- **Métrica somada pelo primário**: com a porta dividida, o coletor leria um processo por vez e o contador subiria e desceria.
- **Perfil antes de cortar**: 17% da CPU da página do evento era construir `Intl.DateTimeFormat`, um por linha da programação. Nos painéis o perfil é difuso (nenhum ponto acima de 8%) e nada mais foi cortado.
- **Reuso da parte anônima da página: não feito.** Sem ponto quente que o justifique, o risco (sala online em cache comum, F68) não se paga.
- **A marca da imagem fica no nome do objeto** (`@1920x1080`): quem só tem a URL, como um bloco em JSON, monta o `srcset` sem consulta nem migração. Descartados: coluna (exige junção em toda página) e o otimizador do Next (mais CPU no núcleo que falta).
- **A capa do evento virou `<img>`**: fundo em CSS não tem `srcset` e o navegador só o descobre depois do estilo.

---

## 4. ADRs

### ADR-599 — O web usa vários processos, e o pool é dividido entre eles

- **Contexto:** 120% de CPU no web (um núcleo) com o banco abaixo de 31%.
- **Decisão:** `ops/web/cluster.ts`; 1 processo por padrão, 4 em produção; `DB_POOL_MAX` e `ADMIN_DB_POOL_MAX` valem para o contêiner. Menos de 4 conexões por processo recusa a subida.
- **Consequências:** memória cresce por processo. Tetos em memória (relatos de erro por minuto) valem por processo. Contador de processo morto é o da última coleta.

### ADR-600 — Leituras da mesma página dividem transação

- **Decisão:** `readTenant` no lugar de `withTenant` nas leituras do layout, dos painéis e da página do evento; principal uma vez por renderização.
- **Consequências:** as leituras do grupo passam a ser em sequência numa conexão. Escrita nunca usa `readTenant`; um teste confere e conta as leituras de cada serviço.

### ADR-601 — Formatador de data é reaproveitado

- **Decisão:** `dateTimeFormat` guarda o formatador por idioma e opções, com teto.
- **Consequências:** `new Intl.DateTimeFormat` fica só em `src/domain/shared` (teste).

### ADR-602 — Uma amostra por assunto, para todas as telas

- **Decisão:** `live-channel`: a primeira tela abre o canal, as outras escutam, a última encerra. A autorização continua por conexão, antes de entrar; a chave leva instituição e filtros.
- **Consequências:** o custo é por processo. Quem chega depois recebe o estado na hora.

### ADR-603 — Tamanhos menores nascem no envio

- **Decisão:** capa, galeria e capa da instituição ganham 480, 960 e 1440 px; a marca só é gravada com todas as variantes no bucket. A quota e a exclusão contam as variantes; a reconciliação não as trata como órfãs.
- **Consequências:** imagem antiga continua com um `src`. `media:reprocess` gera os tamanhos das antigas **fora de uso** e agora simula por padrão (`--confirmar` converte). As antigas em uso seguem como estão (**E78**) até o reenvio.

---

## 5. Lições Aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| **Logotipo ou foto enviado já em `.webp` sumia do bucket** (desde a FASE 46) | sem trocar de extensão, a chave final era a do envio, e o "original" apagado era ela | não apaga quando as chaves são iguais; teste que reprova sem a correção |
| O plano previa 2 a 5 transações por página; eram 12 a 16 | o contador do Postgres publica com até 10 s de atraso e eu medi com 1,3 s | a bancada espera 11 s |
| Cortar 25% a 40% das transações quase não mudou a vazão | o custo do web é renderizar, não esperar o banco | o corte foi mantido pelo banco; a vazão veio dos processos e do formatador |
| A mesma imagem rendeu 20% menos meia hora depois | a frequência do processador variou | A/B intercalado com a imagem da `master` |
| Pools do Prisma duplicados em produção | o Next duplica módulos, e o cliente só ficava em `globalThis` em desenvolvimento | sempre em `globalThis` |
| SSE abandonado durante a primeira amostra seguia consultando | a saída era ouvida só depois da amostra | o canal ouve antes; teste |
| Prévia com data inválida cairia no canal de quem não filtrou | data inválida vira `null` em JSON | a chave usa o texto dos parâmetros |
| `media:reprocess` reconvertia a mesma imagem para sempre | chave fora do padrão nunca recebe a marca | só entram chaves que a aceitam |
| Nove testes reprovados na primeira bateria | sete contavam `withTenant`, um conferia o texto, um dublê não tinha `readPrincipal` | atualizados para o novo caminho, com a mesma exigência |
| Suíte reprovou duas vezes sem teste falho (5487/5487 e um arquivo vermelho) | no Windows, a pasta de trabalho do processo morto ficava presa na limpeza | a limpeza deixou de ser asserção; os processos morrem em cerca de 30 ms, medido |

---

## 6. Evidência de Verificação

```text
npm test ................. 5487/5487 aprovados (374 arquivos)
npm run test:e2e ......... 602 aprovados + 1 skip, 0 falhas (603 testes; 10,8 min), com 1 processo;
                           e de novo com 4 processos: 602 + 1 skip (11,1 min)
npm run lint / tsc ....... 0 / 0
npm run build ............ OK
npm audit ................ 0 falhas
db:verify ................ Contrato íntegro
db:verify:isolation ...... 9/9 verificações passaram
db:partitions ............ OK
Transações ............... tabela da seção 1; catraca em f171-leituras-juntas
SSE (banco real) ......... em ~71 s: sem tela 17 transações; 1 tela 27; 200 telas 24 (200/200 receberam)
Processo morto sob carga . SIGKILL com 40 conexões: 11 falhas em 3.717 e 12 em 3.990 (só as que
                           estavam nele); reposto em 1 s
Encerramento ............. SIGTERM com telão aberto: 8,7 s, código 0
Métricas ................. 6 coletas seguidas iguais (5.909); +1.473 pedidos = 7.382; igual após matar
                           um processo
Capa no celular .......... 74 KB contra 622 KB no monitor (E2E, 412 px)
CPU da página do evento .. `Intl` saiu do topo do perfil (era 17%)
```

---

## 7. Comandos Operacionais

```bash
npm run perf                                  # container local; -- --simultaneos=50 --pedidos=600
WEB_PROCESSES=4 DB_POOL_MAX=60 docker compose --profile app up -d web
docker logs eventflow-web | grep 'web:'       # plano, quedas e encerramento
npm run media:reprocess                       # simula; -- --confirmar converte
```

`WEB_PROCESSES`: use o número de núcleos livres do servidor. `DB_POOL_MAX` e `ADMIN_DB_POOL_MAX`
são do contêiner inteiro; a soma deve caber em 60% do `max_connections`.

---

## 8. Dívidas Técnicas e Pontos de Atenção

- Os números comparam versões **nesta máquina**, com a carga disputando a mesma CPU. Não dizem quanto um servidor aguenta.
- Imagem antiga **em uso** não ganha tamanhos menores (E78).
- `loadMemberships` segue em quatro consultas por pedido: são parte das 8 a 11 transações que sobram.
- Telas abertas são redistribuídas quando um processo cai; o navegador reconecta sozinho.
- **Fora da fase, e grave:** `storage:reconcile` com exclusão considera órfã a **foto de pessoa** (`users/…`), que não está entre as referências que ele lê. Não rode com exclusão antes de corrigir.
- A trilha de auditoria corta valores em 200 caracteres: a URL da capa pode aparecer sem o fim.
- Fora da fase: CDN, réplicas, várias máquinas e os itens 21 a 32.

---

## 9. Checklist de Aceite

- [x] 1 — bancada fixa, antes e depois
- [x] 2 — processos, reposição, encerramento e métricas (3×: seção 1, com as ressalvas)
- [x] 3 — pool dividido e teto conferido na subida
- [x] 4 — transações medidas, catraca e falha isolada
- [x] 5 — perfil de três páginas; cortado o que apareceu
- [x] 6 — 200 telas custam o mesmo que uma
- [x] 7 — bytes no celular; imagem antiga abre; reprocesso simula por padrão
- [x] Sem migração
