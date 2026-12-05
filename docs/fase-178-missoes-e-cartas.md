# FASE 178 — Missões e cartas que dizem a verdade e chamam para a ação

## 1. Sumário Executivo

A análise das telas de missões e cartas (pedida antes da fase) achou seis defeitos que
o organizador e o participante viam sem saber: a missão de meta 3 aparecia como **0/1**,
o álbum mostrava o gatilho em inglês de código (`XP_THRESHOLD`), a carta ganha numa
missão dizia no verso "a organização concedeu esta carta a você", a carta de meta de XP
salva com o campo em branco **nunca caía para ninguém**, o formulário de missão negava
um gatilho que existia (a pesquisa) e oferecia um que ninguém provoca (ajuste
administrativo). E, do lado do engajamento: a carta "mítica" caía em todo parecer, havia
missões completas sem resgate e nenhum caminho da missão até onde a ação acontece.

A fase não tem migração: tudo cabe nas colunas que já existiam.

### Entregas

| # | Item | O que mudou |
|---|---|---|
| A1 | Meta da missão | Sem progresso gravado, a meta vem da definição: **0/3**, não 0/1 |
| A2 | Catálogo de fatos | `gamification-facts.ts`: um fato por linha, na ordem da jornada (inscrição → crachá → presença → … → certificado), com nome, instrução no singular e no plural, frase de conquista, destino e se vale para missão e carta. Os dois formulários, o álbum, o extrato e o sino leem dali (ADR-624) |
| A3 | "Como ganhar" no álbum | O lugar vazio diz **Como ganhar: Alcance 1000 XP** (com a condição gravada) ou **Complete a missão “X”**, em vez do enum |
| A4 | Verso da carta-prêmio | **Prêmio da missão “X”**, lido do `sourceRef = "task:<id>"` que o resgate grava desde a FASE 5 — vale também para as cartas já concedidas (ADR-625) |
| A5 | Condição obrigatória | Meta de XP, dias seguidos e nível em branco ou inválidos são **recusados ao salvar**, no campo certo; os campos só aparecem para o gatilho a que servem, por CSS `:has()` (sem JavaScript) |
| A6 | Pesquisa como gatilho | "Pesquisa de satisfação respondida" (origem `BONUS`) entra nas missões; o aviso falso "nenhum caminho emite Bônus" saiu. Uma catraca prende a pesquisa como única emissora (ADR-626) |
| A7 | Ajuste administrativo fora | Sai da lista de gatilhos de missão nova; a missão antiga com ele continua editável e a lista avisa que ela não avança sozinha |
| A8 | Sem nome interno na tela | Tipos de atividade traduzidos, "Missão da instituição (vale em qualquer evento)", carta citada pelo nome, subtítulos sem nota técnica |
| B1 | Chance e limite por pessoa | **Chance de cair (1–100%)** e **Quem pode ganhar**: toda vez · uma por pessoa · até N cópias. Gravado em `triggerCondition` (JSON que já existia) (ADR-627) |
| B2 | "As N primeiras pessoas" | Uma por pessoa + tiragem N, decidido no banco: o limite é contado **depois** da trava da carta |
| B3 | Lembrete de resgate | O sino ganhou a fonte "Missão para resgatar"; `/conquistas` abre com "N recompensas esperando resgate" |
| B4 | Missão que chama para a ação | Botão para onde a ação acontece ("Ver minha agenda", "Responder à pesquisa"), prazo ("Até 12/12, 23:59") e a carta-prêmio com a cor dela (ADR-628) |
| B5 | Formulário de missão | Janela (começa/termina, no fuso da instituição), filtro por trilha, "Repetir a cada" só onde vale (não em diária/semanal — o servidor grava 0), dica do que cada tipo faz |
| B6 | Prévia da carta | Enquanto se edita, a carta aparece como no álbum (o mesmo `CardVisual`), com a frase "como ganhar" e a regra de distribuição; a URL da arte sugere as imagens do acervo de mídia |

### Números da fase

