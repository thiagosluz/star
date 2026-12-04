# FASE 175 — Testes de comportamento e documentação enxuta

## 1. Sumário Executivo

A auditoria pós-F174 apontou dois custos que crescem a cada fase. O primeiro: cerca de cem
arquivos de teste **liam o código-fonte** e procuravam texto nele (`toContain('useOptimistic')`,
`toContain('name="busca"')`). Esse teste continua verde com a tela quebrada, porque o texto
continua lá. O segundo: o `README.md` tinha **219 KB** e as dívidas técnicas, **163 KB**, quase
tudo histórico. A fase prova o comportamento **usando a tela** (Testing Library), deixa a
leitura de código só para regras que são sobre o código, e tira o histórico do caminho de quem
começa.

### Entregas

| # | Item | O que mudou |
|---|---|---|
| 31 | Testes de comportamento | projeto `componentes` no Vitest (jsdom + Testing Library); **8 componentes** testados como a pessoa usa: menu da instituição, navegação rápida (Ctrl+K), avisos flutuantes, barra de progresso, aviso de legibilidade do tema, filtros do comitê, fila do balcão e guardião de rascunho (ADR-614) |
| 31 | Leitura de código só quando a regra é sobre o código | 5 arquivos só de busca de texto removidos (f98–f102) e buscas podadas de outros 18; as catracas de varredura reunidas em `catracas-de-codigo.test.ts`; "domínio puro" e "sem `any`" passam a valer no ESLint; teto de arquivos que leem `src/` que só desce (ADR-615) |
| 31 | f120 instável | o teste que estourava 30 s sob carga importava 4 árvores de componentes para provar um contrato que o `tsc` já prova; saiu |
| 32 | README | 219 KB → **38 KB**: índice das fases em [`docs/indice.md`](indice.md), capacidades em [`docs/capacidades.md`](capacidades.md), limitações em [`docs/limitacoes.md`](limitacoes.md), movidos como estavam (ADR-616) |
| 32 | Dívidas técnicas | 163 KB → **27 KB**: só os 35 itens abertos; o histórico foi, como estava, para [`docs/dividas-quitadas.md`](dividas-quitadas.md) (ADR-616) |
| — | F174 | o registro da exclusão do storage foi corrigido: quem a executou foi o humano, no terminal dele |

### Números da fase

- **Migrações:** 0 · **Permissões novas:** 0 · **Dívidas:** 35 (sem mudança)
- **Vitest:** **5553/5553** aprovados/total (385 arquivos)
- **Testes de componente:** 52 em 8 arquivos (`tests/componentes/`)
- **Arquivos de teste que leem `src/`:** 96 → **78** (a meta era 70 — ver §8)
- **Playwright:** **616 passando + 1 skip** (617)
- **ADRs:** 614 … 616

---

## 2. O Problema Mais Difícil da Fase

**Separar a busca de texto que é prova da que só parece prova.** As duas têm a mesma cara:
`readFileSync('src/...')` e um `expect(...).toContain(...)`. A diferença está no que a regra
diz.

- "O menu fecha com Esc" é regra sobre a **tela**. O teste antigo procurava `"Escape"` no
  `.tsx`; se alguém trocasse o `if` por um que nunca dispara, o texto continuaria lá e o teste,
  verde. A prova é apertar Esc e ver o menu fechar. Foi o que a fase fez, e conferiu quebrando o
  código de propósito: os testes novos ficam vermelhos (§5).
- "Ninguém chama `window.confirm`" é regra sobre o **código**. Não existe tela para apertar;
  a varredura do `src/` é a prova certa.

O critério ficou: **se a regra fala do que a pessoa vê ou faz, a prova usa a tela; se fala de
como o código é escrito, a prova lê o código** — e, quando dá, essa prova é do ESLint, que
aponta a linha e vale para todo arquivo novo sem ninguém lembrar.

A meta de 70 arquivos supunha que uns trinta eram busca de texto disfarçada. Medido arquivo por
arquivo, eram menos: a maior parte do que sobrou é catraca de verdade (fonte única de um
rótulo, contraste medido no CSS, lista congelada, rota que precisa existir). Converter esses
só para chegar a 70 trocaria uma prova por nada. A fase parou em **78** e o teto agora só desce.

