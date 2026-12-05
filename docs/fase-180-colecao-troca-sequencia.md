# FASE 180 — Coleção do evento, troca de repetidas com nível da carta e missões em sequência

## 1. Sumário Executivo

A F179 entregou os itens 1, 2, 6 e 7 da lista de gamificação; esta fase entrega os outros
três, os que precisavam de migração:

* **Item 3 — a coleção do evento.** As cartas de um evento formam um conjunto, e quem tem
  todas ganha a **carta-bônus** daquele evento (gatilho novo *Coleção do evento completa*). O
  álbum ganhou um objetivo: "4 de 6 — complete para ganhar *Colecionador*; falta *Plenária* e
  1 carta secreta".
* **Item 4 — repetidas viram valor.** 3 cópias iguais se trocam por **XP** (pela raridade) ou
  pela **versão holográfica**, e cada troca sobe o **nível da carta** — a etiqueta "Nv. 3" no
  álbum e na página da carta.
* **Item 5 — missões em sequência.** A missão pode ter uma **anterior**: aparece travada
  ("Libera ao concluir “Primeira presença”") e só começa a contar depois que a anterior termina.

### Entregas

| # | Item | O que mudou |
|---|---|---|
| A1 | Gatilho *Coleção do evento completa* | `CardTrigger.COLLECTION_COMPLETE` + fato `collection-complete` no catálogo; o formulário de carta o lista sozinho (lê o catálogo) e recusa salvar sem evento, com o motivo |
| A2 | Concessão da carta-bônus | Toda carta de evento concedida (nova **ou** repetida) confere a coleção; completa, a bônus é concedida pelo mesmo `mintCard`, **uma por pessoa** qualquer que seja a regra gravada, sob trava `pg_advisory_xact_lock` por pessoa × evento (ADR-634) |
| A3 | Coleções no álbum | Seção **Coleções** no topo de `/cartas`: evento, `<progress>` nativo, prêmio e o que falta pelo nome; completa, "você ganhou …". Evento sem carta-bônus não vira coleção |
| B1 | Troca de repetidas | Página da carta: **Trocar por N XP** / **Trocar pela holográfica** quando há 3 repetidas **além da primeira**; um formulário, funciona sem JavaScript (ADR-635) |
| B2 | Pagamento no mesmo fato | `applyRewardInTx` extraído de `awardForEvent`: o desconto das cópias, o XP (`XpSourceKind.CARD_TRADE`) ou a holográfica e a auditoria numa transação só |
| B3 | Nível da carta | `user_cards.level` (existia e era sempre 1) sobe a cada troca, até 5; "Nv. N" no álbum, no topo da carta, no verso e na seção de troca |
| C1 | Missão anterior | `task_definitions.prerequisiteTaskId` (FK `ON DELETE SET NULL`); campo **Libera depois de** no formulário; "depois de “X”" no cockpit (ADR-636) |
| C2 | Trava no motor e na tela | `advanceMissions` pula a missão travada; Conquistas a mostra como prévia tracejada com o cadeado e sem "ir fazer"; a MESMA leitura (`loadCompletedPrerequisites`) serve aos dois |
| C3 | Ciclo recusado | `missionSequenceError`: a si mesma, anterior inexistente e o ciclo longo (A → B → A) recusados ao salvar, com o motivo |

### Números da fase

| Medida | Antes | Depois |
|---|---|---|
| Vitest (aprovados/total) | 5669/5669 (397 arquivos) | **5700/5700 (400 arquivos)** |
| Testes novos | — | 14 unitários + 10 de integração + 7 de componente + 1 E2E |
| E2E (Playwright) | 620 + 1 skip | **621 + 1 skip** |
| Migrações | — | **1** (`20261206120000_f180_colecao_troca_sequencia`) |
| ADRs | 633 | **636** (ADR-634 … 636) |
| Dívidas abertas | 37 | **37** (nenhuma quitada, nenhuma declarada) |
| Arquivos novos em `src` | — | 8 (3 de domínio, 2 de aplicação, 3 componentes) |

---

## 2. O Problema Mais Difícil da Fase

**A carta-bônus quando as duas últimas cartas chegam ao mesmo tempo.**

