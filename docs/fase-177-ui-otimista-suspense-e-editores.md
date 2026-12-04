# FASE 177 — UI otimista, e `<Suspense>` e `next/dynamic` medidos antes de aplicar

## 1. Sumário Executivo

O pedido tinha três frentes: **`useOptimistic`** em favoritos, checklist de confirmação, recados
e quadro de demandas; **`<Suspense>` granular nas 6 páginas administrativas mais pesadas**; e
**`next/dynamic` nos editores pesados**. As três foram feitas na ordem em que se mede: primeiro
a reação da tela, depois o tempo do servidor com volume de verdade, depois os bytes de
JavaScript. Duas delas terminaram **sem mudança no produto**, e a fase registra por quê com o
número na mão: só uma página tinha uma parte lenta separável do resto — e nela o `<Suspense>`
escondia o quadro de quem está sem JavaScript —, e adiar os editores **aumentou** o JavaScript
em vez de diminuir.

### Entregas

| # | Item | O que mudou |
|---|---|---|
| 1 | Quadro de demandas otimista | Arrastar um cartão ou usar Alt + ↑/↓ muda a coluna **na hora**; o cartão fica marcado "salvando" (`data-pending`, `aria-busy`) até o servidor confirmar, e volta ao lugar com o motivo se ele recusar (`ALREADY_MOVED`, sem permissão). O movimento é uma função pura de domínio (ADR-620) |
| 2 | Recados otimistas | A resposta entra na conversa como "Você · enviando…" antes de o servidor responder; se ele recusar, a resposta sai da conversa e **o texto volta para a caixa**. "Marcar como lida" vira "lida agora" na hora e volta com aviso se falhar (ADR-621) |
| 3 | Favoritos e checklist | Já eram otimistas (F161/F37). Ganharam o que faltava: testes de componente que provam a troca imediata e a volta quando o servidor recusa |
| 4 | `<Suspense>` medido e desfeito | Com volume real só o quadro de demandas tinha parte lenta separável (primeiro byte 116 → 49 ms com `<Suspense>`). Foi desfeito porque, sem JavaScript, o conteúdo transmitido fica escondido e o quadro tem de funcionar sem ele (F38/F50). Ficou a seção separada: falha na leitura do quadro vira aviso dentro dele (ADR-622) |
| 5 | Medidores de desempenho | `ops/perf/carga-de-evento.mjs` (um congresso de 3.000 pessoas numa instituição própria), `ops/perf/paginas-admin.mjs` (primeiro byte e total de 21 páginas) e `ops/perf/js-dos-editores.mjs` (bytes de script antes e depois do `load`) |
| 6 | `next/dynamic` nos editores | **Medido e não aplicado**: as duas formas tentadas pioraram ou empataram, e nada passou para depois do `load` (ADR-623) |

### Números da fase

- **Migrações:** 0 · **Tabelas novas:** 0 · **Permissões novas:** 0
- **Vitest:** **5605/5605** (391 arquivos; eram 5589 em 389)
- **Testes novos:** 6 de unidade (`f177-movimento-otimista`), 10 de componente (`ui-otimista`), 1 E2E com a resposta do servidor segurada
- **Playwright:** **618 passando + 1 skip** (eram 617); `participant-center` passou a esperar o banco, porque o "lida" agora aparece antes da gravação
- **ADRs:** 620 … 623 · **Dívidas:** 36 (+1, **E96**: a lista de certificados da instituição não é paginada)

---

## 2. O Problema Mais Difícil da Fase

**Saber onde `<Suspense>` muda alguma coisa.** No banco de desenvolvimento o seed tem cinco
inscrições, e as 21 páginas administrativas respondiam todas entre 28 e 74 ms. Com esse volume
qualquer `<Suspense>` "funciona" e nenhum melhora nada: o esqueleto pisca e some. Escolher "as 6
mais pesadas" pela intuição (as que têm mais código, mais consultas) teria posto esqueleto em
páginas que não esperam por nada.