| Medida | Antes | Depois |
|---|---|---|
| Vitest (aprovados/total) | 5605/5605 (391 arquivos) | **5636/5636 (394 arquivos)** |
| Testes novos | — | 18 unitários + 2 catracas + 5 de integração + 6 de componente + 1 E2E |
| E2E (Playwright) | 618 + 1 skip | **619 + 1 skip** |
| Migrações | — | **nenhuma** |
| ADRs | 623 | **628** (ADR-624 … 628) |
| Dívidas abertas | 36 | **37** (E97 declarada) |
| Arquivos novos em `src` | — | 4 (`gamification-facts.ts`, `card-distribution-rules.ts`, `mission-form-rules.ts`, `card-live-preview.tsx`) |

---

## 2. O Problema Mais Difícil da Fase

**Fazer a raridade significar alguma coisa sem mudar o que já caiu.** O sorteio da F5
escolhe a raridade *entre as cartas do mesmo gatilho*. Com uma carta por gatilho — o caso
de quase toda instituição —, não há escolha: a carta cai sempre. A "Guardião do Método"
mítica saía em todo parecer; o "Crachá do Pioneiro", a cada leitura (o álbum mostrava ×2).

Duas soluções óbvias foram descartadas:

* **Sortear contra "nenhuma carta"** (a raridade vira probabilidade absoluta). Mudaria
  em silêncio o comportamento de toda carta já cadastrada: a instituição que configurou
  "o crachá dá carta" acordaria com o crachá dando carta às vezes.
* **Limite por pessoa contado antes de sortear.** É o que parece natural, e é o que
  falha: duas leituras simultâneas do mesmo QR (o celular que reenvia) leem "0 cópias"
  as duas e as duas passam.

O desenho que ficou: **duas regras por carta, opt-in, com o padrão igual ao de antes**
(`chance` 100, sem limite — nada é gravado quando o organizador não muda nada), e o
limite decidido **depois** que a reserva da tiragem (`UPDATE card_templates ... SET
mintedCount + 1`) travou a linha da carta. A segunda leitura simultânea espera a
primeira, conta as cópias que ela gravou, e devolve a reserva. "As 10 primeiras
pessoas" sai de graça: uma por pessoa + tiragem 10.

O detalhe que um teste pegou (§5): tirar a sorte da chance **sempre** deslocava a
sequência do sorteio da variante foil de toda carta antiga. A sorte só é tirada quando
a carta tem chance menor que 100%.

---

## 3. Decisões Técnicas

**O catálogo de fatos é domínio puro, e os rótulos antigos derivam dele.** Havia três
listas: `CARD_TRIGGER_LABELS` (frase da conquista), `TRIGGER_LABELS` no formulário de
carta ("Limiar de XP", "Concessão manual") e `XP_SOURCE_LABELS` (extrato). Elas
divergiam — "Bônus" no extrato era a pesquisa respondida. Agora `XP_SOURCE_LABELS` e
`CARD_TRIGGER_LABELS` são derivados do catálogo, e `MISSION_TRIGGER_KINDS` e
`CARD_TRIGGER_ORDER` também. Alternativa descartada: manter os mapas e um teste de
consistência — o teste prenderia a igualdade, mas não a ordem da jornada nem o destino.

**A origem da carta vem do `sourceRef`, não de uma coluna nova.** O resgate grava
`task:<id do progresso>` desde a FASE 5. Ler isso corrige também as cartas já
concedidas. O link público (sem sessão) diz "Prêmio de uma missão", sem o nome: o
serviço de compartilhamento não consulta a missão de quem compartilhou.

**Campo condicional por CSS, garantia no servidor.** `.mission-form:has(select[name='trigger']
option[value='…']:checked) [data-mission-field='activity']` mostra o campo; sem
JavaScript funciona igual. Campo escondido continua sendo enviado, então
`normalizeMissionForm` e `buildCardTriggerCondition` descartam o que não vale para o
gatilho. Uma catraca confere que o CSS e o domínio listam os mesmos gatilhos.
Alternativa descartada: estado React — quebraria a regra de formulário sem JavaScript
e duplicaria a fonte.

**"Repetir a cada" não vale para diária e semanal.** `periodKey` olha a repetição em
horas ANTES do tipo: uma missão diária com repetição de 6 h virava "a cada 6 h" sem a
tela dizer. O servidor grava 0 para esses tipos; a tela esconde o campo.

