# FASE 179 — Funil de engajamento, pacote pronto de gamificação e ranking por evento

## 1. Sumário Executivo

A F178 fez as missões e as cartas dizerem a verdade para quem participa. A F179 olha para o
outro lado da mesa: o organizador não sabia se a gamificação funcionava (quantos começam,
quantos chegam ao fim, quantos resgatam), começava de uma tela vazia sem saber que gatilho
existe, e só tinha um ranking — o da instituição, em que quem chegou ontem nunca alcança quem
está ali há três anos. Pelo caminho, a fase achou um defeito real: **três telas davam três
números diferentes** para "quantas missões esperam resgate".

São os itens **1, 2, 6 e 7** da lista do humano; os itens **3, 4 e 5** (coleção do evento,
troca de duplicatas e missões em sequência) ficaram para a F180, que precisa de migração.

### Entregas

| # | Item | O que mudou |
|---|---|---|
| A1 | "Pronta para resgatar" com uma régua só | `isClaimableNow` + `listClaimableMissions`: concluída, de missão ativa, visível, não excluída **e da janela em que o resgate ainda é possível** — o mesmo teste que `claimMission` faz. Painel, sino e Conquistas leem dali (ADR-629) |
| A2 | Lembrete no topo do painel | "**2 missões prontas para resgatar**" com o link **Resgatar agora** para `/conquistas#missoes`; some com zero |
| A3 | Resgate automático como opção | Caixa **Resgatar sozinha ao concluir** no formulário da missão, gravada em `task_definitions.metadata.autoClaim` (sem migração). O motor resgata depois do commit pelo MESMO `claimMission` do botão; profundidade máxima 3 (ADR-630) |
| A4 | XP do resgate no evento | `claimMission` passa o `eventId` da missão ao crédito: o resgate de uma missão do evento conta no ranking do evento |
| B1 | Funil de engajamento | `/t/<slug>/administracao/missoes/engajamento` (`task:manage`): por missão, **pessoas** que começaram, concluíram e resgataram, com as taxas (`—` sem denominador) e o degrau que trava, quando há amostra (ADR-631) |
| B2 | A uma ação de concluir | Por missão, quem está a um passo **na janela corrente** (nomes, até 10, e o total) |
| B3 | Cartas mais e menos obtidas | Pessoas distintas por carta (a foil e a comum da mesma pessoa contam uma), sem repetir carta nas duas listas; as menos obtidas começam por "ninguém tem" |
| C1 | Pacotes prontos | **Simpósio** (5 cartas, 5 missões), **Semana Acadêmica** (5 e 5) e **Workshop rápido** (2 e 4), montados com o catálogo de fatos da F178 e a condição validada de `buildCardTriggerCondition` (ADR-632) |
| C2 | Aplicar sem medo | Uma transação; o que já existe (inclusive arquivado) é pulado e relatado; com evento, o identificador ganha o sufixo do evento; duas aplicações simultâneas terminam com UM conjunto. Exige `task:manage` **e** `card-template:manage` |
| C3 | Onde aparece | Aberto na tela vazia de Missões, recolhido quando já há missões; a tela vazia de Cartas aponta para lá |
| D1 | Ranking por evento | Abas em Conquistas (`?ranking=<eventId>`) para os eventos em que a pessoa pontuou; **saldo** de XP daquele evento, com a mesma régua de identidade do ranking da instituição (ADR-633) |

### Números da fase

| Medida | Antes | Depois |
|---|---|---|
| Vitest (aprovados/total) | 5636/5636 (394 arquivos) | **5669/5669 (397 arquivos)** |
| Testes novos | — | 21 unitários + 7 de integração + 5 de componente + 1 E2E |
| E2E (Playwright) | 619 + 1 skip | **620 + 1 skip** |
| Migrações | — | **nenhuma** |
| ADRs | 628 | **633** (ADR-629 … 633) |
| Dívidas abertas | 37 | **37** (nenhuma quitada, nenhuma declarada) |
| Arquivos novos em `src` | — | 10 (4 de domínio, 3 de aplicação, 1 action, 1 componente, 1 página) |

