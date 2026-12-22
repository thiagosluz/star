# FASE 195 — Sorteios: confirmar antes de apurar e um cartão por sorteio

## 1. Sumário executivo

A tela `/t/<slug>/administracao/eventos/<eventId>/sorteios` funcionava, mas estava organizada pela
ordem em que as funções foram construídas (F16, F29, F30, F51), não pelo que o organizador faz no
dia do evento. O formulário vazio ocupava o topo mesmo com sorteios criados, cada sorteio aparecia
duas vezes ("Palco e auditoria" e "Histórico"), cada uma com metade das ações, o botão principal
apurava sem pedir confirmação, e o quadro de auditoria se partia em três colunas no meio da frase.
A fase reorganiza a tela sem mudar nenhuma regra de sorteio.

| Entrega | Como ficou |
|---|---|
| Confirmar antes de apurar | "Sortear agora" abre um resumo ("Sortear 1 vencedor entre 12 elegíveis · Kit. O resultado é definitivo…"); quem apura é **Confirmar e sortear**. Vale no formulário, no sorteio criado para o palco e em cada rodada (`ADR-696`) |
| Como vai anunciar? | **No telão, ao vivo** (padrão) ou **Aqui, agora** — sobra UM botão de criar (`ADR-697`) |
| Um cartão por sorteio | O telão (interruptor no topo, links em uma linha, QR) mora no cartão do sorteio; à parte, só os telões que o filtro ou a página escondem (`ADR-698`) |
| Novo sorteio recolhido | Aberto só quando o evento não tem sorteio (`ADR-698`) |
| Prova técnica recolhida | Compromisso, semente e SHA-256 em **Detalhes técnicos da apuração**; a explicação da auditoria e a chave do cofre no fim, recolhidas; o aviso de cofre ausente ou com problema fica à vista (`ADR-699`) |
| Contagem ao vivo perto das regras | Logo abaixo de "Quem concorre" e do mínimo de minutos, com aviso quando faltam elegíveis para as vagas |
| Vocabulário | "Quem concorre", "Mínimo de minutos de presença", "Vencedores" (em vez de "Titulares"), "Prêmio (opcional)", "Preparar outra rodada" (recolhido) |
| Defeitos | Quadro de auditoria partido em colunas (`flex` com texto solto); linha do vencedor entregue rolando para o lado no celular |

### Números da fase

| Medida | Antes | Depois |
|---|---|---|
| Altura da tela (evento com 1 sorteio, 1280 px) | 2.583 px | **857 px** |
| Altura no celular (390 px) | 4.312 px | **1.255 px** |
| Testes Vitest | 6304 (465 arquivos) | **6332** (469 arquivos) — inclui 1 arquivo e 5 testes do PR #55 (cartas), entregue entre as fases |
| Testes E2E | 647 | **648** |
| Testes novos | — | **+13** unitários, **+7** de componente, **+3** de integração, **+1** E2E |
| Migrações | — | nenhuma |
| ADRs | 695 | **699** (`ADR-696` … `ADR-699`) |

---

## 2. O problema mais difícil: juntar o telão ao sorteio sem perder o link projetado

A seção "Palco e auditoria" existia por um motivo (FASE 29): ela lia os sorteios **sem** o filtro e a
paginação do histórico, para que o endereço projetado no telão nunca sumisse porque alguém filtrou a
lista por "apurado". Mover o telão para dentro do cartão do sorteio (o cartão está no histórico,
paginado e filtrado) quebraria essa garantia.

A saída mantém as duas leituras: o histórico continua paginado e cada cartão recebe o seu telão; a
consulta dos telões (agora `listStageRaffles`, no serviço de leitura) continua sem filtro, e
`stageLinksOutsideHistory` devolve **só** os que o histórico não mostra agora. Eles aparecem numa
lista compacta, "Telão de sorteios fora desta lista". Sem filtro e numa página só, ela não aparece. O
teste de integração prova isso contra o banco, com a paginação de verdade.

---

## 3. Decisões técnicas

- **Regras de apresentação no domínio** (`src/domain/raffles/raffle-screen-rules.ts`): o texto da
  confirmação, o aviso de faltam elegíveis, quando mostrar o filtro, quais telões vão à parte e quando
  o formulário nasce aberto são funções puras.
