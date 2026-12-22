# FASE 197 — O quadro de demandas mostra primeiro o que se usa

## 1. Sumário executivo

A tela de demandas pedia muita leitura antes do trabalho: resumo, situação das equipes, formulário de
criação, filtros e instruções vinham antes do primeiro cartão, e a configuração das colunas ficava no pé
da tela do dia a dia. A fase põe o quadro à vista e faz de cada número um caminho.

| Entrega | Como ficou |
|---|---|
| Topo | "Nova demanda" é o botão principal; **Equipes** e **Configurar colunas** ficam discretos no cabeçalho |
| Atalhos | **Em aberto · Atrasadas · Vencem hoje · Sem responsável · Minhas**: cada número abre exatamente as demandas que conta (`ADR-704`) |
| Filtros | Busca à vista, o resto em "Filtros (N)"; "Mostrando 1 de 3 demandas · Limpar filtros" só aparece com filtro ativo e mantém a vista e o período |
| Equipes | "Como as equipes estão" só com duas ou mais, recolhido, depois do quadro |
| Cartão | Título, prazo, pessoas; prioridade só se Alta ou Urgente; "Mover" recolhido; nada repetido |
| Criar | O que fazer, prazo e responsáveis; o resto em "Mais opções". Pessoas são **caixas de marcar**, com busca |
| Ficha | Mostra e troca a **coluna**; um formulário só, com os responsáveis dentro (`ADR-705`) |
| Colunas | Página própria, `/demandas/colunas`; coluna com demandas explica por que não pode ser excluída (`ADR-706`) |
| Gantt | Abre perto de hoje, marca o dia, usa datas brasileiras e nomeia as atrasadas que ficaram para trás (`ADR-707`) |
| Calendário | Botão "Hoje"; no celular, lista por dia |
| Celular | Coluna vazia ocupa uma linha |

### Números da fase

Medidos na mesma página do seed (3 demandas, com o aviso de cookies), antes e depois.

| Medida | Antes | Depois |
|---|---|---|
| Início do primeiro cartão, 1440 × 900 | 841 px | **424 px** |
| Início do primeiro cartão, 375 × 812 | 1492 px | **841 px** |
| Altura da página no computador | 1216 px | **949 px** |
| Altura da página no celular | 2569 px | **1484 px** |
| Controles visíveis | 27 | **25**, sendo 5 deles os atalhos novos |
| Testes Vitest | 6361 (472 arquivos) | **6383** (475 arquivos) |
| Testes E2E | 649 | **656** |
| Migrações | — | nenhuma |
| ADRs | 703 | **707** (`ADR-704` … `ADR-707`) |

---

## 2. O problema mais difícil: um número que se pode clicar

Transformar "2 em aberto" em link parece trivial, mas o número e a lista vinham de regras diferentes. O
resumo conta como "em aberto" tudo que não foi concluído, inclusive as atrasadas; o filtro "Em aberto"
mostrava só o que estava **no prazo**. O link diria 2 e abriria 1.

O filtro ganhou o valor `PENDING` (tudo que falta fazer), com o rótulo "Em aberto", e o antigo passou a se
chamar "No prazo". E o atalho **substitui** os filtros ativos: a contagem é do quadro inteiro, e somar o
atalho a uma busca já aplicada faria o número mentir de novo. Um teste percorre os atalhos e exige que a
contagem de cada um seja o tamanho da lista que o filtro dele produz.

---

## 3. Decisões técnicas

- **Regras no domínio** (`src/domain/events/demand-screen-rules.ts`): atalhos, filtros ativos e o que o
  cartão diz são funções puras.
- **Tudo nativo:** atalhos são links; criar, filtrar, mover e editar abrem em `<details>`. A tela funciona
  sem JavaScript; só a busca dentro da lista de pessoas depende dele, e por isso só aparece depois da
  hidratação.
- **Caixas de marcar em vez de `<select multiple>`**, em que um clique comum desmarcava as outras pessoas
  em silêncio. Quem a busca esconde continua marcado e vai no envio.
- **Prioridade comum não aparece no cartão.** "Normal" em todos eles não ajuda a escolher.
- **A coluna conta o total**, e não os cartões que couberam na janela; o aviso "Mostrando 50 de 73" já diz
  o que ficou de fora.
- **Descartado: abrir a ficha numa janela sobre o quadro.** Perderia o endereço próprio e o uso sem
  JavaScript.
- **Descartado: rolagem lateral das colunas no celular.** Esconderia colunas; encolher as vazias resolveu.

---

## 4. ADRs

### ADR-704 — O atalho substitui os filtros, e a contagem é igual ao resultado

- **Contexto:** os números do topo não levavam a lugar nenhum, e "em aberto" tinha dois significados.
- **Decisão:** cada número é um link com o filtro correspondente, que substitui os ativos e mantém a vista
  e o período escolhidos. `PENDING` é "tudo que não foi concluído".
- **Justificativa:** um número clicável que abre outra quantidade é pior que um número parado.
- **Consequências:** "Concluídas" saiu do topo (a coluna que conclui mostra a contagem). Links antigos com
  `situacao=OPEN` continuam valendo e mostram "No prazo".

### ADR-705 — Um formulário, duas permissões, e só grava as pessoas se elas mudaram

- **Contexto:** responsáveis e cadastro tinham formulários separados, e a equipe era editável nos dois.
- **Decisão:** o formulário leva a lista que a tela mostrou (`assigneesBefore`). Se a enviada é diferente, a
  ação exige a permissão de atribuir e grava as pessoas **antes** do cadastro.
- **Justificativa:** corrigir o prazo não pode desfazer a atribuição que outra pessoa fez nesse meio-tempo,
  nem exigir permissão de atribuir. Com a permissão conferida antes, uma recusa não deixa nada salvo.
