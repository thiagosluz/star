# FASE 194 — "Minhas conquistas" responde "o que eu faço agora?"

## 1. Sumário executivo

A tela `/t/<slug>/conquistas` funcionava, mas tratava tudo com o mesmo peso: seis missões
iguais, uma embaixo da outra, cada uma com "Não iniciada", barra vazia e "0/1" — três
formas de dizer a mesma coisa —, a descrição repetida na linha de baixo, uma missão de
parecer oferecida a quem nunca vai avaliar um trabalho, e um extrato que repetia o valor
três vezes e cortava o resto sem avisar. A fase reorganiza a LEITURA, sem mudar nenhuma
regra de pontuação.

| Entrega | Como ficou |
|---|---|
| Missões em grupos pela situação | **Prontas para resgatar** → **Em andamento** → **Para começar** → **Concluídas** (recolhidas). Dentro de cada evento (o agrupamento por evento já existia), a mesma ordem (`ADR-693`) |
| Uma frase por missão | A descrição que já contém a instrução fica sozinha; a que diz outra coisa ganha "Como cumprir: …". O tipo (Única/Diária/Conquista) vira selo ao lado do título |
| Sem ruído na missão que não começou | Sem "0 de 1", sem barra vazia, sem "Não iniciada" — o grupo já diz. O contador é "1 de 3", não "1/3" |
| Prazo dito como gente diz | "Termina hoje às 21:00" / "Termina amanhã às …" pelo dia do **fuso do evento**; depois disso, a data |
| Missão de revisor só para quem revisa | O catálogo de fatos ganhou `audience: 'REVIEWER'`; a tela usa a régua do menu (`review:submit:own`). O que a pessoa já fez nunca some (`ADR-694`) |
| Extrato sem eco | O detalhe é o que sobra do motivo (`xpEntryDetail`): "Credenciamento no evento" + "Minicurso: Escrita científica", sem o " · 50 XP" |
| Extrato completo | `/t/<slug>/conquistas/extrato`, 25 por página, com o **saldo depois de cada lançamento**; a tela de conquistas mostra os 10 últimos e o link "Ver extrato completo (N lançamentos)" quando há mais (`ADR-695`) |
| Painel de nível sem número repetido | Temporada só quando difere do total; "Maior ofensiva" só quando é maior que a atual; o título do nível em destaque; Ranking e Cartas viram links (o link solto do álbum no rodapé saiu) |
| A sua posição fora do topo | "Você está em 14º · 320 XP" abaixo das 8 do ranking, da instituição e do evento (o serviço do evento devolve `self`) |
| Números | `tabular-nums` na fonte do texto, no lugar da fonte de código (`code-data`) nos números da tela |

### Números da fase

| Medida | Antes | Depois |
|---|---|---|
| Altura da tela no celular (390 px, conta de teste do participante) | 3.025 px | **2.534 px** |
| Rotas do painel | — | **+1** (`/conquistas/extrato`) |
| Testes Vitest | 6148 (447 arquivos) na F193 | **6304** (465 arquivos) — a diferença inclui os testes das PRs #48–#53, entregues entre as fases |
| Testes E2E | 644 | **647** |
| Testes novos | — | **+17** unitários (`f194-conquistas-ux`), **+3** de componente, **+3** de integração, **+1** E2E |
| Migrações | — | nenhuma |
| ADRs | 692 | **695** (`ADR-693` … `ADR-695`) |
| Guias da central | 43 | 43 (o de conquistas ganhou o passo do extrato e uma captura nova) |

---

## 2. O problema mais difícil: tirar a repetição sem esconder a regra

