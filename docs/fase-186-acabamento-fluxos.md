# FASE 186 — Acabamento dos fluxos que escrevem (Bloco A)

## 1. Sumário Executivo

Esta fase entrega o **Bloco A** do acabamento pós-análise ([`docs/analise-ux-pre-piloto.md`](analise-ux-pre-piloto.md)),
corrigindo os 12 atritos miúdos encontrados na passada de ponta a ponta pelos fluxos que criam,
editam e registram fatos no painel e na operação do evento. Os ajustes de largura em telas médias
e de texto/modelo de certificado ficam reservados para a fase seguinte (Bloco B).

| Item | O que estava errado | O que mudou |
|---|---|---|
| Criar evento | Após "Criar evento", a tela continuava no formulário de criação | `saveEventAction` redireciona por padrão para `/administracao/eventos/<id>?criado=1…` via tokens estruturados (`buildEventCreatedQuery` / `parseEventCreatedNotice`), exibindo `event-created-notice` na raiz do evento (`ADR-666`) |
| Criar atividade | Após "Criar atividade", a tela ficava no formulário; não havia atalho de criação em lote | Botão principal redireciona para `/programacao?criada=1`; botão secundário **"Salvar e adicionar outra"** mantém na rota e dispara `reset` nativo no formulário, limpando `ActivityCreateFields` sem desmontar o DOM (`ADR-666`) |
| Evento no ar 4/4 | Quando `BEFORE` atingia 4/4 passos, o guia sumia sem marco de lançamento | `showsEventLiveBanner` ativa o banner **"Seu evento está no ar"** (`event-live-banner`) com o link público e `<CopyButton>` assim que `BEFORE` atinge `4/4` (`ADR-667`) |
| Fuso no aviso de publicação | Aviso após salvar agendamento mostrava `(horário em America/Bahia.)` | `landing-actions.ts` passa a usar `timeZoneShortLabel(timeZone)` (`horário de Salvador (UTC−3)`) |
| Trilha de avaliação | O formulário pedia **"Identificador"** antes de **"Nome"** | `TrackIdentityFields` coloca **Nome** antes de **Identificador**, derivando o slug por `slugifyTitle` na criação sem sobrescrever edição manual |
| Feedback único no `AdminForm` | Após salvar, exibia alerta fixo e toast flutuante simultaneamente | Removido o toast duplicado (`-toast`), mantendo a faixa única `${testId}-feedback` |
| Chamadas · Estado vazio | Estado vazio falava da "janela antiga de submissão do evento" | Removido o trecho legado de `/chamadas` quando não há chamadas |
| Título de abas no fluxo acadêmico | `/submissoes/[id]`, `/revisoes/[id]` e `/comite/[id]` exibiam só `"Koveno"` na aba | Cada página exporta `metadata: Metadata` próprio (`Submissão`, `Parecer`, `Análise da submissão`) sem expor nomes/títulos em revisão cega (`ADR-668`) |
| Notas e tipologia | Notas como `80.0` usavam ponto; `HACKATHON` aparecia como "Hackathon" numa tela e "Maratona" noutra | `formatScorePtBr` aplica vírgula decimal em todo o fluxo de parecer/comitê; `ACTIVITY_TYPE_OPTIONS` em `activity-rules.ts` vira fonte única com **`Maratona`** (`ADR-668`) |
| Balcão · Presença e saída | Contador dizia "Inscrições elegíveis" (misturando inscrições e pessoas); saída logo após entrada dizia "presença insuficiente" sem contexto | `getCheckinDeskSummary` devolve `eligibleParticipants` (distintos por `userId`) para `Participantes elegíveis` e `attendance-actions.ts` informa os minutos acumulados e a regra de 75% |
| Certificados em lote | Botão dizia "Revalidar Autores" sem explicar o efeito | Rótulo passa para **`Verificar novos <papel> (N)`** com nota explicativa (`role-cert-recheck-hint-*`) em `RoleCertificatesBatchPanel` |
| Portal do palestrante | Havia dois itens chamados **"Meu perfil público"** no menu/tela do palestrante | `SPEAKER_PORTAL_TAB_LABELS.perfil` e o título em `/palestrante` passam a se chamar **`Ficha de palestrante`** |

### Números da fase