A pessoa tem 4 de 6. O crachá lido na portaria concede a 5ª enquanto o resgate de uma missão
concede a 6ª — duas transações em paralelo. Cada uma vê a SUA carta (a da outra ainda não foi
confirmada) e conta "5 de 6": nenhuma das duas concede o bônus. A pessoa completou a coleção e
o prêmio não cai nunca — e nada na tela explica por quê.

A conferência não pode ser um `UPDATE` condicional (não há linha para condicionar) nem um índice
único (o problema é a falta, não a duplicata). A saída foi a trava de transação
`pg_advisory_xact_lock(hash(tenant:pessoa:evento))`: a segunda transação espera a primeira
confirmar, e a contagem dela, feita **depois** da trava, vê as duas cartas. É trava de
TRANSAÇÃO, liberada no commit — compatível com o PgBouncer em modo transação, ao contrário da
trava de sessão que a ADR-183 recusou.

A trava só resolve a falta; o excesso (duas transações concedendo o bônus) é barrado pela
conferência por pessoa que `mintCard` já faz depois da trava da carta, com `perUser: 1` forçado
na bônus. O teste de integração repete a corrida em quatro rodadas; sem a trava (mutação M1),
uma rodada termina com **zero** bônus.

---

## 3. Decisões Técnicas

**Quem é a coleção.** As cartas ativas e não excluídas do evento, **menos** as próprias
cartas-bônus (senão o prêmio seria pré-requisito de si mesmo). A holográfica conta como a carta;
a secreta entra no conjunto e a tela diz "1 carta secreta" no que falta, sem o nome. Coleção vazia
nunca está completa. *Descartado:* coleção como entidade própria (tabela `collections` com
membros escolhidos à mão) — o evento já é o agrupamento que o organizador entende, e uma tabela
nova seria mais uma tela para manter coerente.

**Conferir em toda carta do evento, não só na nova.** A primeira versão só conferia quando a
carta era nova (é a nova que fecha o conjunto). Faltava o caso de quem completou **antes** de a
carta-bônus existir: nenhuma carta nova chegaria. Conferir também na repetida custa uma consulta
(a lista de bônus do evento, que sai vazia na maioria) e entrega o prêmio na próxima carta do
evento. A tela diz isso a quem está nesse estado. *Descartado:* concessão retroativa ao salvar a
carta-bônus — uma escrita em massa disparada por um formulário de catálogo.

**A primeira cópia nunca entra na troca.** Trocar exige `quantity >= 4`: com 3, a troca levaria a
carta do álbum — desfaria a coleção e deixaria a carta-bônus com quem já não tem o conjunto. A
regra está no domínio (`canTradeDuplicates`) e no `UPDATE` condicional, que é quem decide.

**Só a versão comum troca, e é ela que guarda o nível.** É onde as repetidas se acumulam. Quem só
tem a holográfica fica no nível 1.

**O XP da troca não é atividade nem evento.** `CARD_TRADE` credita sem contar como dia na
ofensiva (trocar uma vez por dia manteria a ofensiva viva sem a pessoa aparecer) e sem `eventId`
(o placar do congresso não pode subir com cartas trocadas em casa). É fonte fora de missão.

**A holográfica da troca não gasta tiragem.** `mintedCount` limita o que a instituição
distribui; a troca converte cópias que já foram contadas.

**A sequência é UMA anterior.** `prerequisiteTaskId` nulável na própria missão, não uma tabela de
sequências. Cobre "a próxima aparece quando a anterior termina" e cadeias de qualquer tamanho; a
árvore (duas anteriores) não foi pedida. "Terminou" é `COMPLETED` **ou** `CLAIMED` em qualquer
janela; o fato que conclui a anterior não conta para a próxima (ela começa do zero); anterior
excluída ou desativada destrava.

---

## 4. ADRs

### ADR-634 — A coleção do evento é o conjunto das cartas do evento, conferida sob trava de transação

* **Contexto.** O álbum era uma lista sem objetivo. O item 3 pede que completar o conjunto do
  evento dê uma carta-bônus.
* **Decisão.** Gatilho `COLLECTION_COMPLETE` (carta com `eventId` obrigatório). Toda concessão
  de carta de evento chama `grantCollectionBonus`, que toma `pg_advisory_xact_lock` por pessoa ×
  evento, conta o conjunto (`collectionProgress`) e concede as bônus que faltam pelo `mintCard`
  com `perUser: 1` e `sourceRef = colecao:<eventId>`. O álbum lê as coleções com a mesma regra pura.
