# FASE 173 — Linguagem, contraste do tema e aviso de cookies

## 1. Sumário Executivo

A plataforma escrevia "1 certificado(s) emitido(s)", mostrava "OWNER · PROFESSIONAL" no menu,
deixava o organizador escolher um tema em que o botão e o título sumiam, e abria um aviso de cookies
que ocupava um terço da tela do celular citando `ef_tema` e `ef_nav`. Esta fase corrige a linguagem,
torna o tema incapaz de produzir página ilegível e reduz o aviso a uma faixa.

### Entregas

| # | Item | O que mudou |
|---|---|---|
| 26 | Linguagem | ~200 textos com "(s)", "(ões)", "(ns)" passam a concordar com o número (`concordarPt`); papel e plano pelo nome no menu e no seletor de instituição; catraca impede marca nova (ADR-608) |
| 28 | Contraste | o rótulo do botão e do topo é **medido** ao desenhar (branco, a tinta do tema ou quase preto); texto × fundo ilegível é recusado ao salvar, com a razão medida; o editor avisa antes (ADR-609) |
| 29 | Cookies | faixa de uma linha **no topo da página, no fluxo**, com "Só essenciais" / "Aceitar preferências" / "Detalhes"; sem nome técnico; não cobre conteúdo nem a barra inferior do celular; nada muda no que se grava (ADR-610) |

### Números da fase

- **Migrações:** 0 · **Permissões novas:** 0 · **Dívidas:** 35 (sem mudança) · **Versão do inventário de cookies:** sem mudança
- **Arquivos:** 126 de `src/` alterados (3 novos), 35 de `tests/` (2 novos)
- **Vitest:** 5540/5540 aprovados/total (377 arquivos), 24 novos
- **Playwright:** 616/617 aprovados/total, 1 skip, 4 novos; 9 imagens de referência atualizadas, cada uma conferida
- **ADRs:** 608 … 610

---

## 2. O Problema Mais Difícil da Fase

**Trocar ~200 textos sem reescrever ~200 frases à mão — e sem errar a concordância.** A marca "(s)"
estava em mensagens de ação, páginas, componentes, regras de domínio e PDFs, quase sempre num
template com o número dentro. Reescrever cada uma com `pluralPt` triplicaria o código e abriria
espaço para esquecer um caso. A saída foi uma regra só: `concordarPt(texto)` resolve **cada** marca
pelo **último número escrito antes dela** — "1 certificado(s) solicitado(s) — 0 gerado(s)" vira
"1 certificado solicitado — 0 gerados". Um script envolveu os templates, e cada arquivo foi revisto.