- **Confirmação com `<details>`, não com diálogo de JavaScript**: o resumo abre sem script e o botão
  que apura é um `submit` comum, com o `formAction` de cada caso.
- **O formulário recolhido guarda o estado aberto no cliente**: depois de "Sortear agora" a página
  revalida e passa a ter um sorteio; um `open` vindo do servidor fecharia o formulário em cima do
  resultado que a pessoa acabou de ver.
- **A consulta dos telões saiu da página** para `listStageRaffles` (mesmo `select`, mesmo limite de 20):
  é o que permite o teste de integração provar a garantia da FASE 29 sem copiar a consulta.
- **Descartado: confirmação só por `window.confirm`.** Não tem o resumo do que vai acontecer, não pode
  ser estilizado e some sem JavaScript.
- **Descartado: abas Resultado · Rodadas · Telão · Auditoria no cartão.** Com os blocos secundários
  recolhidos, o cartão de um sorteio apurado já cabe numa tela; abas esconderiam o resultado.

---

## 4. ADRs

### ADR-696 — Apurar pede um segundo clique, com o resumo do que vai acontecer

- **Contexto:** a apuração grava o hash e revela a semente; não existe "sortear de novo". O botão que
  apurava era o principal da tela, ao lado de "Conferir elegíveis", sem confirmação.
- **Decisão:** `ConfirmDraw` — o primeiro botão abre um `<details>` com `drawConfirmationText`
  (vencedores, suplentes, elegíveis da contagem ao vivo, prêmio e "não dá para sortear de novo"); o
  segundo, **Confirmar e sortear**, apura. Vale para `draw-raffle`, `draw-existing` e `draw-round-N`.
- **Justificativa:** o ato irreversível ganha uma última leitura sem depender de JavaScript.
- **Consequências:** o E2E apura em dois cliques (`drawWithConfirmation` em `tests/e2e/helpers.ts`).

### ADR-697 — "Como vai anunciar?" antes do botão; o padrão é o telão

- **Contexto:** "Sortear agora" e "Criar para o palco" lado a lado só se explicavam no parágrafo abaixo.
- **Decisão:** a escolha vem antes (**No telão, ao vivo** × **Aqui, agora**) e decide o único botão de
  criar. O padrão é o telão (`DEFAULT_ANNOUNCE_MODE = 'STAGE'`), o caminho que não apura nada.
- **Justificativa:** um clique distraído no botão principal não pode ser o definitivo.
- **Consequências:** quem sorteia na hora marca "Aqui, agora" e confirma: dois cliques a mais, de
  propósito.

### ADR-698 — O telão mora no cartão do sorteio; o novo sorteio nasce recolhido

- **Contexto:** cada sorteio aparecia duas vezes, com metade das ações em cada lugar, e o formulário
  vazio ocupava o topo no dia do evento.
- **Decisão:** `StageBlock` (interruptor no topo, links de uma linha com o endereço no `title`, QR) entra
  no cartão em **Telão e auditoria**, aberto enquanto o sorteio espera a apuração. Os telões que o
  histórico não mostra vão a `StageLinkPanel` (`stageLinksOutsideHistory`). **Novo sorteio** nasce
  aberto só sem sorteio nenhum (`newRaffleFormStartsOpen`).
- **Justificativa:** um lugar por sorteio, sem perder a garantia da FASE 29.
- **Consequências:** `listStageRaffles` no serviço de leitura; a seção "Palco e auditoria" deixa de existir.

### ADR-699 — A prova técnica fica recolhida; o aviso de cofre fica à vista

- **Contexto:** compromisso, semente e SHA-256 apareciam por extenso, duas vezes; a última caixa
  mostrava o nome de uma variável de ambiente; e o quadro da auditoria era um `<p className="flex">`
  com texto solto, que se partia em três colunas.
- **Decisão:** **Detalhes técnicos da apuração** recolhido no cartão; **Como qualquer pessoa confere
  um sorteio** recolhido no fim, com o texto num parágrafo comum e a chave do cofre; o cofre ausente
  ou com problema vira aviso no topo.