* **Justificativa.** A falta não tem linha para condicionar; a trava de transação serializa só a
  mesma pessoa no mesmo evento e cabe no PgBouncer em modo transação.
* **Consequências.** Uma consulta a mais por carta de evento concedida (sai vazia quando o evento
  não tem bônus). A carta-bônus é sempre uma por pessoa.

### ADR-635 — Troca de repetidas num fato só, com o crédito pelo mesmo motor

* **Contexto.** Repetidas não tinham uso; `user_cards.level` existia e nunca mudava.
* **Decisão.** `tradeDuplicates` faz, numa transação: `UPDATE … quantity - 3, level =
  LEAST(level + 1, 5) WHERE quantity >= 4`; o XP por `applyRewardInTx` (extraído de
  `awardForEvent`, fonte `CARD_TRADE`, valor de `CARD_TRADE_XP` pela raridade, chave
  `card-trade:<tenant>:<troca>`) ou a holográfica pelo `INSERT … ON CONFLICT` da concessão; e a
  auditoria `user_card_trade`. `CARD_TRADE` não conta na ofensiva nem no ranking do evento.
* **Justificativa.** Pagar em outra transação abriria a janela em que a falha consome as cartas
  sem pagar. O `UPDATE` condicional decide os dois cliques simultâneos (invariante 5).
* **Consequências.** `awardForEvent` virou casca de `applyRewardInTx`; quem usa a função interna
  assume o tratamento de unicidade e não tem resgate automático depois do commit.

### ADR-636 — Missão em sequência com uma anterior, lida pela mesma consulta no motor e na tela

* **Contexto.** "A próxima aparece quando a anterior termina."
* **Decisão.** `task_definitions.prerequisiteTaskId` (FK `ON DELETE SET NULL`).
  `loadCompletedPrerequisites` (uma consulta) alimenta `advanceMissions` (pula a travada) e
  `listMissions` (`lockedBy`). `isMissionUnlocked` é a regra; `missionSequenceError` recusa a si
  mesma, a inexistente e o ciclo ao salvar.
* **Justificativa.** Uma leitura só impede que a tela diga "livre" e o motor não conte. Ler as
  concluídas antes do laço faz o fato que fecha a anterior não valer para a próxima.
* **Consequências.** Missão travada continua visível como prévia. Anterior excluída destrava —
  ninguém fica preso numa missão que nunca mais conclui.

---

## 5. Lições Aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| Desenho inicial deixaria sem bônus quem completou antes de a carta-bônus existir | A conferência só rodava na carta NOVA; quem já tinha tudo não recebe carta nova do evento | Conferir em toda carta do evento (nova ou repetida); teste "recebe na próxima carta do evento, mesmo repetida" e mutação M4 |
| A frase "a carta-bônus chega na próxima carta que você ganhar" estava errada | Escrita antes da correção acima: carta de outro evento não confere esta coleção | "chega com a próxima carta **deste evento**" |
| A extração de `applyRewardInTx` caiu no lugar errado na primeira tentativa de `saveMission` | O bloco de validação da sequência foi inserido pelo primeiro `withTenant(... const data = {` do arquivo — o da carta, não o da missão | `tsc` acusou (`prerequisiteTaskId` não existe em `CardTemplateInput`); o bloco foi movido para dentro de `saveMission` |
| `f97` reprovou: `listMissionPrerequisiteOptions` ausente no mock | As páginas de nova/editar missão passaram a ler as opções de anterior na mesma transação | O mock ganhou a função |
| Integração da troca reprovou com `findFirstOrThrow` | O usuário do teste só tinha cartas: concessão de carta não cria perfil de XP | O teste dá um crédito real (`REFERRAL`) antes — como acontece com quem participa |
| `grep` sem arquivo travou a sessão de terminal por 2 minutos | `$(grep -rl … src/components)` vazio deixou o `grep` seguinte lendo a entrada padrão | Busca refeita com a ferramenta de busca; sem efeito no código |

---

## 6. Evidência de Verificação

