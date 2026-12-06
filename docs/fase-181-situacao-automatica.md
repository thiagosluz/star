# FASE 181 — A situação do evento acompanha o relógio

## 1. Sumário Executivo

A pergunta que abriu a fase: *"quando o evento termina, ele vira Encerrado sozinho ou preciso ir
em Dados e trocar?"* A resposta era **as duas coisas, dependendo de onde se olha**. A página
pública, a API e o crachá mostravam a situação **derivada** do relógio (`deriveEventStatus`); a
coluna `events.status` só mudava pela mão da organização. E tudo o que **filtra pela coluna** —
o diretório de eventos passados, o contador "em andamento" da governança, o seletor de situação
na tela de Dados — continuava vendo "Inscrições abertas" num evento da semana passada.

A rotina **`event-status`** do worker passa a gravar a situação que o relógio já sabe, de 15 em
15 minutos, com três limites que não se negociam:

* **só para a frente** — encerrar antes da data, fechar as inscrições antes do prazo ou abri-las
  antes da janela são decisões da organização, e a rotina nunca as desfaz;
* **só o que a data declara** — abrir ou fechar inscrições exige a janela preenchida; começar e
  terminar não (todo evento tem início e fim);
* **rascunho, cancelado e arquivado não são tocados**.

Cada troca entra na **trilha de auditoria** sem autor e com `origem: rotina`, e as projeções
públicas da instituição são **invalidadas** depois do commit.

### Entregas

| # | Item | O que mudou |
|---|---|---|
| 1 | Regra pura | `src/domain/events/event-status-schedule.ts`: `scheduledEventStatus(event, now)` devolve o alvo ou `null`; `EVENT_STATUS_SEQUENCE` e `CLOCK_DRIVEN_STATUSES` (ADR-637) |
| 2 | Varredura | `src/lib/events/event-status-sweep.ts`: `runEventStatusSweep({ now?, tenantIds? })` — `systemClient` lista as instituições ativas, cada uma lida e escrita em `withTenant`; `updateMany` condicional à situação lida; auditoria na mesma transação; `invalidatePublicEventCache({ includeDirectory: true })` depois do commit; falha de uma instituição não derruba as outras |
| 3 | Catálogo e worker | `event-status` em `JOB_CATALOG` ("Situação dos eventos", `*/15 * * * *`, "eventos atualizados"), `EVENT_STATUS_JOB` em `SCHEDULED_JOBS` e o ramo no worker via `runTracked` — aparece em `/superadmin/rotinas` com saúde, histórico e "Executar agora" |
| 4 | CLI | `npm run events:status [-- --agora=<ISO>]` (`prisma/scripts/sync-event-status.ts`), a MESMA função do worker; sai com 1 se alguma instituição falhar |
| 5 | Comentário corrigido | `deriveEventStatus` dizia "usado por jobs para transicionar automaticamente" — nunca foi; agora diz o que é (o que as telas MOSTRAM) e aponta para a regra que GRAVA |
| 6 | "No ar" ≠ "aceita inscrição" (correção na revisão) | `LIVE_EVENT_STATUSES` (publicado, inscrições abertas ou encerradas, em andamento) no contador "Eventos publicados" de `getAdminOverview` e no Panorama, que passou a dizer "no ar" |
| 7 | A porta do autor não fecha com a do público (correção na revisão) | `src/lib/review/submission-targets.ts`: `findOpenCalls` (chamada aberta pela janela DELA, em evento público — `CALL_EVENT_STATUSES`) e `findLegacySubmissionEvents` (trilha sem chamada, até o evento começar — `LEGACY_SUBMISSION_EVENT_STATUSES`), lidas por `/submissoes` e `/submissoes/nova` no lugar das consultas escritas à mão |

### Números da fase

| Medida | Antes | Depois |
|---|---|---|
| Vitest (aprovados/total) | 5784/5784 (407 arquivos)¹ | **5801/5801 (409 arquivos)** |
| Testes novos | — | 10 unitários + 7 de integração (2 + 3 da correção na revisão) |
| E2E (Playwright) | 621 + 1 skip | **622 + 1 skip** (+1: `caixa-de-mensagens`, da revisão da caixa; o cenário das rotinas passou a exigir 8) |
| Migrações | — | **0** (a coluna e o enum já existiam) |
| ADRs | 636 | **637** (ADR-637) |
| Rotinas no catálogo | 7 | **8** |
| Dívidas abertas | 37 | **37** |

