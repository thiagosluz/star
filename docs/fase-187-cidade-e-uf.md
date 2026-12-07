# FASE 187 — Cidade e estado pela lista do IBGE

## 1. Sumário Executivo

Cidade e estado eram **texto livre** em três formulários, e o servidor não conferia nada. A
UF do evento aceitava até 120 caracteres: "GO", "go", "Goiás", "GOIAS" e "Gooaiss" eram cinco
estados diferentes para o filtro da vitrine, e "Goiania" sem acento não achava "Goiânia". Esta
fase fecha a porta: o estado é uma lista fechada, a cidade é conferida contra os municípios do
IBGE daquele estado, e o que se grava é o nome oficial e o código.

| Item | O que estava errado | O que mudou |
|---|---|---|
| Estado | Campo de texto ("UF", placeholder "BA") em Novo evento, Dados do evento e no perfil da instituição | Lista das **27 UFs** ("Goiás (GO)"), gravando a sigla. O servidor recusa qualquer outro valor (ADR-669) |
| Cidade | Texto livre, sem relação com o estado | O campo sugere as cidades do estado escolhido (`<datalist>`), e o servidor confere que a cidade é município **daquele** estado. Grava o nome oficial ("goiania" → "Goiânia") e o **código IBGE** numa coluna nova (ADR-669) |
| Origem da lista | — | A API pública de localidades do IBGE, baixada por `npm run ibge:municipios` para um arquivo do projeto: 5.571 municípios, 140 KB. O cadastro não depende do IBGE estar no ar (ADR-670) |
| Tela | — | O componente cliente não carrega a lista inteira: as cidades do estado gravado vêm na página (funciona sem JavaScript) e as do estado novo vêm de `/api/localidades/municipios?uf=`, servida pelo nosso servidor. Uma catraca prende a regra (ADR-671) |
| Vitrine `/eventos` | `uf` era texto de 2 letras e `cidade` buscava por trecho | Estado por lista; a cidade sugere os municípios do estado; com os dois reconhecidos, o filtro compara o **código** (acento e caixa deixam de importar) |
| Fora do Brasil | — | O evento guarda o país. Com país diferente de BR, cidade e estado continuam abertos (a tela de Dados mostra "Estado ou região") |
| Dados antigos | — | `npm run locations:normalize` relata o que mudaria; com `-- --aplicar` grava, de forma condicional. Corrige só o que reconhece e relata o resto com o motivo (ADR-672) |

### Números da fase

| Medida | Antes | Depois |
|---|---|---|
| Vitest (aprovados/total) | 5967/5967 (424 arquivos) | **5995/5995 (427 arquivos)** |
| E2E | 628 + 1 skip | **630 + 1 skip** |
| ADRs | 668 | **672** (ADR-669 … 672) |
| Dívidas abertas | 38 | **38** (nenhuma quitada nem declarada) |
| Migrações | — | **1** (`20261207130000_f187_cidade_ibge`: `cityIbgeCode` em `tenants` e `events`) |
| Rotas novas | — | 1 (`GET /api/localidades/municipios?uf=`) |
| Comandos novos | — | 2 (`ibge:municipios`, `locations:normalize`) |
| Testes novos | — | 16 unitários + 1 catraca · 7 de integração · 4 de componente · 2 E2E |

---

## 2. O Problema Mais Difícil da Fase

**Conferir a cidade sem fazer o cadastro depender de um serviço de terceiro, e sem mandar 140 KB
para o navegador.**

A forma óbvia era chamar a API do IBGE a cada cadastro. Ela tem três custos: o cadastro do piloto
para quando o IBGE está lento ou fora do ar; a política de segurança de conteúdo (CSP) teria de
abrir mais um domínio para o navegador; e os testes passariam a depender da rede. A lista quase
não muda (o último município novo é de 2013), então ela virou um **arquivo do projeto**, gerado da
API por um script que recusa gravar uma resposta parcial.

O segundo lado do problema é o tamanho. O domínio precisa da lista inteira para conferir; a tela
precisa só das cidades de **um** estado. Se o componente importasse o módulo de municípios, os
140 KB iriam no pacote de toda tela com o formulário. Por isso o componente importa só as 27 UFs, a
página entrega as cidades do estado gravado e uma rota do nosso servidor entrega as do estado novo.
Uma catraca reprova o componente cliente que importar a lista.

---

## 3. Decisões Técnicas

* **Sigla gravada, nome mostrado.** A sigla é a chave do filtro e do `state` que já existia; o
  nome ("Goiás") é apresentação. `parseBrazilState` aceita as formas que alguém digitaria.
* **Código IBGE numa coluna, não no lugar do nome.** O nome oficial continua em `city` (é o que
  todas as telas e a API já leem); o código é o que o filtro compara. Trocar `city` por um código
  obrigaria a mexer em todo leitor.