- **Justificativa:** a prova é para quem confere — e a auditoria pública já a mostra com explicação.
- **Consequências:** os testes de prova (`seed-proof-*`, hash no histórico) continuam lendo o texto,
  que segue na página dentro do `<details>`.

---

## 5. Lições aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| O quadro da auditoria lia "publicado na" · "**criação**" · "do sorteio…" em três colunas | `<p className="flex …">` com texto solto e um `<strong>`: cada nó vira um item flex | Texto num parágrafo comum dentro de `<details>`; o E2E confere `display: block` |
| No celular (390 px), a página rolava para o lado depois da entrega do prêmio | A linha do vencedor (`240 min · entregue … · Dono … · Desfazer`) era `shrink-0` sem quebra | `flex-wrap` e `min-w-0` na linha e nos formulários de entrega; o E2E mede em 375 px com o prêmio entregue |
| Três specs E2E procuravam "Universo do sorteio" e "Piso de minutos assistidos" e clicavam direto em `draw-raffle` | Mudança intencional de rótulos e da confirmação | Specs atualizadas; `openNewRaffleForm` e `drawWithConfirmation` em `helpers.ts` |

---

## 6. Evidência de verificação

Saída real, em 21/12/2026, com a imagem `eventflow/web` reconstruída às 19:37
(`docker compose --profile app up -d --build web worker`). Cada suíte rodou sozinha, sem outra
gravando no banco ao mesmo tempo.

```text
npm run lint                  → exit 0 (0 erros, 0 warnings)
npm run typecheck             → exit 0
next build (no build da imagem) → ✓ Compiled successfully in 11.6s
npm run db:verify             → Contrato íntegro.
npm run db:verify:isolation   → 9/9 verificações passaram.
npm run db:partitions         → todas as partições do intervalo já existiam
npm test                      → Test Files 469 passed (469) · Tests 6332 passed (6332) · Duration 287.16s
npx playwright test           → 648 passed (12.4m)
```

Antes da bateria: as 4 specs de sorteio (`raffle-end-to-end`, `raffle`, `f51-bigscreen-switch`,
`f60-sorteio-publico`) → 21 passed; `f195-sorteios-ux` → 1 passed. A troca do padrão de anúncio para
"Aqui, agora" derrubou 2 testes novos (conferido e desfeito).

---

## 7. Comandos operacionais

```bash
npx vitest run tests/unit/f195-sorteios-ux.test.ts
npx vitest run tests/componentes/sorteios.test.tsx
npx vitest run tests/integration/f195-sorteios-ux.test.ts
npx playwright test tests/e2e/f195-sorteios-ux.spec.ts tests/e2e/raffle-end-to-end.spec.ts tests/e2e/raffle.spec.ts tests/e2e/f51-bigscreen-switch.spec.ts
npm run ajuda:capturas -- sorteios
```

---

## 8. Dívidas técnicas e pontos de atenção

- Nenhuma dívida nova.
- O resumo da confirmação usa a contagem ao vivo do formulário; no cartão de um sorteio já criado e
  em cada rodada ele não repete o número de elegíveis (diz "entre os elegíveis"), porque a contagem ao
  vivo ali não existe — e inventar um número seria pior.
- Sem JavaScript, a escolha "Como vai anunciar?" fica no padrão (telão): o formulário inteiro é
  controlado pelo React desde a F16.

---

## 9. Checklist de aceite

- [x] Quadro da auditoria sem colunas partidas
- [x] Confirmação antes de apurar, nos três caminhos
- [x] "Como vai anunciar?" com um único botão de criar; padrão no telão
- [x] Telão no cartão do sorteio; telões escondidos pelo filtro/página à parte
- [x] Novo sorteio recolhido quando já há sorteio
- [x] Prova técnica recolhida; aviso de cofre à vista; sem nome de variável de ambiente à mostra
- [x] Contagem ao vivo perto das regras, com aviso de faltam elegíveis
- [x] Vocabulário revisto; "Preparar outra rodada" recolhido; filtro só com mais de um sorteio
- [x] Celular sem rolagem lateral
- [x] Guia `sorteios` atualizado e captura `sorteios`
- [x] Testes unitários, de componente, de integração e E2E