| Medida | Antes | Depois |
|---|---|---|
| Vitest (aprovados/total) | 5958/5958 (422 arquivos) | **5967/5967** (424 arquivos) |
| E2E (Playwright) | 626 + 1 skip | **628 + 1 skip** |
| ADRs | 665 | **668** (ADR-666 … 668) |
| Dívidas abertas | 38 | **38** (nenhuma quitada nem declarada) |
| Migrações | — | **0** |
| Páginas novas | — | **0** |
| Testes novos | — | 5 unitários (`f186-fluxos-acabamento.test.ts`) + 4 de componente (`f186-fluxos-acabamento.test.tsx`) + 2 E2E (`f186-fluxos-acabamento.spec.ts`) |

---

## 2. O Problema Mais Difícil da Fase

**Resetar formulários controlados em React 19 sem quebrar referências vivas no DOM nem vazar estado da URL.**
Ao implementar **"Salvar e adicionar outra"** na criação de atividades, a abordagem inicial
usou uma chave `key={resetGeneration}` em torno dos filhos dentro de `AdminForm` para forçar a
remontagem dos campos controlados após `{ ok: true }`. Nos testes de comportamento
(`tests/unit/f109-fechamento-ux-react19-e-app-router.test.ts`), que guardam uma referência direta ao `<input>` antes
do envio e verificam o foco/valor preservado após a resposta, desmontar a árvore destruía o
nó mantido pelo chamador.

A solução manteve o wrapper DOM estável no `AdminForm` (apenas desarmando `useUnsavedChanges`
durante a transição pendente e passando explicitamente o `submitter` ao `FormData`) e passou a
ouvir o evento nativo `'reset'` do `<form>` ancestral em `ActivityCreateFields`. Quando o
usuário clica em **"Salvar e adicionar outra"** (`afterSave=stay`), os estados controlados
(`title`, `slug`, `slugTouched`, `modality`, `startsAt`, `endsAt`, `workload`, `workloadTouched`)
voltam ao padrão mantendo os mesmos nós no DOM e respeitando integralmente o contrato No-JS
nativo do HTML.

Em paralelo, no redirecionamento pós-criação de evento (`afterSave=redirect`), passar
mensagem livre em query string criaria vetor de spoofing de texto na URL. A troca foi
serializar apenas códigos estruturados (`criado`, `tpl`, `blocos`, `cert`, `trilha`, `mod`,
`skip`, `fail`) via `buildEventCreatedQuery` e reconstruir a frase segura no servidor via
`parseEventCreatedNotice`.

---

## 3. Decisões Técnicas

* **Redirecionamento controlado por `submitter` em `AdminForm`.** `saveEventAction` e
  `saveActivityAction` só chamam `redirect(...)` quando `result.created && formData.get('afterSave') === 'redirect'`.
  Edições e fluxos com `stay` continuam devolvendo `{ ok: true, message }` sem redirecionar.
* **Tokens estruturados na query pós-criação (`buildEventCreatedQuery` / `parseEventCreatedNotice`).**
  *Descartado:* gravar mensagem em flash cookie ou refletir parâmetro `msg=` da URL. Os tokens
  tipados sobrevivem a SSR/cache sem cookie extra e ignoram valores desconhecidos com segurança.
* **Fonte única para tipos de atividade (`ACTIVITY_TYPE_OPTIONS`).** As telas de criação e edição
  em `/programacao` abandonam listas locais e lêem diretamente de `ACTIVITY_TYPE_OPTIONS`,
  derivada de `ACTIVITY_TYPES` e `ACTIVITY_TYPE_LABELS` (`HACKATHON: 'Maratona'`).
* **Formatação decimal consistente com `formatScorePtBr`.** `Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })`
  substitui `.toFixed(1)` na fila do comitê, no parecer, nas chamadas e nas ações de avaliação.
* **Contagem de pessoas distintas no balcão (`eligibleParticipants`).** `getCheckinDeskSummary`
  conta `userId`s distintos em `registrations` confirmadas/isencionalmente elegíveis, separando
  no texto quando um participante tem múltiplas inscrições em atividades.

---

## 4. ADRs

### ADR-666 — Redirecionamento pós-criação via `submitter`, reset nativo sem remontagem e aviso por tokens estruturados