Quase tudo que a tela repetia era repetição **aparente**. "Participe de três atividades
com carga horária cumprida." e "Participe de 3 atividades" parecem dizer o mesmo, mas a
segunda é a regra que o contador "0 de 3" mede, escrita pelo sistema; a primeira é o texto
da instituição. Apagar a instrução sempre esconderia a regra quando a instituição escreve
outra coisa ("Assista a uma atividade hoje." para "Participe de uma atividade"). Mantê-la
sempre deixava o eco ("Faça o credenciamento no evento." / "Faça o credenciamento no
evento").

A saída é comparar por **conteúdo**: sem acento, sem pontuação, em caixa baixa e com o
número por extenso virando algarismo (`comparableText`). Se a descrição **contém** a
instrução, a instrução sai; se não, as duas ficam, com "Como cumprir:" na frente. O mesmo
raciocínio vale para o extrato: o motivo gravado no lançamento começa pelo rótulo
("Inscrição confirmada em atividade · 30 XP"), e o detalhe útil é o que sobra ("Em
atividade").

---

## 3. Decisões técnicas

- **Regras de apresentação no domínio** (`src/domain/gamification/achievements-view-rules.ts`):
  grupos, prazo, frase única, público, detalhe do extrato, extras do painel, linha "você" e
  página do extrato são funções puras, provadas sem navegador. A tela e a página do extrato
  só desenham.
- **O grupo é calculado no componente da lista**, não na página: a lista já é usada por
  evento (cada evento chama `MissionList`), e os grupos têm de valer dentro de cada um.
- **Travada vai para "Para começar"**, no fim (a ordem `orderLockedAfterOpen` já chega
  assim), e nunca para "Em andamento": o progresso dela não conta enquanto a anterior não
  acaba.
- **Concluídas recolhidas em `<details>`**: funciona sem JavaScript, e é o que reduziu a
  altura no celular.
- **Descartado: abas Missões · Extrato · Ranking.** Com os grupos e as concluídas
  recolhidas, a página caiu ~500 px no celular; abas esconderiam o ranking de quem só
  quer olhar a posição.
- **Descartado: filtrar a missão de revisor no serviço.** O serviço não conhece a sessão
  (recebe `tenantId`/`userId`), e o painel e o sino contam o que é resgatável por ele — a
  decisão é de TELA, com a régua do menu.

---

## 4. ADRs

### ADR-693 — Missões agrupadas pela situação, na ordem da ação

- **Contexto:** a lista única mostrava a missão pronta para resgatar com o mesmo peso da
  que nem começou; o resgate é o momento da recompensa (F178) e ficava perdido no meio.
- **Decisão:** `splitMissionBoard` separa em Prontas para resgatar, Em andamento, Para
  começar e Concluídas (recolhidas), preservando a ordem de chegada dentro de cada grupo.
  "Em andamento" exige progresso real; travada nunca entra nele; expirada é passado.
- **Justificativa:** a ordem da ação responde "o que eu faço agora?" sem a pessoa ler
  todos os cartões.
- **Consequências:** com um grupo só, a lista sai sem títulos (o título repetiria o da
  seção). O contador passou de "1/3" para "1 de 3" — duas specs E2E e um teste de
  componente foram atualizados.

### ADR-694 — Missão de público restrito, declarada no catálogo de fatos

- **Contexto:** "Conclua dois pareceres" aparecia para o participante comum, com um atalho
  para "Minhas revisões", tela que o menu esconde dele desde a F185 (ADR-665).
- **Decisão:** `GamificationFact.audience?: 'REVIEWER'` em `review-completed` e
  `reviewer-top`; `missionAudience(trigger)` lê o catálogo; a tela filtra com
  `isMissionForViewer`, usando `holdsPermission(principal, review:submit:own)` — a mesma
  régua do menu. O que a pessoa já fez (progresso, conclusão ou resgate) nunca some.
- **Justificativa:** o público é propriedade do FATO, não da tela: uma lista solta de
  gatilhos divergiria do catálogo no primeiro fato novo.
- **Consequências:** `MissionView` passou a carregar `trigger`. O painel e o sino seguem
  contando o resgatável do serviço — uma missão de revisor só fica resgatável para quem
  revisou, então não há divergência.

### ADR-695 — Extrato completo em página própria, com saldo

- **Contexto:** a tela mostrava os 12 últimos lançamentos e cortava o resto sem avisar.
- **Decisão:** a tela mostra os 10 últimos e, quando há mais, "Ver extrato completo (N
  lançamentos)"; `/conquistas/extrato` pagina pelo banco (25 por página, `skip`, desempate
  por `id` para nenhum lançamento trocar de página entre cliques) e mostra o saldo depois de
  cada lançamento. `countXpHistory` conta.
- **Justificativa:** o que a tela esconde, ela anuncia (F50/F51); o saldo é o que permite
  conferir uma conta de XP.
- **Consequências:** rota nova no painel, coberta pelo guia `conquistas-e-cartas` (a catraca
  "toda tela do painel tem guia" exigiu) e por uma captura nova.

---