¹ Inclui a revisão da caixa de entrada do participante (`/minhas-mensagens` com filtros,
busca e paginação), entregue fora de fase logo antes desta e ainda não registrada em documento
de fase.

---

## 2. O Problema Mais Difícil da Fase

**`deriveEventStatus` já existia, e gravá-lo seria o defeito.**

O atalho óbvio era um laço `status = deriveEventStatus(event, now)`. O primeiro teste da fase o
refutou sem querer: a asserção "o evento encerrado antes da data continua encerrado" foi escrita
contra `deriveEventStatus` esperando `FINISHED` — e recebeu `REGISTRATION_OPEN`. A função
responde "qual seria a situação **pelas datas**", e não sabe nada do que a organização decidiu.
Gravada às cegas, ela:

* reabriria as inscrições que a organização fechou antes do prazo (o evento lotou, a sala caiu);
* traria de volta a "Em andamento" o evento encerrado mais cedo;
* abriria inscrições de um evento PUBLICADO como vitrine, sem janela declarada.

Por isso a regra gravada é outra função, `scheduledEventStatus`, com duas restrições que a
derivada não tem: a **ordem do ciclo de vida** (`PUBLISHED → REGISTRATION_OPEN →
REGISTRATION_CLOSED → IN_PROGRESS → FINISHED`, e o alvo só vale se estiver À FRENTE) e a
**declaração** da janela de inscrição. A derivada continua servindo à exibição, que é o que ela
sempre fez.

---

## 3. Decisões Técnicas

* **Pular marcos é permitido; recuar, não.** O evento esquecido em `PUBLISHED` e já terminado vai
  direto para `FINISHED` numa passada — passar por `REGISTRATION_OPEN` só geraria trilha falsa.
* **O fim é exclusivo do instante** (`now > endsAt`), igual a `deriveEventStatus`: no último
  milissegundo o evento ainda está em andamento. Divergir aqui faria a tela pública e a coluna
  discordarem por um instante a cada evento.
* **A escrita é condicional à situação lida** (`updateMany ... where status = <lida>`). Se a
  organização trocar a situação no meio da passada, a troca dela vence e a rotina conta zero —
  resposta de negócio (invariante 5), não erro. Sem trava explícita: a passada é curta e a
  disputa é rara; o condicional basta.
* **A leitura já filtra quem tem marco vencido** (`startsAt ≤ agora` ou janela vencida). Eventos
  futuros sem janela nem são lidos; o teto de 500 por instituição é folgado para 15 minutos.
* **Auditoria sem autor, com origem.** `userId: null` + `changes.origem = rotina`: quem pergunta
  "quem encerrou meu evento?" encontra a resposta na trilha que já consulta. Alternativa descartada:
  um usuário-sistema — inventaria uma pessoa e um vínculo para cada instituição.
* **Cache invalidado depois do commit, por instituição, com o diretório.** Invalidar dentro da
  transação poderia repovoar o cache com o dado antigo antes do commit. Falha de invalidação é
  aviso no log: o TTL do cache cobre.
* **`tenantIds` opcional.** Nasceu do teste de integração — com um "agora" fixo, a passada
  encerraria os eventos do seed e de outros arquivos —, e serve à operação pontual.
* **Instituição suspensa fica de fora**, como nas outras varreduras: suspensão corta tráfego e a
  rotina não deve produzir fatos (nem trilha) lá.
* **Sem migração.** O enum `EventStatus` e a coluna já existiam; a fase é só quem escreve nela.
* **Quem lia a coluna como "evento vivo" precisou de régua própria.** Cinco lugares filtravam
  `PUBLISHED`/`REGISTRATION_OPEN` como atalho de "o evento está no ar" — verdade enquanto a
  situação só mudava à mão, falso depois da rotina. Três deles eram defeito e foram corrigidos
  (contador do painel, Panorama e as duas telas de submissão). Os da governança e da vitrine
  (`global-repository`, `countOpenEvents`) contam **eventos com inscrição aberta e por vir** —
  a pergunta deles é essa mesma, e a rotina só os deixa mais corretos; ficaram como estavam.