* **`<datalist>` e não um seletor de 5.570 opções.** O navegador sugere enquanto se digita, o
  campo funciona sem JavaScript, e a garantia é do servidor — o `datalist` é ajuda.
* **A regra mora em `saveEvent` e em `validatePublicProfile`.** São os únicos caminhos de escrita
  de evento e de perfil de instituição; tela, seed e testes passam por eles.
* **Brasil por padrão.** Nenhum formulário escreve o país do evento; sem país gravado, o evento é
  brasileiro. A instituição é sempre brasileira (o produto é para instituições do Brasil).
* **Descartado: corrigir os dados numa migração SQL.** Reconhecer "goiania" exige a lista e a
  normalização do domínio; uma migração cega não relata o que não reconheceu.

---

## 4. ADRs

### ADR-669 — Estado por lista fechada e cidade conferida pelo IBGE, gravando o código

**Contexto.** Cidade e estado eram texto livre. "GO", "Goiás" e "GOIAS" eram valores diferentes; o
filtro da vitrine comparava texto, e a cidade sem acento não achava a com acento.

**Decisão.** O estado é uma das 27 UFs (gravada a sigla). A cidade é conferida contra os municípios
do IBGE daquele estado; grava-se o nome oficial em `city` e o código em `cityIbgeCode` (coluna nova
em `tenants` e `events`). Cidade sem estado, estado fora da lista e cidade de outro estado são
recusados com o motivo. Evento com país diferente de BR fica de fora da regra.

**Justificativa.** O valor errado não pode entrar; corrigir depois é trabalho e perde informação.
O código tira o acento e a caixa da comparação.

**Consequências.** Os formulários mudaram de "UF" para "Estado" (lista). A vitrine filtra pelo
código e, enquanto houver evento sem código, também pelo nome oficial.

### ADR-670 — A lista de municípios é um arquivo do projeto, gerado da API do IBGE

**Contexto.** A API de localidades do IBGE é pública e é a fonte oficial, mas chamar a cada
cadastro amarraria o cadastro à disponibilidade dela, abriria a CSP e faria os testes dependerem da
rede.

**Decisão.** `npm run ibge:municipios` baixa a lista e grava `src/domain/shared/ibge-municipios.json`
(sem data de geração, para o diff mostrar só o que mudou). O script recusa gravar menos de 5.500
municípios ou uma UF desconhecida.

**Justificativa.** A lista muda raramente; atualizar é rodar o script e revisar o diff.

**Consequências.** 140 KB a mais no repositório, lidos só no servidor (ADR-671).

### ADR-671 — A tela recebe as cidades de um estado por vez

**Contexto.** O domínio carrega a lista inteira; o navegador não precisa dela.

**Decisão.** O componente `CityStateFields` importa só as 27 UFs. A página entrega as cidades do
estado gravado; trocar o estado busca `/api/localidades/municipios?uf=` (pública, sem sessão,
`Cache-Control: public, max-age=86400`) e limpa a cidade que não existe no estado novo. Uma catraca
em `catracas-de-codigo.test.ts` reprova componente cliente que importe a lista.

**Justificativa.** Sem JavaScript o formulário já sugere as cidades do estado gravado, e a
conferência do servidor cobre o resto.

**Consequências.** Trocar de estado sem JavaScript não troca a sugestão; a gravação recusa a
cidade errada com o motivo.

### ADR-672 — A correção dos dados antigos relata por padrão e não adivinha

**Contexto.** Linhas gravadas antes da fase podem ter "Goiás", "goiania" ou cidade sem estado.

**Decisão.** `npm run locations:normalize` decide linha a linha com `planLocationFix` (domínio):
corrige o que reconhece, completa o estado quando o nome da cidade existe em **um** estado só, e
relata o resto com o motivo. Por padrão só relata; `-- --aplicar` grava com `updateMany`
condicional aos valores lidos (a linha editada no meio da passada não é sobrescrita).

**Justificativa.** Apagar ou chutar perderia o que a pessoa digitou.

**Consequências.** A passada no banco do piloto é uma decisão de operação (rodar o relatório,
ler, aplicar).

---