A fase criou primeiro a régua: uma instituição de carga separada (`carga-f177`) com o volume de
um congresso médio — 3.000 pessoas, 6.000 inscrições, 2.400 presenças e certificados, 300
trabalhos, 20 atividades e um quadro com 200 demandas — e um medidor que pede cada página 8
vezes e relata a mediana do **primeiro byte** (quando a pessoa vê algo) e do **total** (quando a
página termina). `<Suspense>` só ajuda quando os dois estão longe e a parte lenta pode sair
depois sem esconder o que a pessoa veio fazer.

Com a carga, antes da fase:

| Página | Primeiro byte (ms) | Total (ms) | Leitura |
|---|---|---|---|
| Certificados do evento | 54 | 164 | já transmite em partes (F149) |
| **Demandas** | **116** | **123** | uma consulta grande (`loadDemandBoard`, 47–100 ms) segura a página inteira |
| Certificados da instituição | 84 | 93 | lista os 2.400 sem paginação — o remédio é paginar (**E96**), não esqueleto |
| Raiz do evento | 75 | 76 | o painel de prontidão É o conteúdo |
| Programação | 62 | 63 | idem |
| Participantes | 31 | 53 | já transmite em partes |
| As outras 15 | 27–46 | 27–46 | — |

Só **uma** página tinha a forma certa: lenta, com o lento separável (o quadro) e um começo útil
sem ele (cabeçalho, equipes, troca de visão). As outras ou já transmitiam, ou eram rápidas
demais para o esqueleto aparecer, ou eram lentas por um motivo que esqueleto não resolve.

E nessa uma o `<Suspense>` funcionou na medida (116 → 49 ms) e **quebrou no E2E**: o Next
manda o conteúdo transmitido dentro de um `<div hidden>` e quem o põe no lugar do esqueleto é
um script inline. Sem JavaScript, o quadro nunca aparece — e o quadro de demandas é justamente
a tela que a F38/F50 provou funcionar sem JavaScript (dívida E50, com E2E próprio). O mesmo
mecanismo fez o teste de teclado focar um cartão que ainda estava escondido. Entre 67 ms a
menos no primeiro byte e a tela deixar de funcionar para quem não roda script, a fase ficou
com a tela funcionando: o `<Suspense>` saiu, e a régua ficou para a próxima página que
precisar.

---

## 3. Decisões Técnicas

**O quadro passou a ser desenhado no cliente.** Para o cartão mudar de coluna antes da
resposta, quem desenha as colunas tem de ter o estado otimista — e `useOptimistic` só existe em
componente cliente. O quadro era um Server Component com o arrasto (`DemandBoardDnd`) por cima,
reordenando o DOM só depois da resposta. Agora o servidor entrega as colunas como dado e
`DemandKanbanColumns` (cliente) as desenha a partir do estado otimista; o formulário sem
JavaScript (F38/F50) continua no mesmo cartão. Alternativa descartada: mexer no DOM à mão no
arrasto — duas fontes de verdade, e o React desfaria na renderização seguinte.

**O movimento é uma função pura de domínio.** `applyOptimisticDemandMove` tira o cartão da
coluna de origem e o insere na posição pedida, com o índice contado **sem** o próprio cartão (a
mesma convenção do servidor), corrigindo índice fora da faixa e ajustando o `totalCards` das
duas colunas quando o cartão atravessa. Cartão ou coluna desconhecidos devolvem o quadro como
está. Ficar no domínio é o que permite provar as bordas sem navegador.

**A chamada otimista vem ANTES do `await`, dentro da transição.** `useOptimistic` só vale
dentro de uma transição ou de uma action de formulário; fora, o React avisa e o estado não
volta. O `DemandBoardDnd` recebeu `onOptimisticMove` e o chama dentro do `startTransition`, logo
antes de `await action(...)`, no arrasto e no teclado. Quando a transição termina — com sucesso
ou recusa —, o estado otimista some e vale o que o servidor desenhou; a recusa não precisa de
código de desfazer.