* **A chamada não herda a porta do público.** Fechar a inscrição de participantes nada diz
  sobre a chamada de trabalhos, que tem janela própria: ela aparece enquanto o evento é público
  e a janela dela está aberta (a régua da página pública da chamada). O caminho antigo pela
  trilha, sem janela, vale até o evento começar.

---

## 4. ADRs

### ADR-637 — A situação gravada avança com o relógio, só para a frente e só pelo que a data declara

**Contexto.** A situação do evento era gravada só pela organização e ficava para trás; as telas
públicas mostravam a derivada, e os filtros liam a gravada. Gravar a derivada desfaria decisões
da organização (encerrar cedo, fechar inscrições antes do prazo, abrir antes da janela).

**Decisão.** Uma rotina do worker (`event-status`, de 15 em 15 minutos, também por CLI e
"Executar agora") grava `scheduledEventStatus`: o alvo pelas datas **somente se estiver à frente**
da situação atual na sequência do ciclo de vida; abrir/fechar inscrições somente com a janela
declarada; `DRAFT`, `CANCELED` e `ARCHIVED` nunca. Escrita condicional, auditoria sem autor com
`origem: rotina` na mesma transação, cache público invalidado depois do commit.

**Justificativa.** Avançar é o que o relógio sabe; recuar é desfazer uma decisão humana que o
relógio desconhece. A declaração da janela separa "evento-vitrine" de "evento com inscrição".

**Consequências.** A coluna passa a ser confiável para filtro (diretório, contadores). A
organização que quiser reabrir depois do avanço troca à mão em Dados — e a rotina não desfaz a
troca enquanto o alvo não estiver à frente. Até 15 minutos de atraso entre o marco e a coluna.

---

## 5. Lições Aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| O teste "encerrado antes da data continua encerrado" falhou: `deriveEventStatus` devolveu `REGISTRATION_OPEN` | A função de exibição ignora a decisão gravada — exatamente o defeito que a rotina teria se a usasse | A asserção passou a documentar o comportamento da derivada, e a rotina usa `scheduledEventStatus` |
| O primeiro desenho do teste de integração rodaria a passada em TODAS as instituições com um "agora" fixo | A varredura é cross-tenant por natureza; o "agora" do teste encerraria os eventos do seed | `tenantIds` opcional em `runEventStatusSweep`, usado pelo teste |
| A primeira bateria E2E da fase: `f107` (2) esperou o campo `message-subject` até o tempo acabar | A ficha do participante passou a abrir o compositor só por `?novo=1` (commit anterior, `fa434f6`), e o cenário ainda abria a ficha pura | O cenário abre `/participantes/<id>?novo=1`, a entrada única do recado |
| `caixa-de-mensagens` falhou na bateria completa e passou sozinho (1 de 2) | `waitForResponse(POST)` aceitava QUALQUER POST — o sino também faz POST, respondia primeiro, e a navegação seguinte cancelava a Server Action de "marcar como lida" | A espera passou a ser o BANCO (`expect.poll` na contagem de não lidas); 3 de 3 depois |
| `f62` (20) acusou 1.546 pixels na aba "Segmentos" | A aba **Conversas** (`fa434f6`) entrou na barra da Comunicação; a linha de base era anterior | Conferida a imagem de diferença (só a barra de abas mudou) e atualizada só esta linha de base |
| Na análise de UX antes do piloto, o painel mostrou **0 eventos publicados** com um evento em andamento, e `/submissoes` deixou de oferecer a chamada aberta de um evento com a inscrição do público encerrada | Contador e telas de submissão filtravam `PUBLISHED`/`REGISTRATION_OPEN` à mão como "evento vivo"; a rotina passou a mover a situação para `REGISTRATION_CLOSED`/`IN_PROGRESS` | Listas nomeadas no domínio (`LIVE_EVENT_STATUSES`, `CALL_EVENT_STATUSES`, `LEGACY_SUBMISSION_EVENT_STATUSES`), consultas de submissão num serviço só e 3 testes de integração que rodam DEPOIS da passada — conferidos falhando com as listas antigas (3 de 3 vermelhos) |
| O comentário de `deriveEventStatus` dizia "usado por jobs para transicionar automaticamente" | Comentário escrito para uma rotina que nunca existiu — e que respondeu errado à pergunta do usuário que abriu a fase | Reescrito: diz o que a função é e aponta para a regra que grava |

---

## 6. Evidência de Verificação