**A prévia lê o formulário em que está.** `CardLivePreview` escuta `input`/`change` do
`<form>` pai e recalcula com as MESMAS funções do álbum (`resolvePalette`, `resolveArt`,
`cardHowToEarn`, `describeCardDistribution`). Sem JavaScript, mostra o que estava salvo.

**O sino não ganhou tabela.** A F176 lê fatos das tabelas de origem; a quinta fonte é
`user_task_progress` com status `COMPLETED` (não `CLAIMED`) da missão ativa e visível.
Resgatada, sai sozinha.

---

## 4. ADRs

### ADR-624 — Um catálogo de fatos de gamificação, na ordem da jornada

**Contexto.** Três mapas de rótulos para os mesmos fatos, com nomes diferentes e na
ordem do enum do banco (a de criação). O formulário de missão oferecia "Bônus" sem dizer
que é a pesquisa; o álbum caía no `?? trigger` e mostrava inglês.
**Decisão.** `src/domain/gamification/gamification-facts.ts`: cada fato declara nome,
instrução (`one`/`many` com `{n}`), frase de conquista, origem de XP, gatilho de carta,
condição (`threshold`/`streak`/`level`), destino e se vale para missão. As listas dos
formulários e os rótulos antigos derivam dele.
**Justificativa.** Um gatilho novo entra em um lugar; os testes acusam o que ficou sem
fato (todo `CardTrigger` e todo `XpSourceKind` têm um).
**Consequências.** O formulário de carta perdeu os nomes curtos próprios ("Limiar de
XP" virou "Meta de XP"). O extrato passou a dizer "Pesquisa de satisfação respondida"
onde dizia "Bônus".

### ADR-625 — A origem da carta é lida do `sourceRef` que o resgate já grava

**Contexto.** O resgate concede a carta-prêmio com o gatilho de concessão manual; o
verso lia só o gatilho.
**Decisão.** `cardProvenance({ source, sourceRef, missionName })`: `task:<id>` vira
"Prêmio da missão “X”" (nome buscado pelo progresso) ou "Prêmio de uma missão" quando
não há nome (link público).
**Justificativa.** O dado existia; faltava lê-lo — e lê-lo corrige o passado.
**Consequências.** O álbum faz uma consulta a mais (os progressos citados), limitada às
cartas da pessoa com esse prefixo.

### ADR-626 — O formulário de missão só aceita o que o fato carrega

**Contexto.** Missões impossíveis nasciam do formulário: filtro de tipo de atividade
num gatilho de check-in, repetição em horas numa missão diária, "Ajuste administrativo"
como gatilho, e a pesquisa (único emissor de `BONUS`) negada por um aviso falso.
**Decisão.** `normalizeMissionForm` descarta os filtros que o gatilho não carrega
(`MISSION_FILTER_TRIGGERS`), zera a repetição de diária/semanal, valida a janela e
recusa gatilho fora da lista — exceto o que já estava gravado, para a missão antiga
continuar editável. `BONUS` entra (rótulo "Pesquisa de satisfação respondida"),
`ADMIN_ADJUSTMENT` sai. A tela esconde por CSS `:has()`.
**Justificativa.** O CSS é conforto; a regra é do servidor, porque campo escondido é
enviado.
**Consequências.** Duas catracas: a pesquisa é a única emissora de `BONUS` em
`src/lib`, e o CSS lista os mesmos gatilhos do domínio.

### ADR-627 — Chance de cair e limite por pessoa, decididos depois da trava

**Contexto.** Com uma carta por gatilho, a raridade não tinha efeito e toda carta caía
sempre; não havia como dizer "uma por pessoa" nem "as 10 primeiras".
**Decisão.** `triggerCondition.chance` (1–100, gravado só abaixo de 100) e
`triggerCondition.perUser` (≥ 1). A chance vale para a carta SORTEADA — errar não passa
a vez a outra do mesmo gatilho — e não vale para a carta escolhida a dedo (prêmio de
missão, brinde). O limite é filtrado antes (poupa tentativas) e **decidido** em
`mintCard`, depois do `UPDATE` que reserva a tiragem e trava a linha; estourado, a
reserva é devolvida.
**Justificativa.** Opt-in com padrão idêntico ao anterior: nenhuma carta existente muda.
Contar antes da trava deixa leituras simultâneas passarem.
**Consequências.** A sorte só é tirada com chance < 100% (senão a sequência da foil de
toda carta antiga mudaria). O limite soma as cópias das duas variantes (normal e foil).

### ADR-628 — A missão diz para onde ir, até quando, e lembra o resgate

**Contexto.** Missões completas sem resgate (o cockpit mostrava a diferença) e nenhuma
ligação entre a missão e a tela onde a ação acontece. O organizador desenhava a carta às
cegas.
**Decisão.** `MissionView` ganhou `destination` (do catálogo, com o caminho do evento
quando há: a pesquisa vai a `/eventos/<slug>/pesquisa`), `rewardCard` e o prazo
(`endsAt`); o botão aparece só enquanto a missão não está completa. O sino ganhou a
fonte `MISSION`; `/conquistas` abre com o aviso de resgates pendentes. A carta tem
prévia ao vivo com o componente do álbum e sugestões do acervo de mídia.
**Justificativa.** Cada peça usa um dado que já existia (destino do catálogo, `endsAt`,
progresso `COMPLETED`, `CardVisual`).
**Consequências.** A API móvel (`/gamificacao`) devolve os campos novos — aditivos, sem
quebrar o contrato.

---

## 5. Lições Aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| `gamification.test.ts` — "a variante FOIL é uma linha própria" reprovou | A chance tirava um número da sorte em toda concessão, deslocando a sequência que decide a foil — carta antiga passaria a cair diferente | A sorte da chance só é tirada quando a carta tem chance < 100% |
| A mutação "tirar a contagem depois da trava" **sobreviveu** à primeira versão do teste de concorrência | Cinco concessões com o pool frio nem sempre se sobrepunham: a primeira confirmava antes de as outras lerem | O teste faz 8 concessões simultâneas por pessoa, em três pessoas, e confere a tiragem devolvida; a mutação reprovou nas três rodadas, o original passou nas três |
| Três testes das F95–F97 reprovaram ("No `listCardArtOptions` export is defined on the mock") | As páginas passaram a carregar acervo e trilhas, e os mocks do serviço não tinham as funções novas | Os mocks ganharam as duas funções (lista vazia) |
| A dica dos tipos de missão dizia que "Conquista" fica escondida até ser completada | Escrita a partir do nome; o código não distingue Única, Conquista e Do evento (`periodKey` só separa diária, semanal e repetição) | A dica diz o que o tipo faz de verdade; a falta de diferença virou a dívida **E97** |
| `gamification-catalog` (E2E) reprovou: `getByLabel('Nome')` achou dois elementos | Com o nome vazio, a prévia desenhava a carta como "Nome da carta", e o rótulo acessível da carta ("Nome da carta — Comum") parecia um campo para o leitor de tela | A carta da prévia sem nome se chama "Sua carta"; imagem refeita e a suíte E2E rodada de novo |
| `f60-sorteio-publico` reprovou uma vez (usuário não encontrado) | Rodava junto com o teste de integração novo, executado à parte ao mesmo tempo; não reproduziu sozinho nem na suíte completa seguinte | Nenhuma no código; registrado aqui como observado |

---

## 6. Evidência de Verificação

```text
npm run lint                 → 0 erros, 0 avisos
npm run typecheck            → 0 erros
npm test                     → Test Files 394 passed (394) · Tests 5636 passed (5636)
npm run build                → ✓ Compiled successfully
                               ├ ƒ /t/[tenantSlug]/administracao/cartas/nova
                               ├ ƒ /t/[tenantSlug]/administracao/missoes/nova  (…)
npm run db:verify            → Contrato íntegro.
npm run db:verify:isolation  → 9/9 verificações passaram.
npm run db:partitions        → audit_logs_2026_12 e audit_logs_2027_01 já criadas
docker compose --profile app up -d --build web worker → imagens eventflow/web e
                               eventflow/worker criadas no momento; /administracao/cartas/nova → 307
npm run test:e2e             → 619 passed · 1 skipped (11.7m), nenhum vermelho
                               (1ª rodada: 618 + 1 vermelho — gamification-catalog, ver §5;
                               corrigido, imagem refeita e a suíte inteira rodada de novo)
```

Provas por mutação (cada uma desfeita depois):

| Mutação | Teste que reprovou |
|---|---|
| Ignorar a contagem de cópias depois da trava (`mintCard`) | integração "oito concessões simultâneas…" (3 de 3 rodadas) |
| Meta sem progresso volta a ser 1 | integração "mostra 0/3…" |
| Botão "ir fazer" também na missão completa | componente "completa: some o ir fazer" |
| Prévia sem ouvir `input` | componente "o nome digitado aparece" e "a meta de XP vira a frase" |
| CSS sem `REVIEW_COMPLETED` na regra da trilha | catraca "o CSS dos campos condicionais usa os mesmos gatilhos" |
| Verso volta a ler só o gatilho (`cardEarnedPhrase` no lugar de `cardProvenance`) | integração "mostra 0/3… e a carta diz de qual missão veio" |

---

## 7. Comandos Operacionais

```bash
npx vitest run tests/unit/f178-missoes-e-cartas.test.ts
npx vitest run tests/integration/f178-missoes-e-cartas.test.ts
npx vitest run tests/componentes/missoes-e-cartas.test.tsx
npx playwright test tests/e2e/f178-missoes-e-cartas.spec.ts

# Cartas com regra de distribuição gravada:
psql "$DATABASE_URL" -c "SELECT slug, \"triggerCondition\", \"maxSupply\", \"mintedCount\" FROM card_templates WHERE \"triggerCondition\" ? 'perUser' OR \"triggerCondition\" ? 'chance'"
```

Telas: `/t/<slug>/administracao/cartas/nova` (prévia, chance, quem pode ganhar),
`/t/<slug>/administracao/missoes/nova` (janela, trilha, campos por gatilho),
`/t/<slug>/conquistas` (aviso de resgate, botão "ir fazer", prazo), o sino.

---

## 8. Dívidas Técnicas e Pontos de Atenção

* **E97 (declarada)** — os tipos de missão **Única**, **Conquista** e **Do evento** se
  comportam igual (uma vez por pessoa). A dica diz isso; falta decidir se "Conquista"
  deve ficar escondida até ser completada e se "Do evento" deve se encerrar com o evento.
* A prévia mostra a **frente** da carta e as regras; o verso (lore, origem) continua
  visível só no álbum.
* O limite por pessoa soma as duas variantes (normal e foil): "uma por pessoa" impede
  também a foil depois da normal. É a leitura de "uma por pessoa"; se a instituição
  quiser a foil como prêmio extra, é outra regra.
* Fora do escopo, como combinado: funil de engajamento, coleção por evento, troca de
  duplicatas e pacote de gamificação pronto.

---

## 9. Checklist de Aceite

- [x] A1 — meta 0/3 sem progresso (integração)
- [x] A2 — catálogo único, na ordem da jornada, usado por formulários, álbum, extrato e sino
- [x] A3 — "Como ganhar" no álbum, com a condição gravada e a missão-prêmio
- [x] A4 — verso "Prêmio da missão “X”", também para cartas antigas
- [x] A5 — meta/ofensiva/nível em branco recusados; campos por gatilho sem JavaScript
- [x] A6 — pesquisa como gatilho de missão, aviso falso removido, catraca do emissor
- [x] A7 — ajuste administrativo fora das missões novas; antiga editável e avisada
- [x] A8 — nenhum nome interno no álbum nem nas conquistas (E2E)
- [x] B1 — chance de cair e limite por pessoa
- [x] B2 — "as N primeiras" decidido no banco, sob concorrência
- [x] B3 — lembrete de resgate no sino e em `/conquistas`
- [x] B4 — botão para a ação, prazo e carta-prêmio na missão
- [x] B5 — janela, trilha, repetição só onde vale, dicas dos tipos
- [x] B6 — prévia ao vivo e sugestões do acervo de mídia
- [x] Testes: unitários, integração, componente, E2E e provas por mutação
- [x] Documentação: este arquivo, índice, capacidades, README e AGENTS