```text
$ npm run lint                 → 0 erros, 0 avisos
$ npm run typecheck            → 0 erros
$ npm test
 Test Files  400 passed (400)
      Tests  5700 passed (5700)
$ npm run build                → ✓ Compiled successfully in 13.9s
                                 ├ ƒ /t/[tenantSlug]/cartas
                                 ├ ƒ /t/[tenantSlug]/cartas/[cardSlug]
$ npm run db:verify            → Contrato íntegro.
$ npm run db:verify:isolation  → 9/9 verificações passaram.
$ npm run db:partitions        → audit_logs_2026_12 … audit_logs_2027_04 presentes
$ docker compose --profile app up -d --build web worker
  eventflow/web:local     2026-12-05 07:26:09
  eventflow/worker:local  2026-12-05 07:26:08
  GET /t/x/cartas → 307 (no ar, não 404)
$ npx playwright test tests/e2e/f180-colecao-troca-sequencia.spec.ts → 1 passed (14.9s)
$ npm run test:e2e
  1 skipped
  621 passed (22.7m)
```

### Mutações

| Mutação | Teste que reprovou |
|---|---|
| M1 — trocar `pg_advisory_xact_lock` por `SELECT 1` | integração "as DUAS últimas cartas … exatamente um bônus" |
| M2 — `UPDATE` da troca com `quantity >= 3` | integração "com 3 cópias recusa — a primeira nunca entra" |
| M3 — `advanceMissions` sem a trava da sequência | integração "a próxima fica travada, começa do zero" |
| M4 — conferir a coleção só na carta nova | integração "quem completou ANTES de o bônus existir" |
| M5 — troca contando como atividade na ofensiva | integração "XP: … não mexe na ofensiva" |

---

## 7. Comandos Operacionais

```bash
# Cartas-bônus de coleção e o evento de cada uma:
psql "$DATABASE_URL" -c "SELECT ct.name, e.title FROM card_templates ct JOIN events e ON e.id = ct.\"eventId\" WHERE ct.trigger = 'COLLECTION_COMPLETE' AND ct.\"deletedAt\" IS NULL"

# Trocas de repetidas (auditoria):
psql "$DATABASE_URL" -c "SELECT \"userId\", changes, \"createdAt\" FROM audit_logs WHERE \"entityType\" = 'user_card_trade' ORDER BY \"createdAt\" DESC LIMIT 20"

# Sequências de missões:
psql "$DATABASE_URL" -c "SELECT m.name, p.name AS depois_de FROM task_definitions m JOIN task_definitions p ON p.id = m.\"prerequisiteTaskId\" WHERE m.\"deletedAt\" IS NULL"

# Testes da fase:
npx vitest run tests/unit/f180-colecao-troca-sequencia.test.ts tests/integration/f180-colecao-troca-sequencia.test.ts tests/componentes/colecao-troca-sequencia.test.tsx
npx playwright test tests/e2e/f180-colecao-troca-sequencia.spec.ts
```

---

## 8. Dívidas Técnicas e Pontos de Atenção

Nenhuma dívida quitada nem declarada; continuam **37 abertas**.

* **Bônus de quem completou antes, sem carta nova.** Quem já tem o conjunto inteiro quando a
  carta-bônus é criada só a recebe na próxima carta do evento (mesmo repetida). Se nenhuma vier,
  o bônus não cai; a tela diz isso. Uma concessão retroativa, se pedida, é rotina do worker — não
  formulário.
* **Tiragem esgotada da carta-bônus.** Com `maxSupply` atingido, quem completa depois fica sem
  ela, como em qualquer carta de tiragem limitada; a coleção aparece completa e sem o "você ganhou".
* **Troca só da versão comum.** Repetidas holográficas não trocam; não foi pedido.
* **Sequência linear.** Uma anterior por missão; árvore (duas anteriores) não foi pedida.

---

## 9. Checklist de Aceite

- [x] Item 3 — coleção do evento com carta-bônus; o álbum mostra o objetivo, o prêmio e o que falta
- [x] Item 4 — 3 repetidas viram XP ou a versão holográfica; a carta mostra o nível (etiqueta "Nv. N")
- [x] Item 5 — missões em sequência: a próxima aparece travada e começa quando a anterior termina
- [x] Concorrência decidida no banco: trava de transação na coleção, `UPDATE` condicional na troca
- [x] Migração aplicada (`COLLECTION_COMPLETE`, `CARD_TRADE`, `prerequisiteTaskId`)
- [x] Testes: unitários, integração com banco real, componente, E2E e mutações
- [x] Bateria da §4 do `AGENTS.md` com números reais
- [x] `AGENTS.md`, `README.md`, `docs/indice.md` e `docs/capacidades.md` atualizados