---

## 2. O Problema Mais Difícil da Fase

O lembrete de resgate parecia o item mais simples: o painel já mostrava "N recompensas para
resgatar" na faixa de gamificação. Bastaria subir a frase para o topo.

Ao conferir de onde vinha o número, apareceram **três respostas para a mesma pergunta**:

| Onde | O que contava |
|---|---|
| Painel (`getXpProfile.claimableTasks`) | toda linha `COMPLETED` da pessoa — inclusive a diária de ontem e a missão excluída |
| Sino (F178) | `COMPLETED` de missão ativa, visível e não excluída — inclusive a diária de ontem |
| Conquistas (`listMissions`) | só o progresso da **janela corrente**, porque é o único que `claimMission` encontra |

Na prática, uma diária concluída ontem e não resgatada fazia o painel dizer "1 recompensa
para resgatar" e o sino chamar "resgate X". Em Conquistas, não havia botão. Subir a frase para o
topo teria posto a mentira mais à vista.

O desenho saiu daí: **a regra de resgate é a de `claimMission`**, e qualquer contagem tem de ser
a lista do que ele aceitaria. `isClaimableNow` é a função pura (status, flags da definição e a
chave de período de agora, no fuso da instituição) e `listClaimableMissions` a única leitura; o
painel conta, o sino filtra pela janela de notificações. O teste de integração cria as três
linhas e exige **1** nas três superfícies; a mutação que devolve a contagem antiga reprova.

O mesmo cuidado definiu o resgate automático. A forma óbvia — resgatar dentro da transação do
fato, em `advanceMissions` — não funciona: `claimMission` abre transações próprias e não
enxergaria o progresso ainda não gravado. A forma escolhida é resgatar **depois** do commit, pelo
mesmo `claimMission` do botão. XP, carta e marcação seguem o mesmo caminho e a mesma
idempotência, e uma falha não desfaz o fato (invariante 8).

---

## 3. Decisões Técnicas

**A opção da missão mora no `metadata`, não numa coluna nova.** `task_definitions.metadata`
é JSON e já existia; uma coluna pediria migração, e a F179 foi desenhada sem migração para não
misturar risco de esquema com o resto. A gravação **funde** no que existe
(`mergeMissionOptions`), porque a coluna tem outros donos; o formulário manda um campo oculto
`autoClaimField` para o servidor distinguir "desmarcou" de "o formulário não tinha a caixa" —
sem ele, outro chamador de `saveMission` (o pacote) apagaria a opção.

**O resgate explícito continua sendo o padrão.** A F178 fez do resgate o momento da recompensa
(o botão, a celebração). O automático é para o marco que ninguém precisa resgatar à mão
("inscrição confirmada"). O funil sabe disso: com resgate automático, ele não sugere ligar o
que já está ligado e chama o degrau de "Receberam (automático)".

**Teto de profundidade no resgate em cadeia.** O resgate credita `TASK_COMPLETED`, que pode
concluir outra missão automática. A cadeia é finita por idempotência, mas o teto
(`AUTO_CLAIM_MAX_DEPTH = 3`) a deixa curta por construção, em vez de por argumento.
Descartado: proibir resgate automático em missão de gatilho `TASK_COMPLETED` — tiraria a missão
legítima "resgate 3 missões".

**O funil conta pessoas, com `groupBy`.** O cockpit contava linhas de progresso: a diária
concluída por 3 pessoas em 4 dias aparecia como "12 conclusões". O `groupBy` por missão ×
pessoa × estado devolve uma linha por combinação, não por janela, e o conjunto por degrau tira a
repetição. "A uma ação" lê só `IN_PROGRESS` da janela corrente, com `target > 1` — com meta 1,
"a uma ação" seria todo mundo que ainda não começou.