```text
npm run lint                  → LINT EXIT 0 (0 erros, 0 avisos)
npm run typecheck             → TSC EXIT 0
npm test                      → Test Files 409 passed (409) · Tests 5801 passed (5801)
npm run build                 → ✓ Compiled successfully
npm run db:verify             → Contrato íntegro.
npm run db:verify:isolation   → 9/9 verificações passaram.
npm run db:partitions         → todas as partições do intervalo já existiam

docker compose --profile app up -d --build web worker
docker images                 → eventflow/web 6 seconds ago · eventflow/worker 7 seconds ago
npm run test:e2e              → 622 passed (11.6m) · 1 skipped
  ok 61 automation-routines.spec.ts › 2. o operador vê as oito rotinas, com cadência, saúde e histórico

npm run events:status -- --agora=2020-01-01T00:00:00Z
                              → Atualizados: 0 em 12 instituições
```

A primeira bateria E2E terminou com **619 + 3 falhas** (as três da §5, nenhuma desta fase);
a segunda, depois das correções, com **622 + 1 skip** e nenhum vermelho.

**Depois da correção na revisão (contador e submissões, §1 itens 6–7)** — bateria repetida:

```text
npm run lint · npm run typecheck   → EXIT 0 · EXIT 0
npm test                           → Test Files 409 passed (409) · Tests 5801 passed (5801)
npm run build                      → ✓ Compiled successfully
db:verify · isolation · partitions → Contrato íntegro. · 9/9 · todas já existiam
docker compose --profile app up -d --build web worker → eventflow/web 10 seconds ago
npx playwright test (7 arquivos que passam por /submissoes: f106, f109, f51, f56, f74, f84, peer-review)
                                   → 26 passed
```

A bateria E2E completa (622) não foi repetida: a correção só troca a consulta das duas telas
de submissão e o número de dois contadores, e os cenários que passam por elas rodaram acima.

O worker do contêiner, pelo relógio (não pelo teste):

```text
00:00:00 worker: situação dos eventos atualizada  changed=2 tenants=14 failures=0
00:15:00 worker: situação dos eventos atualizada  changed=0 tenants=24 failures=0
00:15:00 worker: rotina concluída  key=event-status items=0 label="eventos atualizados"
```

A primeira passada real atualizou os dois eventos de demonstração que estavam para trás; a
segunda não encontrou nada a fazer — a idempotência medida fora do teste.

---

## 7. Comandos Operacionais

```bash
npm run events:status                          # passada agora, em todas as instituições ativas
npm run events:status -- --agora=2027-01-01T00:00:00Z   # conferir um cenário
# /superadmin/rotinas → "Situação dos eventos" → "Executar agora"
psql "$DATABASE_URL" -c "SELECT \"entityId\", changes FROM audit_logs WHERE changes->'origem'->>'to' = 'rotina' ORDER BY \"createdAt\" DESC LIMIT 20"
```

---

## 8. Dívidas Técnicas e Pontos de Atenção

* **Nenhuma dívida nova.** Até 15 minutos de atraso é deliberado (cadência).
* **Atenção:** quem reabre manualmente as inscrições de um evento depois do prazo declarado verá
  a rotina fechá-las de novo na próxima passada — a janela declarada é a decisão vigente. Para
  reabrir de verdade, estende-se `registrationClosesAt` em Dados.
* **Atenção:** a primeira passada em produção atualiza de uma vez todos os eventos atrasados; o
  número aparece no registro da execução em `/superadmin/rotinas`.

---

## 9. Checklist de Aceite

- [x] A situação avança sozinha pelos marcos de data (abertura, fechamento, início, fim)
- [x] Só para a frente: encerramento, fechamento e abertura antecipados não são desfeitos
- [x] Abrir/fechar inscrições só com a janela declarada
- [x] `DRAFT`, `CANCELED` e `ARCHIVED` intocados; evento excluído e instituição suspensa fora
- [x] Escrita condicional à situação lida; idempotente (segunda passada não muda nem audita)
- [x] Cada troca na trilha de auditoria, sem autor, com `origem: rotina`
- [x] Cache público da instituição invalidado depois do commit
- [x] Rotina no catálogo, no agendador, no worker, no painel e por CLI
- [x] Testes unitários e de integração; E2E das rotinas exige as oito
- [x] Evento movido pela rotina continua contado como publicado e com a chamada visível ao autor
- [x] Bateria de verificação (§6)