## 5. Lições aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| A análise da tela mostrou "Revisor dedicado" para o participante, com "Ver meus pareceres" | A lista de missões não conhecia o público do fato; o menu já escondia a tela de destino (F185) | `audience` no catálogo + filtro com a régua do menu (ADR-694) |
| A catraca F189 falhou: `tela do painel sem guia: ['/t/*/conquistas/extrato']` | Rota nova sem guia na central | A tela entrou em `telas` do guia `conquistas-e-cartas`, com passo e captura |
| `tsc`: `'entry.balanceAfter' is possibly 'null'` | O saldo é nulo nos lançamentos antigos | A página só mostra "saldo" quando há |
| `tsc`: `Property 'position' does not exist on type '{}'` | `getLeaderboard` e `getEventLeaderboard` devolvem tipos diferentes e o `'self' in` não estreitou a união | O `self` do evento é lido antes, num valor próprio |
| E2E da fase: a revisora foi levada ao painel | O papel `REVIEWER` sozinho não dá `xp:read:own`; quem revisa também participa | O cenário concede `PARTICIPANT` + `REVIEWER` |
| Teste de componente da F178 e spec E2E da F178 procuravam "1/3" e "0/3" | Mudança intencional do contador (ADR-693) | Expectativas atualizadas para "1 de 3" / "0 de 3" |

---

## 6. Evidência de verificação

Saída real, em 21/12/2026, com a imagem `eventflow/web` reconstruída às 10:55 (`docker compose --profile app up -d --build web worker`).

```text
npm run lint                  → exit 0 (0 erros, 0 warnings)
npm run typecheck             → exit 0
next build (no build da imagem) → ✓ Compiled successfully in 27.8s
                                  ├ ƒ /t/[tenantSlug]/conquistas/extrato
npm run db:verify             → Contrato íntegro.
npm run db:verify:isolation   → 9/9 verificações passaram.
npm run db:partitions         → todas as partições do intervalo já existiam

Vitest (os três projetos em paralelo):
  unit         → Test Files 288 passed (288) · Tests 4474 passed (4474)   [segunda rodada, depois das correções abaixo]
  componentes  → Test Files 31 passed (31)   · Tests 207 passed (207)
  integration  → Test Files 2 failed | 144 passed (146) · Tests 2 failed | 1621 passed (1623)
                 f170-role-de-backup ("expected 4 to be 5") e partition-service ("457962 to be 457961"):
                 contagens lidas duas vezes enquanto os outros projetos gravavam no mesmo banco.
                 Sozinhos: Tests 21 passed (21).
  Total: 6304 testes em 465 arquivos.

Playwright (suíte inteira, rodando junto com a integração do Vitest):
  644 passed · 3 failed (36.1m)
  f103 (fila do balcão), f183 (seção do verso do crachá) e f185 (login) — sem relação com a fase;
  sozinhos: 5 passed (12.9s).
  Total: 647 testes.
```

Rodada final, cada suíte sozinha (sem outra gravando no banco ao mesmo tempo):

```text
npm test              → Test Files 465 passed (465) · Tests 6304 passed (6304) · Duration 358.05s
npx playwright test   → 647 passed (14.4m)   [imagem eventflow/web 2026-12-21 10:55; /conquistas/extrato → 307]
```

Na primeira rodada da unidade, duas catracas falharam por causa da fase e foram corrigidas:
`design-system-guard` (o selo do tipo usava `text-[0.6875rem]`, fora da escala → `text-xs`) e
`f78-topo-unico` (a tela nova do extrato: 143 → 144 páginas, 126 → 127 migradas).

---

## 7. Comandos operacionais

```bash
npx vitest run tests/unit/f194-conquistas-ux.test.ts
npx vitest run tests/integration/f194-conquistas-ux.test.ts
npx vitest run tests/componentes/missoes-e-cartas.test.tsx
npx playwright test tests/e2e/f194-conquistas-ux.spec.ts
npm run ajuda:capturas -- conquistas
```

---

## 8. Dívidas técnicas e pontos de atenção

- Nenhuma dívida nova. O ranking da instituição usa `profile.rank` (contagem de quem tem
  mais XP) para a linha "você"; em empate exato de XP com quem está no topo, a posição pode
  diferir em uma da ordem da lista (que desempata por `userId`). O ranking do evento usa o
  mesmo desempate da lista.
- A miniatura da carta-prêmio ao passar o mouse, sugerida na análise, ficou fora: o selo
  com a cor da carta continua.

---

## 9. Checklist de aceite

- [x] Missões agrupadas por situação, com as concluídas recolhidas
- [x] Uma frase por missão; tipo como selo; sem "0 de 1", barra vazia e "Não iniciada" na missão que não começou
- [x] Prazo "Termina hoje/amanhã às HH:MM" no fuso do evento
- [x] Missão de parecer só para quem revisa (o que já foi feito nunca some)
- [x] Extrato sem eco; "Ver extrato completo" e a página paginada com saldo
- [x] Painel de nível sem número repetido; Ranking e Cartas como links
- [x] Linha "Você está em Nº" fora do topo (instituição e evento)
- [x] Guia `conquistas-e-cartas` atualizado e capturas `conquistas` + `conquistas-extrato`
- [x] Testes unitários, de componente, de integração e E2E