**Taxa sem denominador é `null`, e o diagnóstico exige amostra.** A régua da F54: "0%
concluíram" numa missão que ninguém começou acusa a meta de um defeito que ninguém testou. O
aviso de gargalo só aparece com 5 pessoas no degrau; com 2, "metade não concluiu" é uma pessoa.

**O pacote é composição, não modelo novo (a régua da F176).** Nenhuma tabela de "pacote":
aplicado, o que nasce são missões e cartas comuns, editáveis e arquiváveis como as outras. Cada
gatilho do pacote é um fato do catálogo da F178 que acontece por ação de quem participa — uma
catraca de unidade prende isso, e prende que toda carta de concessão manual seja prêmio de
alguma missão do pacote (senão ninguém a ganharia).

**Pacote com evento ganha sufixo estável.** O identificador é `<base>-<8 primeiros do UUID do
evento>`: o mesmo pacote em dois eventos não colide, e aplicar de novo no mesmo evento encontra
o que existe e pula. Descartado: sufixo aleatório — repetir duplicaria tudo.

**Ranking do evento é saldo, não crédito bruto.** O estorno de inscrição cancelada é lançamento
negativo no mesmo evento; somar só os créditos premiaria o cancelamento. Quem fica com zero ou
negativo não aparece. A aba só é oferecida para evento em que a pessoa pontuou, e o `?ranking=`
fora dessa lista cai no ranking da instituição — a URL não abre ranking que a tela não ofereceu.

---

## 4. ADRs

### ADR-629 — "Pronta para resgatar" é a lista do que `claimMission` aceitaria

**Contexto.** Painel, sino e Conquistas contavam missões prontas para resgate de três jeitos; o
painel e o sino contavam a diária de ontem, que `claimMission` já não acha.
**Decisão.** `isClaimableNow` (domínio) e `listClaimableMissions` (aplicação) são a única
régua: concluída, ativa, visível, não excluída e com a chave de período de agora. O perfil de
XP, o sino e o lembrete do painel leem dali.
**Justificativa.** A regra de resgate já existia e é a que importa: um aviso só serve se o
botão estiver do outro lado.
**Consequências.** Linha antiga com `periodKey` nula nunca é resgatável (não casava antes
também). A leitura traz até 200 linhas `COMPLETED` por pessoa e filtra em memória — são
missões concluídas e não resgatadas, poucas por definição.

### ADR-630 — Resgate automático como opção gravada, executado depois do commit

**Contexto.** Missão-marco ("inscrição confirmada") obrigava a pessoa a resgatar à mão algo que
não era um feito.
**Decisão.** `metadata.autoClaim` na definição; `advanceMissions` devolve a opção em cada
`MissionUpdate`, e `awardForEvent`, depois do commit, chama `claimMission` (import dinâmico,
por ciclo de módulos) para as recém-concluídas, com profundidade máxima 3.
**Justificativa.** O mesmo caminho do botão: nenhuma segunda implementação de "dar XP e carta".
**Consequências.** Falha no resgate automático vira log; a missão fica concluída e o botão
continua lá. O resgate usa o instante do fato; fato com data passada pode cair noutra janela e
não resgatar (aviso no log).

### ADR-631 — Funil de engajamento em pessoas, com `null` sem denominador

**Contexto.** O cockpit contava linhas de progresso e não dizia onde a jornada trava.
**Decisão.** Tela própria com três degraus por pessoa distinta, taxas `null` sem denominador,
diagnóstico só com amostra de 5 e a partir do primeiro degrau que trava, "a uma ação" na
janela corrente, e posse de carta por pessoa distinta.
**Justificativa.** O organizador age sobre pessoas (mandar recado, mudar a meta), não sobre
janelas.
**Consequências.** "A uma ação" lê até 5.000 linhas `IN_PROGRESS` da instituição por
renderização — ver §8.

### ADR-632 — Pacotes prontos como composição do catálogo de fatos

