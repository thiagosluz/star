# FASE 200 — Acessibilidade e testes que conferem os próprios tipos

## 1. Sumário executivo

A auditoria encontrou telas com barreira para quem usa leitor de tela, teclado ou celular, e uma pasta de
testes que ninguém checava. Esta fase corrige as duas coisas e deixa uma trava para cada uma.

| Entrega | Como ficou |
|---|---|
| Campos sem nome | Pesquisa, Mídia Kit, certificados e três buscas: todo campo tem rótulo (`ADR-719`) |
| Contraste | Minhas inscrições, página do evento, ficha do palestrante, telão e decisão do comitê em 4,5:1 ou mais |
| Filtro de inscritos | Deixou de se anunciar como abas: é navegação, e o link escolhido diz que é o atual |
| Alvos de toque | Links, botões, amostras de cor e rótulos de caixa com 24 px ou mais (`ADR-720`) |
| Estrutura | Telão com `<main>`; página da instituição com um rodapé; um título principal por tela |
| Auditoria do sorteio | Nome comprido quebra a linha, e a página não rola para o lado |
| Tipos dos testes | 287 erros corrigidos; `npm run typecheck` checa o sistema **e** os testes (`ADR-718`) |

### Números da fase

| Medida | Antes | Depois |
|---|---|---|
| Erros de tipo nos testes | 287, em 94 arquivos | **0** |
| Testes E2E com tempo limite ignorado | 12 | **0** |
| Testes Vitest | 6455 | **6460** |
| Testes E2E | 668 | **671** |
| Migrações | — | **0** |

---

## 2. O problema mais difícil: o teste que passa sem conferir

Corrigir rótulo e contraste é direto. O que define a fase são os 287 erros de tipo, porque parte deles não
era formalidade: o teste afirmava uma coisa e media outra.

- `expect(inscricao.confirmationDueAt).not.toBeNull()` passava sempre: o campo não estava na consulta, valia
  `undefined`, e `undefined` não é `null`. Eram dois casos, os dois sobre o prazo da vaga.
- `test('…', async () => {…}, 120_000)` é a forma do Vitest. No Playwright o terceiro argumento não existe, e
  doze jornadas rodavam com o limite padrão, de 60 s, acreditando ter 120 ou 180.
- Um teste pedia as opções do campo `BOOLEAN`, que não existe, e outro usava a situação `NEW` para um
  contato, cujo nome é `OPEN`. Os dois passavam pelo caminho de "valor desconhecido".

A sugestão da auditoria era um teto que só diminui. Como o teto conviveria com erros desse tipo sem mostrar
quais, a fase corrigiu todos.

---

## 3. Decisões técnicas

- **Dois projetos de TypeScript, um comando.** O `tsconfig.json` continua sem os testes, porque o
  `next build` o usa e passaria a depender deles. `tsconfig.tests.json` herda as mesmas regras.
- **Nada foi calado.** Nenhum `@ts-ignore` ou `@ts-nocheck`. Onde o teste precisa de um valor que o tipo
  proíbe (atividade sem horário vinda de banco antigo), a conversão é explícita e diz o motivo.
- **Contraste pela cor, não por opacidade.** As classes `ef-muted` e `ef-muted-on-card` já existiam e acompanham
  o tema de cada evento. O texto esmaecido passou a usá-las.
- **24 px por regra de base quando o elemento é sempre o mesmo.** `summary` e rótulo que envolve caixa ganharam
  altura mínima no `globals.css`; link solto recebe a classe onde está.
- **A tela de telão desligado virou componente.** Assim cada estado do palco traz o seu `<main>`, e a trava da
  F60 continua sem exceção.
- **Descartado: aumentar o link no meio da frase.** O WCAG 2.5.8 o isenta, e aumentá-lo afastaria as linhas do
  parágrafo.

---

## 4. ADRs

### ADR-718 — Os testes passam pela mesma checagem de tipos do sistema

- **Contexto:** `tsconfig.json` não incluía `tests/`, e havia 287 erros invisíveis.
- **Decisão:** `npm run typecheck` checa os dois projetos, sem teto e sem supressão.
- **Justificativa:** ver a seção 2: parte dos erros era teste que não testava.
- **Consequências:** mudar a assinatura de um serviço obriga a atualizar os testes dele no mesmo PR. O comando
  leva alguns segundos a mais. O CI já rodava `npm run typecheck`, e não mudou.

### ADR-719 — Campo sem nome acessível é reprovado pelo código

- **Contexto:** o E2E só vê o campo que está na tela. No Mídia Kit, os campos sem nome ficavam em abas fechadas.
- **Decisão:** uma varredura do código reprova campo sem `fieldAria`, `aria-label`, `id` ou `<label>` em volta.
  `placeholder` não conta como nome.