- **Consequências:** são duas transações: se o cadastro for recusado depois, a mensagem diz que os
  responsáveis foram salvos. Quem lidera a equipe vê só os membros dela.

### ADR-706 — As colunas têm página própria, e as padrão são só o ponto de partida

- **Contexto:** configurar colunas é ajuste de uma vez, e ocupava cinco botões por coluna na tela diária. E
  cada leitura do quadro recriava as colunas padrão que faltassem.
- **Decisão:** página `/demandas/colunas`, com a mesma permissão das ações. As padrão só nascem em quadro
  **sem nenhuma coluna**.
- **Justificativa:** a organização renomeava "Em andamento" e ganhava uma gêmea com o nome antigo; excluía
  "Bloqueado" e ela voltava.
- **Consequências:** gêmeas criadas antes desta fase continuam nos quadros e podem ser excluídas, vazias,
  na página nova.

### ADR-707 — O Gantt abre no presente e nomeia o que ficou para trás

- **Contexto:** o eixo começava na demanda mais antiga; uma atrasada de outubro abria o gráfico de dezembro
  em outubro.
- **Decisão:** começa três dias antes de hoje; se nada toca esse período, na próxima demanda. As atrasadas
  anteriores ao período aparecem pelo nome, no Gantt e no calendário.
- **Justificativa:** abrir no presente sem o aviso esconderia justamente a demanda mais atrasada.
- **Consequências:** substitui a âncora da FASE 57. O endereço com `?de=` continua mandando.

---

## 5. Lições aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| O E2E renomeou "Em andamento" e, ao desfazer, o banco recusou por nome repetido | `ensureDemandBoard` recriava as colunas padrão ausentes a cada leitura, desde a FASE 38 | Só cria em quadro vazio, com teste de integração e E2E |
| Salvar o cadastro tiraria da demanda quem não cabe na lista (de fora da equipe do líder, ou desligado) | A lista "de antes" levava pessoas que não tinham caixa para marcar | A lista de antes só leva quem aparece, e a tela avisa quem seria retirado se a lista mudar |
| O atalho "Em aberto" mostraria menos do que conta | Resumo e filtro com definições diferentes | `PENDING` e o teste que compara contagem e resultado |

---

## 6. Evidência de verificação

Saída real, em 22/12/2026, com a imagem `eventflow/web` reconstruída às 11:11. A suíte Vitest rodou em duas
partes (unitários com componentes, e integração); o E2E rodou sozinho, porque divide o banco com a
integração.

```text
npm run lint                  → exit 0 (0 erros, 0 warnings)
npm run typecheck             → exit 0
next build (no build da imagem) → ✓ Compiled successfully in 20.0s
npm run db:verify             → Contrato íntegro.
npm run db:verify:isolation   → 9/9 verificações passaram.
npm run db:partitions         → exit 0
vitest --project unit --project componentes → Test Files 326 passed · Tests 4741 passed
vitest --project integration  → Test Files 149 passed · Tests 1642 passed · 574.01s
                                (soma: 475 arquivos, 6383/6383)
npx playwright test           → 656 passed (12.8m)
```

A primeira passada dos unitários teve 4 falhas, todas de catracas de documentação: os documentos desta fase
estavam sendo escritos enquanto ela rodava, e a lista de fases movidas não tinha a 175 e a 176. Com os
documentos prontos, os 4741 foram repetidos inteiros.

**Verificação por mutação** (cada uma aplicada, conferida e desfeita): "Em aberto" voltar a ser só "no
prazo" → 1 falha; não nomear as atrasadas anteriores → 1; voltar a recriar as colunas padrão → 1; gravar as
pessoas sem conferir se mudaram → 1; ignorar o limite de quem só lidera a equipe → 2.

---

## 7. Comandos operacionais

```bash
npx vitest run tests/unit/f197-demandas-ux.test.ts tests/componentes/f197-quadro-de-demandas.test.tsx
npx vitest run tests/integration/f197-demandas-ux.test.ts
npx playwright test tests/e2e/f197-demandas-ux.spec.ts
npm run ajuda:capturas -- demanda
```

---

## 8. Dívidas técnicas e pontos de atenção

- Nenhuma dívida nova.
- **Colunas gêmeas antigas:** quadros em que alguém renomeou ou excluiu uma coluna padrão antes desta fase
  podem ter a coluna recriada. A fase não as apaga: basta excluí-las em **Configurar colunas**.
- **Criar já com responsáveis** continua valendo para quem só tem `demand:manage`, como antes; a exigência
  da permissão de atribuir é na edição.

---

## 9. Checklist de aceite

- [x] "Nova demanda" no topo; "Equipes" e "Configurar colunas" discretos; colunas em página própria
- [x] Cinco atalhos que filtram, com contagem igual ao resultado
- [x] Busca à vista, filtros recolhidos, "Limpar" só com filtro ativo e sem sair da vista
- [x] Equipes só com duas ou mais, recolhidas
- [x] Cartão sem repetição, com "Mover" recolhido
- [x] Criação com três campos e responsáveis em caixas de marcar
- [x] Ficha com coluna, movimento e um formulário só
- [x] Gantt perto de hoje, dia marcado, datas brasileiras, aviso das atrasadas
- [x] Calendário com "Hoje" e lista por dia no celular; coluna vazia em uma linha no celular
- [x] Sem JavaScript e por teclado
- [x] Guia **Organizar o trabalho da equipe no quadro de demandas** e as duas capturas atualizados
- [x] Bateria da seção 4 do `AGENTS.md` com números reais

**Aguardando APROVADO: AVANÇAR**