---

## 3. Decisões Técnicas

- **Projeto `componentes` separado no Vitest** (`environment: 'jsdom'`, `setupFiles`). Os
  testes de unidade continuam em Node, sem pagar o custo do DOM.
- **O jsdom não mede layout nem lê preferências do sistema.** O `setup.ts` responde
  `matchMedia` ("sem preferência") e `scrollIntoView` (nada a fazer). Também falta o modal do
  `<dialog>`, que o teste da navegação rápida completa.
- **Mock só na borda do framework.** `next/navigation` e as Server Actions são simulados; o
  componente roda inteiro, com o estado e os efeitos de verdade.
- **Cada teste novo foi conferido quebrando o código.** Tirar o `setOptimisticInside`, zerar o
  debounce, remover a guarda de Ctrl+clique: o teste correspondente fica vermelho.
- **"Domínio puro" foi para o ESLint** (`@typescript-eslint/no-restricted-imports` em
  `src/domain/**`). Import só de **tipo** passa: não carrega código, e o domínio cita formatos
  que a aplicação define (`ThemeMode`). O `no-explicit-any` já vinha do preset do Next e
  reprovava `any` em todo o `src/`; os testes "não usa `any`" de cada fase eram redundantes.
- **O `dangerouslySetInnerHTML` virou lista congelada.** A F73 proibia numa página só. A
  varredura achou 5 usos; ficam listados, e um sexto reprova.
- **A F159 passou a disputar a vaga de verdade.** O teste procurava no texto o mapeamento de
  `already-in-event` para `DUPLICATE`; agora 8 inscrições simultâneas da mesma pessoa num evento
  lotado (`tests/integration/event-registration.test.ts`) devolvem 1 sucesso, 7 `DUPLICATE` e
  uma linha só. Quebrado o mapeamento, o teste recebe `INTERNAL` e fica vermelho.
- **A F168 passou a chamar as ações.** Contava `context.reason === 'TENANT_SUSPENDED'` três vezes
  no texto; agora chama as três ações de inscrição com a instituição suspensa e lê a resposta.
- **Mover, não condensar** (a régua do `AGENTS.md`). Cada linha que saiu do README e das
  dívidas foi conferida no destino por script; o que mudou foi só o necessário: títulos
  renumerados, a frase que apontava para a "seção 2" e os alvos dos links, que eram relativos à
  raiz e dentro de `docs/` ficariam quebrados.

---

## 4. ADRs

### ADR-614 — Comportamento se prova usando a tela

**Contexto.** Os testes das fases de UX (99 a 115, 160, 161) liam o `.tsx` e procuravam texto:
`useOptimistic`, `aria-live="polite"`, `e.key === '/'`. Testing Library estava instalado e
nunca tinha sido usado.

**Decisão.** Componente com regra visível ganha teste em `tests/componentes/`, montado no jsdom
e usado pelo teclado e pelo ponteiro. A asserção é o que a pessoa percebe: o papel, o nome
acessível, o foco, o que aparece e o que some.

**Justificativa.** O texto continua no arquivo com o comportamento quebrado; o uso, não. O E2E
também prova, mas custa um navegador e um container. O teste de componente roda em segundos e
mostra a linha que quebrou.

**Consequências.** Um projeto a mais no Vitest. O jsdom não tem layout: o que depende de
medida (rolagem, contraste renderizado) continua no E2E.

### ADR-615 — O código só é lido quando a regra é sobre o código

**Contexto.** 96 arquivos de teste liam `src/`, misturando catracas legítimas com buscas que
só pareciam teste.

**Decisão.** (1) Busca de texto que finge testar comportamento sai, citando o teste que prova
o comportamento — de componente, de integração ou E2E. (2) Varreduras do `src/` ficam em
`catracas-de-codigo.test.ts`, cada uma com a regra e a fase que a criou. (3) Regra de import ou
de tipo vai para o ESLint. (4) O número de arquivos que leem `src/` tem teto, que só desce, e
nenhum teste de componente pode ler código.

**Justificativa.** A catraca existe para a regra que nenhuma tela mostra. Misturada com busca
de texto, ela perde o sentido. E o teto obriga cada leitura nova a se justificar no PR.