- **Justificativa:** o código mostra todas as abas e estados; o navegador, um por vez.
- **Consequências:** campo novo nasce rotulado, ou o teste unitário falha.

### ADR-720 — As telas são medidas no navegador, com 24 px e um marco de cada

- **Contexto:** a varredura existente não cobria as telas citadas e não media alvo, rodapé nem rolagem.
- **Decisão:** `f200-acessibilidade.spec.ts` abre 14 telas e confere WCAG AA, um `<main>`, um `<h1>`, no máximo
  um rodapé, títulos em ordem, alvos de 24 px e nenhuma rolagem lateral em 375 px.
- **Justificativa:** o WCAG aceita alvo menor com espaço em volta. A régua daqui é mais dura porque é simples de
  conferir e vale no celular do balcão.
- **Consequências:** a falha lista o que está errado, com o nome do elemento e o tamanho.

---

## 5. Lições aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| Prazo da vaga "conferido" sem estar na consulta | `not.toBeNull()` aceita `undefined` | O campo entra na consulta, e o teste exige uma data |
| Doze jornadas do Playwright com 60 s em vez de 120 ou 180 | Tempo limite passado como terceiro argumento | `test.setTimeout` dentro do teste |
| Nome comprido alargava a auditoria do sorteio | O bloco da direita não podia encolher | A linha quebra |
| O telão tinha um link de 20 px que a primeira medição não viu | O sorteio de demonstração está com o telão desligado | A fixture do E2E apura um sorteio com o telão ligado |
| A trava da F60 acusou dois `<main>` no palco | A página desenhava um para "desligado" e o componente outro | A tela de desligado virou componente |
| Um E2E antigo não achou o controle de aparência | Ele o procurava pela tag `<footer>`, que era a duplicada | A região tem nome próprio, e o teste a procura por ela |

---

## 6. Evidência de verificação

Saída real, em 22/12/2026. O E2E rodou contra a imagem `eventflow/web` com o código final (o identificador do
contêiner foi comparado com o da imagem).

```text
npm run lint                  → exit 0
npm run typecheck             → exit 0 (sistema e testes)
next build (no build da imagem) → ✓ Compiled successfully in 23.1s
npm run db:verify             → Contrato íntegro.
npm run db:verify:isolation   → 9/9 verificações passaram.
npm run db:partitions         → exit 0
vitest --project unit --project componentes → Test Files 329 passed · Tests 4787 passed
vitest --project integration  → Test Files 151 passed · Tests 1673 passed · 340.18s
                                (soma: 480 arquivos, 6460/6460)
npx playwright test           → 671 passed (8.8m)
```

A primeira passada do E2E teve 19 falhas (652/671):

- **13 imagens de referência.** Links e rótulos mais altos empurraram o conteúdo alguns pixels. As mudanças foram
  medidas, e as principais, vistas lado a lado. A comparação mostrou o sublinhado de "← Voltar" partido em dois, o
  que foi corrigido antes de regravar.
- **2 testes que procuravam o controle de aparência pela tag `<footer>`**, e **4 em cascata**: depois da falha, o
  arquivo recomeçou sem a página publicada.

Na passada final dos unitários, 2 falharam: a conferência dos números deste documento, ainda não preenchidos, e um
teste que lia o primeiro `<span>` do link de voltar. Corrigidos os dois, só em documento e teste, a suíte unitária
foi repetida inteira.

---

## 7. Comandos operacionais

```bash
npm run typecheck                                            # sistema e testes
npx vitest run tests/unit/catracas-de-codigo.test.ts         # campo sem nome, abas, opacidade, tipos
npx playwright test tests/e2e/f200-acessibilidade.spec.ts    # as telas medidas no navegador
```

---

## 8. Dívidas técnicas e pontos de atenção

- **Nenhuma dívida nova nem quitada.**
- **Leitor de tela:** as telas foram conferidas por ferramenta (axe) e por estrutura. Ninguém as percorreu com
  NVDA ou VoiceOver nesta fase.
- **Cobertura da régua de 24 px:** vale para as 14 telas do E2E. As demais foram corrigidas onde a medição
  apontou, sem trava.
- **`@types/jsdom`** entrou como dependência de desenvolvimento.

---

## 9. Checklist de aceite

- [x] P0-5: campos da Pesquisa e do Mídia Kit com nome, e as duas telas no teste de acessibilidade
- [x] P0-6: testes na checagem de tipos, obrigatória no CI
- [x] P1-13: contraste nas telas citadas
- [x] P2-17: filtro de inscritos sem `tablist`
- [x] P2-18: alvos de 24 px no editor da página, na página da instituição e na auditoria
- [x] P2-19: `<main>` no telão, um rodapé, títulos em ordem e auditoria sem rolagem lateral
- [x] Bateria da seção 4 do `AGENTS.md` com números reais

**Aguardando APROVADO: AVANÇAR**