**Contexto.** A tela vazia de Missões e de Cartas era uma barreira.
**Decisão.** Três pacotes constantes no domínio, planejados por função pura (pula o que existe,
liga prêmio ao identificador final, sufixo por evento) e aplicados numa transação, com
auditoria por item. Exige as duas permissões de catálogo.
**Justificativa.** O mesmo contrato dos templates da F176: preenche o vazio, nunca sobrescreve.
**Consequências.** Missão de pacote sem evento é da instituição: o XP do resgate dela não entra
no ranking de evento. Carta arquivada com o mesmo identificador é pulada e não vira prêmio.

### ADR-633 — Ranking por evento é o saldo de XP do evento

**Contexto.** O ranking da instituição soma a vida inteira; num congresso, o recém-chegado
nunca aparece.
**Decisão.** `getEventLeaderboard` agrupa `xp_transactions` por pessoa com `eventId` do
evento, soma o saldo, tira zero e negativo, desempata por `userId` e passa a identidade por
`leaderboardIdentity`. As abas listam os eventos em que a pessoa tem XP.
**Justificativa.** `xp_transactions.eventId` já era gravado e indexado; a régua de ocultação
(F62) é a mesma.
**Consequências.** Pessoa sem `userXpProfile` não aparece (fail-closed). O XP do resgate só
conta no evento se a missão for do evento (ADR-630, A4).

---

## 5. Lições Aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| Painel dizia "1 recompensa para resgatar" e Conquistas não tinha botão | Três contagens diferentes; o painel contava toda linha `COMPLETED`, inclusive a diária de ontem | Régua única `isClaimableNow` (ADR-629), presa por teste de integração com as três superfícies |
| A mutação "o funil conta linhas" **sobreviveu** à primeira versão do teste | O `groupBy` já juntava janelas do mesmo estado; nenhuma pessoa do teste aparecia em dois estados | A pessoa do teste resgatou numa janela e voltou a jogar noutra (como na diária); a mutação passou a reprovar |
| Teste de unidade da mensagem do pacote esperava "1 carta e 0 missões criada" | A frase citava os dois números sempre e concordava o verbo com o total | A mensagem só cita o que foi criado: "1 carta criada" |
| `f97` reprovou: `tx.event.findMany is not a function` | O cockpit de missões passou a ler os eventos do seletor do pacote na mesma transação; o mock não tinha o método | O mock ganhou `findMany`; a transação continua sendo uma |
| `f78` reprovou: 135 telas, esperado 134 | A tela nova de engajamento entrou na varredura do topo único | A âncora subiu para 135/118, com a linha da F179 no comentário |
| Componente não achava a caixa "Resgatar sozinha ao concluir" pelo rótulo | O `CheckboxField` põe a dica dentro do `<label>`; o nome acessível é rótulo + dica | O teste casa pelo início do nome (expressão regular) |

---

## 6. Evidência de Verificação

```text
$ npm run lint                 → 0 erros, 0 avisos
$ npm run typecheck            → 0 erros
$ npm test
 Test Files  397 passed (397)
      Tests  5669 passed (5669)
$ npm run build                → ✓ Compiled successfully in 32.8s
                                 ├ ƒ /t/[tenantSlug]/administracao/missoes/engajamento
$ npm run db:verify            → Contrato íntegro.
$ npm run db:verify:isolation  → 9/9 verificações passaram.
$ npm run db:partitions        → audit_logs_2026_12 … audit_logs_2027_04 presentes
$ docker compose --profile app up -d --build web worker
  eventflow/web:local     2026-12-04 22:38:13
  eventflow/worker:local  2026-12-04 22:38:11
  GET /t/x/administracao/missoes/engajamento → 307 (rota nova no ar, não 404)
$ npm run test:e2e
  1 skipped
  620 passed (26.0m)
```

### Mutações