## 5. Lições Aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| 14 testes vermelhos em `admin-panel` e `room-lifecycle` (sala, atividade e trilha incluídas) | As fixtures criavam o evento por `saveEvent` com `city: 'Salvador'` e **sem estado**; a regra nova recusa com "Escolha o estado da cidade.", e todo teste que dependia do evento caiu em cascata | As fixtures ganharam `state: 'BA'`. As que gravam direto pelo Prisma não passam pela regra — é o caso que a rotina `locations:normalize` existe para pegar |
| `validatePublicProfile` devolvia 3 erros onde o teste da F71 esperava 4, e um campo a mais no perfil normalizado | Os dois limites de tamanho (cidade 100, estado 50) viraram **uma** conferência do par contra a lista; e o perfil passou a carregar `cityIbgeCode` | Expectativas atualizadas: 3 erros com a mensagem "Escolha um da lista" e `cityIbgeCode` no objeto (Belo Horizonte = 3106200) |
| O teste de componente continuou verde com o código "quebrado" | O `sed` da quebra procurava `'');` e o código tinha `'';` — a quebra nunca entrou, e o verde não provava nada | Refeita com o padrão certo, conferindo o diff antes de rodar; aí o teste ficou vermelho como devia |
| A suíte E2E inteira não chegou a rodar: quatro `TypeError: Module ".../ibge-municipios.json" needs an import attribute of "type: json"` e saída 0 | O Playwright carrega o domínio em ESM nativo pelos helpers do E2E, e o Node exige o atributo no import de JSON; o `tsc`, o Vitest, o `next build` e o spec da fase rodado sozinho antes da mudança não acusaram | `import data from './ibge-municipios.json' with { type: 'json' }`, conferido no `tsc`, no Vitest, no `playwright test --list` (631 testes) e no build das imagens. A saída 0 sem nenhum teste é o sinal: ler o resumo, não o código de saída |
| `tsc` recusou o script do IBGE | `Set<BrazilStateCode>.has(string)`: a sigla que vem da API ainda é `string` | `new Set<string>(...)` e a sigla desconhecida recusada pelo próprio script |
| A conferência de colisões de nome por `npx tsx -e` travou sem saída | — (o processo não terminou; parado) | A conferência foi feita lendo o JSON direto: nenhuma cidade com dois nomes que normalizam igual no mesmo estado |

---

## 6. Evidência de Verificação

```text
$ npm run lint                 → 0 erros, 0 avisos
$ npm run typecheck            → 0 erros
$ npm test
 Test Files  427 passed (427)
      Tests  5995 passed (5995)
$ npm run build                → ✓ Compiled successfully in 77s · ├ ƒ /api/localidades/municipios
$ npm run db:verify            → Contrato íntegro.
$ npm run db:verify:isolation  → 9/9 verificações passaram.
$ npm run db:partitions        → todas as partições do intervalo já existiam
$ docker compose --profile app up -d --build web worker
  eventflow/web    2026-12-07 08:11:21
  eventflow/worker 2026-12-07 08:11:19
$ curl -s -o /dev/null -w '%{http_code}' 'http://localhost:3000/api/localidades/municipios?uf=GO' → 200
$ npm run test:e2e
  1 skipped
  630 passed (15.5m)
$ npm run locations:normalize  (banco de desenvolvimento, só relatório)
  2 eventos a corrigir (código do IBGE a completar), 0 sem solução — NÃO aplicado
$ (Get-Item AGENTS.md).Length  → 64764
```

---

## 7. Comandos Operacionais

```bash
# atualizar a lista de municípios a partir da API do IBGE (revise o diff antes de commitar)
npm run ibge:municipios
# o que mudaria nos dados gravados antes da fase (nada é gravado)
npm run locations:normalize
# aplicar as correções reconhecidas
npm run locations:normalize -- --aplicar
# as cidades de um estado, como a tela recebe
curl "http://localhost:3000/api/localidades/municipios?uf=GO"
```

---

## 8. Dívidas Técnicas e Pontos de Atenção

* **Nenhuma dívida quitada ou declarada.**
* **Atenção — dados do piloto.** A correção dos dados antigos não roda sozinha. No banco de
  desenvolvimento o relatório acha 2 eventos para ganhar o código e nenhum valor não reconhecido;
  no banco do piloto, rodar o relatório e aplicar é um passo de operação.
* **Atenção — país do evento.** Nenhum formulário escreve o país; evento fora do Brasil só existe
  por API ou por dado gravado à mão. Se o piloto tiver evento no exterior, o país precisa de campo.
* **Atenção — atualização da lista.** Município novo só entra quando alguém roda
  `npm run ibge:municipios`.

---

## 9. Checklist de Aceite

- [x] Estado por lista das 27 UFs nos três formulários; o servidor recusa outro valor
- [x] Cidade conferida contra os municípios do IBGE do estado; nome oficial e código gravados
- [x] Evento fora do Brasil com cidade e estado abertos
- [x] Lista gerada da API pública do IBGE para um arquivo do projeto, com piso contra resposta parcial
- [x] O navegador recebe só as cidades de um estado; catraca contra importar a lista no cliente
- [x] Funciona sem JavaScript (sugestões do estado gravado; vitrine por GET)
- [x] Vitrine filtra pelo código, com o nome oficial para quem ainda não tem código
- [x] Correção dos dados antigos: relatório por padrão, aplicação condicional, sem palpite
- [x] Testes: unidade, integração, componente (conferidos quebrando o código) e E2E
- [x] Documentação, índice, capacidades, README e AGENTS.md