**No recado, a recusa devolve o texto.** O formulário do React limpa os campos depois de uma
action. Na falha, quem escreveu perderia a resposta. A action embrulhada devolve
`{ ...resultado, draft: corpo, attempt }`, e a caixa é remontada pela chave `attempt` com o
`draft` como valor inicial. Alternativa descartada: caixa controlada por estado — reintroduz o
problema da armadilha 106 (estado e DOM divergindo antes da hidratação).

**A seção do quadro ficou separada, sem `<Suspense>`.** O quadro saiu da página para
`DemandBoardSection` (servidor, assíncrona); a página resolve o que vem da URL (`vista`,
filtros) e o cabeçalho. Uma falha da leitura do quadro vira aviso **dentro da seção**
(`demand-board-error`) em vez de derrubar a página. O `<Suspense>` em volta dela foi medido e
desfeito (ADR-622).

**`next/dynamic` medido em duas formas e não aplicado.** Ver ADR-623.

---

## 4. ADRs

### ADR-620 — O quadro de demandas é desenhado no cliente a partir de um movimento puro

**Contexto.** O arrasto e o Alt + ↑/↓ esperavam o servidor para mudar o cartão de lugar. Com
latência real, a pessoa soltava o cartão e ele "voltava" por um instante.

**Decisão.** O servidor entrega as colunas como dado; `DemandKanbanColumns` (cliente) as desenha
de `useOptimistic`, alimentado por `applyOptimisticDemandMove` (`src/domain/events/
demand-optimistic-rules.ts`). O `DemandBoardDnd` chama `onOptimisticMove` dentro da transição,
antes da escrita. O cartão em voo leva `data-pending="true"`, `aria-busy` e "salvando".

**Justificativa.** A regra de onde o cartão vai é a mesma do servidor e precisa ser provada nas
bordas (índice negativo, além do fim, mesma coluna, coluna desconhecida); no domínio isso é
teste de unidade. A volta em caso de recusa vem de graça do fim da transição.

**Consequências.** O quadro passou a depender de JavaScript para o movimento otimista; sem ele,
o formulário por cartão segue funcionando (F38). O `DemandBoardDnd` ficou com 308 linhas — acima
das 300 da régua SRP, por oito linhas; registrado em §8.

### ADR-621 — O recado otimista devolve o rascunho quando o servidor recusa

**Contexto.** Responder um recado e marcá-lo como lido esperavam o servidor; a resposta só
aparecia na conversa depois do ida e volta.

**Decisão.** Cada recado é um `InboxEntryItem` com dois estados otimistas: lido
(`useOptimistic(lido, () => true)`) e respostas (`useOptimistic(respostas, acrescentar)`). A
resposta pendente aparece como "Você · enviando…" (`inbox-reply-pending-<id>`). Na recusa, a
action devolve `draft` e `attempt`, e a caixa é remontada com o texto de volta.

**Justificativa.** Otimismo sem devolver o texto troca uma espera por uma perda: quem escreveu
um parágrafo e recebeu "falhou" teria de reescrever.

**Consequências.** "Lida agora" é o rótulo otimista; a data exata aparece na próxima leitura do
servidor.

### ADR-622 — `<Suspense>` não entra em tela que promete funcionar sem JavaScript

**Contexto.** O pedido era `<Suspense>` nas 6 páginas administrativas mais pesadas. Com a carga
`carga-f177`, só o quadro de demandas tinha primeiro byte alto por causa de uma parte que pode
chegar depois; as outras já transmitiam, pedem paginação (**E96**) ou respondem abaixo de
~80 ms, onde o esqueleto só piscaria.

**Decisão.** Nenhum `<Suspense>` novo. No quadro ele foi aplicado, medido (primeiro byte 116 →
49 ms, total 123 → 94 ms) e **desfeito**: o conteúdo transmitido chega num `<div hidden>` e só
aparece por script, e o quadro tem de funcionar sem JavaScript (F38/F50, E50). A seção
`DemandBoardSection` ficou, pelo isolamento da falha.

**Justificativa.** O ganho é de 67 ms no primeiro byte de uma tela de equipe; o custo era a
tela não funcionar sem script, garantia que o produto já tinha e testava. O E2E "SEM
JavaScript o formulário do cartão move a demanda" foi quem pegou — a medida de tempo não pega.