**Consequências.** 96 → 78. A busca do rótulo "Salvando…" do rascunho de submissão saiu sem
substituto (§8). A catraca conta por heurística (`readFileSync`/`readdirSync` + um caminho
literal `src/`); um teste que lê o código por outro caminho escapa dela.

### ADR-616 — A documentação de entrada cabe numa leitura

**Contexto.** O README tinha 219 KB, dos quais 125 KB eram o índice de 172 fases. As dívidas
tinham 163 KB, dos quais 136 KB eram histórico do que já foi quitado.

**Decisão.** O README fica com o que se lê para começar (estado, instalação, seed, contas,
variáveis, testes, arquitetura, segurança) e aponta para `docs/indice.md`,
`docs/capacidades.md` e `docs/limitacoes.md`. As dívidas ficam com o resumo, os itens abertos e
como manter; o resto vai para `docs/dividas-quitadas.md`. Teto: README 40 KB, dívidas 30 KB.

**Justificativa.** Mover preserva o registro e tira o histórico do caminho. As catracas de
tamanho seguram a volta; a de integridade (todo documento de fase no índice, links vivos)
garante que o que saiu continua achável.

**Consequências.** Fase nova acrescenta a linha em `docs/indice.md`, não no README. A catraca
achou um documento que já faltava no índice (`fase-11b`), agora incluído.

---

## 5. Lições Aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| A fila do balcão quebrou no jsdom com `window.matchMedia is not a function` ao clicar numa linha | O clique seleciona a linha e o efeito pergunta pela preferência de movimento reduzido; o jsdom não implementa `matchMedia` nem `scrollIntoView` | `setup.ts` responde os dois (sem preferência, rolagem sem efeito) |
| Os testes novos passavam — mas provavam? | Teste de comportamento também pode ser tautológico | Cada um foi conferido quebrando o código: 4 vermelhos nos filtros e na fila, 3 no guardião, 3 na F168, 1 na F159, e o menu ao quebrar o `"Escape"` |
| O inventário contava 99 arquivos que "liam `src/`" e a catraca contou 96 | A heurística aceitava o import `'../../src/...'` como leitura | A catraca exige um caminho literal começando em `src/` |
| A poda automática das buscas de texto removeu testes de renderização inteiros (f106) | A expressão que achava `it` vazio atravessava linhas e engoliu os vizinhos | Desfeito pelo `git checkout`; a expressão passou a parar no fim da linha; cada poda foi lida no `diff` |
| A remoção por título dos testes "puro"/"sem `any`" pegou quatro que eram outra coisa | "`withTenant` puro", "Node puro", "sem relógio" e "não injeta HTML" casavam o título | Os três primeiros foram restaurados; o HTML virou a lista congelada do `dangerouslySetInnerHTML` |
| A I8 (contagens em sincronia) reprovou depois da mudança do README | "66 permissões" só aparecia na tabela de capacidades, que saiu | O resumo da §1 do README diz "11 papéis e 66 permissões" |
| Os links do índice movido ficariam quebrados | Eram relativos à raiz (`docs/fase-…`) e o arquivo agora mora em `docs/` | Alvos reescritos (o texto do link ficou igual) e catraca de links vivos |
| Duas linhas da tabela do índice estavam numa só (`\|\|`) | Edição antiga colou a linha das armadilhas na da FASE 50 | Separadas na mudança |
| `fase-11b-propagacao-do-design.md` não estava no índice | Pré-existente: a linha nunca foi escrita | Incluída; a catraca do índice agora reprova a falta |
| O f120 estourava 30 s com a suíte inteira e passava sozinho | `await import()` de 4 árvores de componentes, transformadas a frio, para conferir que as fachadas exportam o que exportavam | Saiu: as páginas importam as fachadas pelo nome e o `tsc` reprova uma exportação a menos |
| A suíte inteira reprovou 1 teste: o da F159, que lia o `.ts` da inscrição | Procurava `'\n'` no texto do `.ts`; no Windows o `core.autocrlf` entrega o arquivo com `\r\n` | Virou teste de integração que dispara a corrida (8 inscrições simultâneas) — sem texto para casar |
| A I8 reprovou depois de atualizar as contagens do `AGENTS.md` | A frase do estado ganhou "+ componentes" e a expressão da catraca espera exatamente "(Vitest: unit + integração, N arquivos)" | Frase devolvida ao formato da catraca; o número de arquivos já inclui os de componente |