**Contexto.** Criar evento ou atividade deixava o usuário no mesmo formulário, e `AdminForm`
mostrava toast flutuante e alerta inline ao mesmo tempo. Além disso, `"Salvar e adicionar outra"`
exigia limpar campos controlados sem quebrar testes/acessibilidade com remontagem de nós.

**Decisão.** Adicionar `submitName`/`submitValue`/`secondarySubmit` ao `AdminForm` repassando o
`submitter` ao `FormData`; redirecionar apenas na criação com `afterSave === 'redirect'`;
limpar `ActivityCreateFields` ouvindo o evento `'reset'` nativo no formulário sem alterar `key`;
remover o toast duplicado (`-toast`); e codificar o resumo da criação do evento via tokens
fechados (`buildEventCreatedQuery` / `parseEventCreatedNotice`).

**Justificativa.** Preserva progresso progressivo sem JS (o `<button name="afterSave" value="...">`
nativo já submete o valor escolhido), mantém nós estáveis no DOM e evita reflexão de texto livre
da query string.

**Consequências.** `AdminForm` exibe um feedback único (`${testId}-feedback`). Os fluxos de E2E e
componentes que antes esperavam `-toast` em `AdminForm` passaram a verificar o feedback inline ou
o redirecionamento para a rota destino.

---

### ADR-667 — Marco `"Seu evento está no ar"` ao concluir `4/4` no momento `BEFORE`

**Contexto.** O guia "Coloque seu evento no ar em 4 passos" sumia assim que os quatro passos
estavam completos (`showsLaunchPath('BEFORE', { completed: 4, total: 4 }) === false`), sem dar
confirmação visual nem o link compartilhável ao organizador.

**Decisão.** Manter `showsLaunchPath` inalterada e criar `showsEventLiveBanner(moment, path)`
(`moment === 'BEFORE' && path.total > 0 && path.completed >= path.total`), renderizando o
banner `event-live-banner` com o endereço público e `<CopyButton label="Copiar endereço" />` na
raiz do evento.

**Justificativa.** Separa claramente os estados "falta concluir" (checklist) e "pronto para
divulgar" (banner com ação de cópia), sem interferir em eventos já em andamento (`DURING`) ou
encerrados (`AFTER`).

**Consequências.** Organizadores com `BEFORE` e `4/4` passam a ver o banner com cópia em 1 clique
do link público do evento.

---

### ADR-668 — Padronização de rótulos operacionais, notas em pt-BR e títulos de aba no fluxo acadêmico

**Contexto.** `HACKATHON` aparecia como "Hackathon" na criação e "Maratona" na listagem; notas
saíam com ponto (`80.0`); abas de submissão/parecer/comitê só exibiam `"Koveno"`; e o balcão
misturava inscrições com pessoas únicas no cabeçalho.

**Decisão.** Exportar `ACTIVITY_TYPE_OPTIONS` diretamente de `activity-rules.ts` com `Maratona`;
adotar `formatScorePtBr` no domínio de revisão; exportar `metadata` estático (`'Submissão'`,
`'Parecer'`, `'Análise da submissão'`) nas rotas acadêmicas sem vazar dados do autor sob revisão
cega; usar `eligibleParticipants` em `getCheckinDeskSummary`; renomear `Revalidar` para
`Verificar novos <papel> (N)` e `SPEAKER_PORTAL_TAB_LABELS.perfil` para `Ficha de palestrante`.

**Justificativa.** Mantém uma única fonte de verdade no domínio para rótulos e números, corrige
títulos de aba sem violar sigilo cego e evita confusão operacional no credenciamento e na
certificação em lote.

**Consequências.** `f140` e testes/specs que verificavam `"82.5 / 100"` ou strings legadas foram
alinhados ao padrão pt-BR e à contagem distinta de participantes.

---