A armadilha estava em dois lugares: **marca sem número antes** (fica sempre no plural — "critérios
novos: impacto" com um critério só), resolvida com `pluralWordPt` pelo tamanho da lista; e **JSX**,
em que transformar uma linha de texto em expressão some com o espaço que a juntava à vizinha. Os
dois foram procurados por script depois da troca, não por amostra.

---

## 3. Decisões Técnicas

- **Uma função de concordância, não uma por frase:** o número já está no texto; repeti-lo como argumento seria a segunda fonte da verdade.
- **Gênero "(a)" fica:** "Proprietário(a)" não tem número que decida. Trocar exige outra decisão de linguagem.
- **Papel e plano pelos rótulos que já existiam** (`ROLE_LABELS`, `TENANT_PLAN_LABELS`). O painel de plataforma continua mostrando o código: é tela de operador.
- **Rótulo medido, não escolhido:** a plataforma decide sozinha a cor do rótulo sobre a cor principal; é a única saída que conserta os temas já gravados sem migração.
- **O topo é um degradê:** o rótulo precisa ler sobre as **duas** pontas, então a escolha maximiza o **pior** contraste.
- **Texto × fundo é escolha do organizador:** a plataforma recusa e diz a medida; não troca a cor dele em silêncio. Tema antigo ilegível continua sendo exibido; só não é salvo de novo assim.
- **A matemática da cor foi para `src/domain/shared/color-contrast.ts`:** o tema do evento e o da instituição usam a mesma conta, sem importação circular.
- **Cookies:** a faixa muda só a apresentação. O inventário, a versão e o que é gravado são os mesmos; o detalhe técnico continua em `/privacidade#cookies`.
- **A faixa fica no topo, no fluxo, e não fixa no rodapé:** a primeira versão, fixa no rodapé, cobria *parte* de links pequenos — o axe acusou `target-size` na landing e no login. O cartão grande antigo escapava por cobrir os links por inteiro (o axe ignora alvo totalmente coberto), não por estar certo. No fluxo, a faixa não cobre nada em nenhuma largura.

---

## 4. ADRs

### ADR-608 — O texto concorda com o número

**Contexto:** ~200 textos usavam "(s)", "(ões)", "(ns)", "(is)", "(m)"; o menu mostrava códigos do banco.
**Decisão:** `concordarPt` (cada marca segue o último número antes dela; "1" é singular, o resto plural); `pluralWordPt` quando a marca não tem número; `rolesLabel`/`planLabel`/`membershipDetail` no menu.
**Justificativa:** uma regra testada em vez de duzentas frases reescritas.
**Consequências:** catraca em `f173-linguagem-contraste-cookies.test.ts` reprova marca nova fora de comentário e de `concordarPt`. Número que não é a contagem (ano, por exemplo) logo antes da marca daria a concordância errada — por isso a revisão arquivo a arquivo.

### ADR-609 — O tema não produz página ilegível

**Contexto:** `.ef-button` e `.ef-hero-gradient` usavam branco fixo; texto e fundo eram livres.
**Decisão:** `themeLabelVariables` publica `--ef-on-primary` e `--ef-on-hero` (o melhor pior contraste entre branco, a tinta do tema e `#111318`); `savePageSettings` recusa texto × fundo abaixo de 4,5:1 com a razão; `LandingThemeFields` mostra o mesmo texto ao vivo.
**Justificativa:** o defeito do rótulo é da plataforma, e ela o corrige; o par texto × fundo é do organizador, e ele decide.
**Consequências:** temas gravados passam a pintar rótulo legível sem migração; o mapa de variáveis ganhou dois papéis (as catracas `f61` e `f69` foram atualizadas para dizer isso).

### ADR-610 — O aviso de cookies é uma faixa

**Contexto:** o cartão ocupava ~1/3 da tela do celular e citava nomes técnicos.
**Decisão:** faixa de uma linha com "Só essenciais", "Aceitar preferências" e "Detalhes" (`/privacidade#cookies`), montada **antes** do conteúdo no `RootLayout`, sem `sticky` nem `fixed`.
**Justificativa:** o aviso informa e oferece a escolha; o inventário é para quem quer o detalhe. Um elemento que flutua sobre a página sempre cobre alguma coisa; no fluxo, não cobre nada.
**Consequências:** mesmos `data-testid`, mesma ação, mesma versão do inventário — ninguém precisa consentir de novo. Até a escolha, o conteúdo começa ~45 px (computador) ou ~100 px (celular) mais abaixo. Substitui a regra da FASE 146 (`bottom-20`), que só existia porque o aviso flutuava.

---

## 5. Lições Aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| Arquivos inteiros apareciam no diff depois do script | a importação inserida gerou `\r\r\n` em arquivos CRLF | normalização das quebras de linha por arquivo |
| Código quebrado depois de envolver templates | um template aninhado em outro foi envolvido duas vezes e o deslocamento do externo ficou errado | só o template mais interno com marca é envolvido |
| `escapeXml(s)` tratado como texto | a busca não distinguia parâmetro de função de marca de plural | arquivo revertido; a catraca tem lista explícita de código permitido |
| "critérios novos: impacto" com um critério | marca sem número antes cai no plural | `pluralWordPt` pelo tamanho da lista; script procurou os outros casos (nenhum) |
| "linha(s)" escapou da troca | texto JSX com o número em `<strong>` na linha de cima | a catraca achou; o aviso só existe com 2 ou mais linhas, então "linhas" |
| Teste de regex recebeu um caractere de controle | `\b` passado pelo `sed` virou backspace | correção pelo código do caractere |
| 24 testes reprovaram na primeira rodada | esperavam o texto antigo ("9 inscrito(s)", "faltam 11 hora(s)") e o mapa de tema sem os dois papéis novos | cada um conferido e atualizado |
| Faixa com 178 px no celular | texto e botões dividiam a mesma linha e o texto ficou espremido em colunas | no celular o texto ocupa a linha inteira e os botões vão abaixo |
| 29 reprovações no primeiro E2E completo | 19 eram asserções em **expressão regular** (`/crachá\(s\)/`), que a troca por literal não alcançou, mais as cascatas de suítes seriais; 4 eram `target-size` (a faixa fixa cobria parte de um link); 2 esperavam "ADMIN"/"CHAIR" no menu; 9 imagens de referência | regex atualizadas; faixa movida para o fluxo; rótulos; imagens revistas uma a uma |
| 9 imagens de referência diferentes | o menu passou a dizer "Proprietário(a) · Plano gratuito" e os contadores concordam ("4 pessoas", "vagas") | conferidas recortando a região alterada, antes × depois; só essas nove atualizadas |
| Login do `f71` parou de acontecer | com a faixa ANTES do conteúdo, `click('button[type="submit"]')` pegava o "Só essenciais" da faixa | seletor restrito ao formulário de login (`form:has(#password)`) |
| `demand-board` (aviso de menção) reprovou numa rodada | aviso assíncrono conferido antes de terminar; passou isolado e na rodada final, sem mudança | nenhuma — registrado como instabilidade |

---

## 6. Evidência de Verificação

```text
npm test ................. 5540/5540 aprovados (377 arquivos; 6,6 min)
npm run test:e2e ......... 616 aprovados + 1 skip, 0 falhas (617 testes; 14,5 min)
npm run lint / tsc ....... 0 / 0
npm run build ............ Compiled successfully
npm audit --omit=dev ..... 0 vulnerabilidades
db:verify ................ Contrato íntegro.
db:verify:isolation ...... 9/9 verificações passaram.
db:partitions ............ todas as partições do intervalo já existiam
AGENTS.md ................ 62.822 bytes (teto 64.800)
```

---

## 7. Comandos Operacionais

```bash
npx vitest run tests/unit/f173-linguagem-contraste-cookies.test.ts tests/integration/landing-editor.test.ts
npx playwright test tests/e2e/f173-linguagem-contraste-cookies.spec.ts
```

---

## 8. Dívidas Técnicas e Pontos de Atenção

- **Tema antigo com texto × fundo ilegível** continua sendo exibido até alguém editar a página; o editor avisa e o salvamento recusa. Não há varredura que liste esses eventos.
- **Gênero "(a)"** ("Proprietário(a)") ficou como estava.
- **Concordância depende do texto:** um número que não é a contagem logo antes da marca daria o plural errado. A catraca impede marca nova fora de `concordarPt`, mas não julga a frase.
- **Fora da fase, e grave (desde a F171):** `storage:reconcile` com exclusão trata foto de pessoa como órfã. Corrigir antes do piloto.
- Fora da fase: itens 21, 22 e 30 a 32.

---

## 9. Checklist de Aceite

- [x] 26 — textos concordam com o número; papel e plano pelo nome; banner sem nome técnico; catraca contra marca nova
- [x] 28 — rótulo calculado ao desenhar; recusa ao salvar com a razão; temas existentes corrigidos na exibição; aviso no editor
- [x] 29 — faixa de uma linha, "Só essenciais" / "Aceitar preferências" / link; não cobre a barra do celular; nada muda no que é gravado; inventário na mesma versão
- [x] Testes unitários, integração e E2E (axe nos dois modos); snapshots revistos um a um
- [x] Sem migração e sem permissão nova