| Mutação | Teste que reprovou |
|---|---|
| `claimableTasks` volta a contar toda linha `COMPLETED` | integração "painel, sino e Conquistas contam 1" |
| Tirar a chamada do resgate automático em `awardForEvent` | integração "a missão marcada se resgata sozinha" |
| `claimMission` sem o `eventId` da missão | integração "a missão marcada se resgata sozinha" (XP sem evento) |
| Funil conta pessoa × estado no degrau "começaram" | integração "conta pessoas, não janelas" (depois do reforço — ver §5) |
| Ranking do evento sem o filtro `eventId` | integração "soma o saldo DO evento" |
| Pacote sem ligar a carta-prêmio | integração "cria cartas e missões ligadas" |
| Caixa do resgate automático sempre desmarcada | componente "missão gravada com a opção: a caixa vem marcada" |

---

## 7. Comandos Operacionais

```bash
# Missões com resgate automático:
psql "$DATABASE_URL" -c "SELECT slug, name FROM task_definitions WHERE metadata->>'autoClaim' = 'true' AND \"deletedAt\" IS NULL"

# O que um pacote criou (auditoria por item):
psql "$DATABASE_URL" -c "SELECT \"entityType\", changes->'name'->>'to' AS nome, \"createdAt\" FROM audit_logs WHERE changes ? 'pack' ORDER BY \"createdAt\" DESC LIMIT 20"

# Saldo de XP por pessoa num evento (o que o ranking mostra):
psql "$DATABASE_URL" -c "SELECT \"userId\", SUM(amount) FROM xp_transactions WHERE \"eventId\" = '<eventId>' GROUP BY 1 HAVING SUM(amount) > 0 ORDER BY 2 DESC"

# Testes da fase:
npx vitest run tests/unit/f179-funil-pacote-ranking.test.ts tests/integration/f179-funil-pacote-ranking.test.ts tests/componentes/funil-pacote-ranking.test.tsx
npx playwright test tests/e2e/f179-funil-pacote-ranking.spec.ts
```

---

## 8. Dívidas Técnicas e Pontos de Atenção

Nenhuma dívida quitada nem declarada; continuam **37 abertas**.

* **Escala do "a uma ação".** A tela lê até 5.000 linhas `IN_PROGRESS` da instituição por
  renderização e filtra em memória (o Prisma não compara duas colunas no `where`). Com a carga
  de 3.000 pessoas da F177 isso cabe; muito acima disso, a leitura vira SQL com
  `progress = target - 1`.
* **O funil é da instituição inteira.** Não há filtro por evento; missão de evento aparece com a
  dos outros. Se o uso pedir, o filtro é `taskDefinition.eventId` na mesma leitura.
* **Resgate automático com fato de data passada.** O resgate usa o instante do fato; se a janela
  daquele instante já não é a corrente, `claimMission` não acha o progresso e o resgate vira
  log (a missão fica para o botão).
* **F180** recebe os itens 3, 4 e 5 da lista (coleção do evento com carta-bônus, troca de
  duplicatas e nível da carta, missões em sequência), que pedem migração (`CardTrigger` e
  `XpSourceKind` novos).

---

## 9. Checklist de Aceite

- [x] Item 1 — funil por missão (começaram, concluíram, resgataram), cartas mais e menos obtidas e quem está a uma ação
- [x] Item 2 — lembrete no sino e no topo do painel, com o mesmo número de Conquistas; resgate automático como opção da missão
- [x] Item 6 — pacote pronto (Simpósio, Semana Acadêmica, Workshop rápido) com 4 a 6 missões e cartas coerentes, na tela vazia
- [x] Item 7 — ranking por evento, além do da instituição
- [x] Defeito achado e corrigido: três contagens de "pronta para resgatar"
- [x] Sem migração
- [x] Testes: unitários, integração com banco real, componente, E2E e mutações
- [x] Bateria da §4 do `AGENTS.md` com números reais
- [x] `AGENTS.md`, `README.md`, `docs/indice.md` e `docs/capacidades.md` atualizados