---

## 6. Evidência de Verificação

```text
npm run lint                 → 0 erros, 0 warnings
npm run typecheck            → 0 erros
npm test                     → Test Files  385 passed (385)
                               Tests  5553 passed (5553)
npm run build                → ✓ Compiled successfully in 6.6s
npm run db:verify            → Contrato íntegro.
npm run db:verify:isolation  → 9/9 verificações passaram.
npm run db:partitions        → todas as partições do intervalo já existiam
npm audit                    → found 0 vulnerabilities

docker compose --profile app up -d --build web worker
  → #31 ✓ Compiled successfully in 13.8s
docker images | grep eventflow
  → eventflow/web    2026-12-04 13:32:26 -0300
  → eventflow/worker 2026-12-04 13:32:22 -0300
npm run test:e2e             → 1 skipped
                               616 passed (17.5m)
```

Tamanhos: `README.md` 38.370 bytes (teto 40.960) · `docs/dividas-tecnicas.md` 26.778 bytes
(teto 30.720) · `AGENTS.md` 62.738 bytes (teto 64.800; a linha da F153 desceu para o histórico).

---

## 7. Comandos Operacionais

```bash
npx vitest run --project componentes          # só os testes de componente (jsdom)
npx vitest run tests/unit/catracas-de-codigo.test.ts
npx vitest run tests/unit/f175-documentacao-enxuta.test.ts
npx eslint src/domain                         # "domínio puro" agora é regra de lint
```

Para baixar o teto de leitura de código depois de converter um teste: edite
`TETO_DE_ARQUIVOS_QUE_LEEM_SRC` em `tests/unit/catracas-de-codigo.test.ts` (só para baixo).

---

## 8. Dívidas Técnicas e Pontos de Atenção

- **A meta de 70 arquivos não foi atingida: 78.** A maior parte dos 77 restantes (fora o
  próprio `catracas-de-codigo`) é catraca de regra sobre código. Os de maior volume
  (`f73-pagina-publica`, `f78-*`, `f74-*`, `f82`) **não foram revisados teste a teste** nesta
  fase. Dentre eles devem existir buscas que provariam melhor pela tela. O teto só desce, e
  cada conversão futura o baixa.
- **"Salvando…" do rascunho de submissão saiu sem substituto.** A busca do rótulo no `.tsx`
  não provava nada; um teste de componente do `SubmissionDraftForm` (ações simuladas) provaria.
- **A catraca de "domínio puro" não pega import relativo** (`../../lib/...`). Hoje não há
  nenhum; se aparecer, o padrão do `no-restricted-imports` precisa do caminho relativo.
- **A catraca de leitura de código é heurística**: conta `readFileSync`/`readdirSync` com um
  caminho literal `src/`. Ler por variável montada em outro lugar escapa.
- Sem dívida nova no levantamento (35).

---

## 9. Checklist de Aceite

- [x] Testes de comportamento: 8 componentes testados pela tela (meta: ≥ 5), 52 testes, cada um conferido quebrando o código
- [x] Buscas de texto que fingiam testar comportamento removidas, citando o teste que cobre
- [x] Catracas de varredura reunidas em `catracas-de-codigo.test.ts`
- [x] "Domínio puro" no ESLint
- [ ] **≤ 70 arquivos de teste lendo `src/` — não atingido: 78** (de 96; teto que só desce — §8)
- [x] README ≤ 40 KB (38 KB)
- [x] Dívidas ≤ 30 KB (27 KB), só itens abertos
- [x] Nada perdido: cada linha movida conferida no destino por script; catracas de índice completo e links vivos
- [x] `docs/indice.md` com a linha da F175 · `AGENTS.md` e `README.md` com as contagens novas
- [x] ADR-614 … 616
- [x] Bateria completa verde: lint 0 · tsc 0 · Vitest 5553/5553 · build · contrato · isolamento 9/9 · partições · E2E 616 + 1 skip