## 5. Lições Aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| `tests/unit/f109-fechamento-ux-react19-e-app-router.test.ts` falhou logo após implementar `"Salvar e adicionar outra"` | `key={resetGeneration}` dentro do `AdminForm` desmontava os `<input>` controlados após salvar, invalidando a referência DOM mantida no teste | Mantido o DOM estável em `AdminForm`; `ActivityCreateFields` passa a ouvir o evento `'reset'` nativo no `<form>` |
| `tests/unit/f140-ux-avaliador-parecer-e-artefatos.test.ts` quebrou após adotar `formatScorePtBr` | O teste esperava literalmente `'82.5 / 100'` com ponto decimal | Atualizada a asserção de `f140` para `'82,5 / 100'` em pt-BR |
| `f114`, `f115`, `f116` quebraram no balcão E2E | Os specs buscavam `"Inscrições elegíveis"` e `checkin-queue` global durante a transição React 19 sem escopo de `<section>` | Specs atualizados para `Participantes elegíveis` e escopados à `<section>` ativa |
| `f90`, `media-and-window`, `platform-journey` falharam no E2E | Os specs clicavam em link genérico `'Eventos'` (colidindo sidebar e breadcrumb), esperavam feedback na página `/novo` após o novo redirect ou texto literal `(America/Bahia)` | Specs alinhados ao novo redirect pós-criação, `timeZoneShortLabel` e seletores sem ambiguidade |
| Toast duplicado ainda aparecia em specs da F97 (missões) | `AdminForm` exibia `-toast` além de `${testId}-feedback` | Removido `-toast` de `AdminForm` e alinhados os specs de missão em `f97` ao feedback único |

---

## 6. Evidência de Verificação

```text
$ npm run lint
> eslint .                                   (0 erros, 0 avisos)
$ npm run typecheck
> tsc --noEmit                               (0 erros)
$ npm test
 Test Files  424 passed (424)
      Tests  5967 passed (5967)
$ npm run build
 ✓ Compiled successfully in 6.8s             (páginas estáticas: 18/18)
$ npm run db:verify
  Contrato íntegro.
$ npm run db:verify:isolation
  9/9 verificações passaram.
$ npm run db:partitions
  · todas as partições do intervalo já existiam
$ docker compose --profile app up -d --build web worker
  eventflow/web:local & eventflow/worker:local reconstruídos e iniciados
$ npm run test:e2e
  1 skipped
  628 passed (13.3m)
```

---

## 7. Comandos Operacionais

```bash
# rodar a suíte focada desta fase (domínio, componentes e fluxo E2E)
npx vitest run tests/unit/f186-fluxos-acabamento.test.ts tests/componentes/f186-fluxos-acabamento.test.tsx
npx playwright test tests/e2e/f186-fluxos-acabamento.spec.ts
```

---

## 8. Dívidas Técnicas e Pontos de Atenção

* **Nenhuma dívida técnica foi quitada ou declarada nesta fase** (permanecem **38** dívidas abertas).
* **Fora de escopo (reservado para a fase seguinte — Bloco B):** ajustes responsivos em larguras
  de celular / `800–1024 px` (Panorama, Financeiro, Página da instituição, filtros do comitê,
  banner de cookies e botões de tema) e revisão de texto/modelo dos certificados (título do
  trabalho, coautores, intervalo de datas e eventos futuros).

---

## 9. Checklist de Aceite

- [x] Redirecionamento pós-criação de evento com aviso seguro por tokens estruturados (`buildEventCreatedQuery` / `parseEventCreatedNotice`)
- [x] Redirecionamento pós-criação de atividade com botão secundário **"Salvar e adicionar outra"** e reset controlado sem desmontar o DOM
- [x] Banner **"Seu evento está no ar"** (`showsEventLiveBanner`) em `BEFORE` com `4/4` passos
- [x] Fuso humano (`timeZoneShortLabel`) no aviso de publicação da página
- [x] `TrackIdentityFields` com **Nome** antes de **Identificador**
- [x] Feedback único no `AdminForm` (sem toast flutuante duplicado)
- [x] Chamadas sem menção à janela antiga no estado vazio
- [x] `metadata` próprio nas rotas `/submissoes/[id]`, `/revisoes/[id]` e `/comite/[id]` sem vazar revisão cega
- [x] `formatScorePtBr` em todo o fluxo de parecer/comitê e fonte única `ACTIVITY_TYPE_OPTIONS` com `Maratona`
- [x] `Participantes elegíveis` distintos no balcão e mensagem explicativa de saída sem bônus (< 75%)
- [x] Rótulo `Verificar novos <papel>` em lote de certificados e `Ficha de palestrante` no portal do palestrante
- [x] Bateria completa de verificação (lint, typecheck, Vitest, build, DB, Docker e Playwright E2E) executada e aprovada