**Consequências.** Página nova que queira `<Suspense>` precisa responder antes: ela promete
funcionar sem JavaScript? Se sim, não. A régua de medida fica no repositório
(`ops/perf/paginas-admin.mjs` + `carga-de-evento.mjs`).

### ADR-623 — `next/dynamic` nos editores foi medido e não aplicado

**Contexto.** O pedido era carregar sob demanda os editores pesados (blocos da página pública,
rubrica de chamadas e trilhas, modelos de certificado).

**Decisão.** Não aplicar. Foram medidas duas formas com `ops/perf/js-dos-editores.mjs` (contexto
novo por tela, bytes de script comprimidos antes e depois do `load`):

| Forma | JS antes do `load` (KB) | JS depois do `load` (KB) |
|---|---|---|
| Como está (import estático) | 228–247 | 0 |
| Um módulo com todos os editores sob `next/dynamic` | 259–270 (**+12 a +35**) | 0 |
| Um `next/dynamic` por editor | 229–248 (+1) | 0 |

**Justificativa.** Os editores aparecem na **primeira tela** dessas rotas e são renderizados no
servidor; para hidratá-los o navegador precisa do código deles de qualquer jeito, então nada
passou para depois do `load`. O módulo único ainda arrastava editores que a tela não usa. A
rubrica, além disso, tem de funcionar sem JavaScript (ADR-218), o que exclui `ssr: false`.

**Consequências.** O experimento foi revertido por inteiro. `next/dynamic` segue onde já
mostrou ganho: componentes **fora** da primeira tela (F161, `midiakit` e `pesquisa`).

---

## 5. Lições Aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| O E2E "SEM JavaScript o formulário do cartão move a demanda" não achava o formulário de criar; o de teclado não conseguia focar o cartão logo após recarregar | O `<Suspense>` no quadro: o Next envia o conteúdo transmitido num `<div hidden>` e o troca de lugar por script inline — sem JavaScript, ou antes de o script rodar, o quadro está escondido | `<Suspense>` desfeito; a seção ficou sem ele (ADR-622) |
| `participant-center` reprovou: `readAt` nulo logo depois de "lida" aparecer | O "lida" passou a ser otimista (ADR-621) e o teste lia o banco assim que a tela mudava | O teste espera o banco gravar (`expect.poll`); a tela mudar antes é o comportamento pedido |
| A mutação "inserir na posição errada" passou no teste de componente do quadro | Com dois cartões, "descer um" e "ir para o fim" dão a mesma ordem | O teste passou a usar três cartões (Crachás, Coffee, Som); a mutação ficou vermelha |
| `next/dynamic` aumentou o JavaScript dos editores em 12 a 35 KB | O módulo único com todos os editores entrava inteiro em cada tela, e o editor da primeira tela é necessário para hidratar | Tentado por editor (+1 KB, nada depois do `load`); revertido (ADR-623) |
| O medidor recebia 403 na instituição de carga | A carga nascia com `status` `PENDING`, e a porta operacional (F168) recusa | A carga cria a instituição `ACTIVE` |
| O medidor recebia 307 para `/selecionar-instituicao` | A conta de dono tem mais de um vínculo e a instituição ativa é um cookie **assinado** (`ef_tenant`) | O medidor assina o cookie com o segredo local, como a aplicação faz |
| `--apagar` da carga estourava o tempo de comando | Apagar 3.000 contas varre as FKs `ON DELETE SET NULL`, e a sessão herdava o `statement_timeout` do runtime | A conexão da carga usa `SET statement_timeout = 0` |
| O medidor de JS caía com 404 num modelo de certificado | O primeiro modelo achado era de um evento excluído | A consulta exclui eventos com `deletedAt` |

---

## 6. Evidência de Verificação

Saída real, em 2026-12-04, na árvore desta fase:

```text
npm run lint                  → eslint . — 0 problemas
npm run typecheck             → tsc --noEmit — 0 erros
npm test                      → Test Files  391 passed (391)
                                     Tests  5605 passed (5605)
npm run build                 → ✓ Compiled successfully
npm run db:verify             → Contrato íntegro.
npm run db:verify:isolation   → 9/9 verificações passaram.
npm run db:partitions         → todas as partições do intervalo já existiam

docker compose --profile app up -d --build web worker   → exit 0
docker image inspect eventflow/web:local                → 2026-12-04T22:15:01Z
docker image inspect eventflow/worker:local             → 2026-12-04T19:02:27Z (sem mudança de código no worker; camadas reaproveitadas)

npm run test:e2e (1ª volta, com <Suspense>)  → 612 passed · 6 failed · 1 skipped
    demand-board 2 (SEM JavaScript) e 6 (teclado)  → o quadro transmitido escondido (§5)
    participant-center (recado lido)                 → "lida" otimista antes do banco (§5)
    credential-flow × 3                              → passaram na reexecução isolada, sem mudança
npx playwright test demand-board participant-center credential-flow f177  → 18 passed
npm run test:e2e (volta final)                → 618 passed · 1 skipped (13.6m)
```

As três falhas do `credential-flow` na primeira volta aconteceram com o `npm run build` rodando
em paralelo (a volta levou 29 min, contra 13,6 da final); na reexecução e na volta final o
arquivo passou inteiro sem nenhuma alteração. Os números acima são da volta final.

---

## 7. Comandos Operacionais

```bash
npx vitest run tests/unit/f177-movimento-otimista.test.ts
npx vitest run --project componentes tests/componentes/ui-otimista.test.tsx
npx playwright test tests/e2e/f177-ui-otimista-e-streaming.spec.ts

# Medir as páginas administrativas com volume real (banco e container desta máquina):
node ops/perf/carga-de-evento.mjs --criar
node ops/perf/paginas-admin.mjs --tenant=carga-f177
node ops/perf/js-dos-editores.mjs
node ops/perf/carga-de-evento.mjs --apagar      # sempre ao terminar
```

A carga exige `npm run db:seed:dev` (usa `owner@eventflow.test`) e recusa rodar fora de
`localhost`.

---

## 8. Dívidas Técnicas e Pontos de Atenção

- **E96 (nova):** `/t/<slug>/administracao/certificados` carrega todos os certificados da
  instituição; 2.400 medidos, 93 ms. Paginar com a régua do acervo (F119).
- **`demand-board-dnd.tsx` com 308 linhas**, oito acima da régua de 300 da F157. Ganhou o
  gancho otimista nos dois caminhos (arrasto e teclado); a divisão natural é separar o teclado.
- **O quadro otimista depende de JavaScript.** Sem ele, o formulário por cartão continua; a
  diferença é só a espera.
- **A carga de medição grava direto no banco**, sem os serviços (não é seed): serve para medir
  tempo, não para demonstrar regra de negócio. Apagar ao terminar.

---

## 9. Checklist de Aceite

- [x] `useOptimistic` no quadro de demandas: arrastar e Alt + ↑/↓ movem na hora, com "salvando" e volta com motivo na recusa
- [x] `useOptimistic` nos recados: resposta pendente na conversa, texto devolvido na recusa, "lida agora" com volta
- [x] Favoritos e checklist de confirmação: otimismo e volta provados por teste de componente
- [x] Páginas administrativas medidas com volume real; `<Suspense>` aplicado e medido onde havia ganho (demandas: 116 → 49 ms) e desfeito por esconder o quadro sem JavaScript (ADR-622); as demais registradas com o motivo
- [x] `next/dynamic` nos editores medido em duas formas; não aplicado por aumentar ou empatar o JavaScript (ADR-623)
- [x] Medidores e carga versionados em `ops/perf/`
- [x] Testes de unidade, componente e E2E (com a resposta segurada); mutação da posição conferida com três cartões
- [x] Documento da fase, índice, capacidades, README e AGENTS atualizados; E96 registrada
- [x] Bateria da §4 com os números reais (seção 6)
