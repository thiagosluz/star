# FASE 182 — Correções P0 antes do piloto

## 1. Sumário Executivo

A análise de UX antes do piloto ([`docs/analise-ux-pre-piloto.md`](analise-ux-pre-piloto.md))
listou **14 itens P0**: o que não pode ir para a frente de uma instituição de verdade. Os P0-1 e
P0-2 saíram na F181. Esta fase entrega os **outros 12**, com todas as sugestões da tabela, em
seis blocos.

| Bloco | P0 | O que estava errado | O que mudou |
|---|---|---|---|
| Fuso horário | 11, 14 | Evento, atividade e janela de inscrição eram lidos no fuso do **servidor**. No contêiner (`TZ=UTC`), "09:00" virava **06:00** na página e no crachá, e a edição da chamada andava +3 h a cada salvamento. A tela de certificados escondia a emissão por erro de hidratação | A hora digitada é a **do evento** (`formZonedDateTime` + `getEventTimeZone`); a edição devolve a hora de parede (`toDatetimeLocalInput(date, tz)`). Formatadores compartilhados usam `PLATFORM_TIME_ZONE`. A suíte roda em UTC, como o contêiner. Uma catraca proíbe formatar data sem fuso (ADR-638/639) |
| Chamada científica sem trilha | 12 | O template prometia trilhas e criava 0. A chamada de artigo ia ao ar sem trilha, e o autor ficava preso sem saber por quê | Publicar chamada científica sem trilha é **recusado** com o motivo. A prontidão vira **bloqueio**. O Simpósio Acadêmico cria a "Trilha geral". O rascunho do autor explica a falta e tira o "Sem trilha" (ADR-641) |
| Portaria | 13, 5 | Check-in aceito **12 dias antes**, com +50 XP. A tela do balcão ficava cortada no celular e com o campo espremido a 800–1100 px | A presença conta a partir das **00:00 da véspera**, no fuso do evento. Antes disso a leitura é recusada com a data de abertura. Larguras corrigidas a 375, 800 e 1100 px (ADR-640) |
| Vitrine | 3, 4, 6 | O topo dizia "inscrições encerradas", o meio dizia "abertas" e cada atividade passada oferecia "Inscrever-se". O FAQ contradizia a tela de inscrição. Não havia campo de descrição da atividade, e **editar apagava a descrição** | Uma regra só (`public-registration-display.ts`) decide o botão, a frase do modelo de inscrição e o bloco "Garanta sua vaga", a partir da mesma janela que o servidor aplica. Atividade aberta mostra "Incluída na inscrição do evento". O campo de descrição entra na criação e na edição (ADR-642) |
| Privacidade | 7, 8 | O revisor cego via o nome do arquivo do autor, também dentro da URL assinada. "Quem organiza" listava 15 pessoas da equipe sem escolha delas | O revisor vê e baixa "Trabalho <protocolo>.pdf" por uma **rota da aplicação** que confere a atribuição a cada clique. Na equipe aparecem só os **líderes** e quem **ligou** "Seu nome na equipe" no próprio perfil (nasce fechado) (ADR-643/644) |
| Ambiente | 9, 10 | 21 "Instituição da caixa XXXX" públicas no diretório; `lvh.me` no rodapé e nos cartões | O E2E cria instituições **fora** da vitrine por padrão, e o arquivo que não limpava agora limpa. O domínio de desenvolvimento some da vitrine (ADR-645). O lixo de teste do banco de desenvolvimento foi **listado** (§8) e só é apagado com o sim |

### Números da fase

| Medida | Antes | Depois |
|---|---|---|
| Vitest (aprovados/total) | 5801/5801 (409 arquivos) | **5845/5845** (412 arquivos) |
| E2E | 622 + 1 skip | **623 + 1 skip** (nenhum vermelho) |
| ADRs | 637 | **645** (ADR-638 … 645) |
| Dívidas abertas | 37 | **38** (**E98** declarada) |
| Migrações | — | **0** (a escolha da equipe mora no JSON `profileAudiences`) |
| Testes novos | — | 30 unitários · 8 de integração · 4 de componente · 1 catraca · 1 E2E novo · 16 arquivos do E2E ajustados (fixtures e 2 linhas de base) |

---

## 2. O Problema Mais Difícil da Fase

**O fuso só aparece onde ninguém testava.** A máquina de quem desenvolve está em UTC−3; o
contêiner, em UTC. `new Date("2026-12-18T09:00")` lê o texto no fuso do **processo**. Na máquina
de desenvolvimento, isso coincide com o fuso do evento e tudo parece certo. Em produção, cada
horário fica 3 h errado. E o defeito não era um: eram três caminhos.

1. **A escrita.** `saveEvent` e `saveActivity` faziam `new Date(texto)`. A clonagem de evento
   tinha um `parseDateTimeInput` próprio, com o mesmo erro.
2. **A volta para a edição.** `toDatetimeLocalInput(date)` formatava no fuso do processo. A
   chamada de trabalhos **já gravava certo** (`zonedWallTimeToInstant`), mas reabria a tela com
   a hora errada. Cada salvamento somava +3 h.
3. **A leitura.** Vinte e oito pontos de exibição usavam `toLocale*String('pt-BR', {...})` sem
   `timeZone`, e saíam em UTC no servidor e em UTC−3 no navegador. Era isso que quebrava a
   hidratação da tela de certificados (P0-14) e deixava a emissão escondida.

A correção não pode ser "pôr `TZ=America/Sao_Paulo` no contêiner". O evento tem fuso próprio
(Manaus, Fernando de Noronha, um evento online em Lisboa), e o processo continuaria sendo a
fonte da verdade. A decisão foi:

* o **evento** diz o fuso de tudo que é digitado nele;
* o que não tem evento usa o fuso da instituição e, por último, `America/Bahia`, que é o padrão
  do schema;
* a **suíte de testes roda em UTC**, como o contêiner. Foi isso que fez o defeito aparecer em
  teste, e não no primeiro dia do piloto.

---

## 3. Decisões Técnicas

* **Hora de parede → instante no fuso do evento** (`formZonedDateTime`), em vez de
  `new Date(texto)`. A função recusa texto que não é data com o motivo, em vez de gravar
  `Invalid Date`. `formDate`, que escondia a escolha do fuso, saiu.
* **`toDatetimeLocalInput(date, timeZone)` com o fuso obrigatório.** Um parâmetro opcional
  continuaria aceitando a chamada antiga sem fuso, e o defeito voltaria em silêncio.
* **`PLATFORM_TIME_ZONE` como padrão dos formatadores compartilhados**, não `undefined`.
  Descartada a alternativa de exigir fuso em todo formatador: são centenas de chamadas, e a
  maioria mostra datas que não pertencem a evento nenhum (auditoria, exportação). A catraca
  cobre as chamadas soltas, que eram onde o erro morava.
* **Hidratação do indicador "online"**: o Node 21+ tem um `navigator` global sem `onLine`, e o
  servidor desenhava "offline". O indicador passou a usar `useSyncExternalStore`, com o servidor
  respondendo "online". O `<Suspense>` da tela de certificados saiu: sem o script de revelação,
  o conteúdo transmitido fica escondido (a regra da ADR-622).
* **Janela da portaria a partir da véspera, sem fim.** Descartadas "algumas horas antes" (não
  cobre o teste de balcão feito no dia anterior) e "pedir confirmação" (no balcão, de pé, a
  confirmação vira clique automático). O fim fica aberto porque a presença registrada depois,
  por correção, é legítima.
* **A vitrine usa a regra do servidor** (`evaluateRegistrationWindow`). Não há uma segunda
  régua "de exibição": o botão só existe quando a inscrição seria aceita.
* **O download do revisor é uma rota, não uma URL assinada.** A chave do objeto no bucket
  contém o nome que o autor deu ao arquivo. Trocar só o `Content-Disposition` deixaria o nome na
  barra de endereço. Renomear objetos já gravados seria uma migração de storage sem ganho, porque
  a rota resolve isso para todos os arquivos.
* **"Quem organiza" é opt-in por pessoa, mais os líderes.** A escolha fica no perfil público da
  pessoa (`eventTeams`, nasce `PRIVATE`), e não no bloco do organizador. Ela vale para todos os
  eventos, e quem trabalha na logística não precisa se esconder evento a evento. O líder aparece
  sempre, porque é o papel público que a organização marcou.
* **E2E fora da vitrine por padrão.** A coluna `tenants.isPublic` nasce `true` no banco. O
  helper `createTenant` agora passa `false`, e só o cenário que mede o diretório pede `true`.

---

## 4. ADRs

### ADR-638 — A hora digitada é a do evento, e nenhuma data é formatada no fuso do processo

**Contexto.** Os formulários liam `datetime-local` no fuso do servidor (UTC no contêiner). Os
horários ficavam 3 h errados em produção e certos em desenvolvimento.

**Decisão.** Evento, atividade, janela de inscrição, clonagem e chamada convertem a hora de
parede com `formZonedDateTime(texto, fuso do evento)` e devolvem a edição com
`toDatetimeLocalInput(date, fuso)`. O fuso do evento é validado ao salvar
(`isValidTimeZone`). Os formatadores compartilhados assumem `PLATFORM_TIME_ZONE` quando a
chamada não diz o fuso. O Vitest roda com `TZ=UTC`. Uma catraca reprova
`toLocaleDateString`/`toLocaleTimeString`, e `toLocaleString` com opção de data, sem `timeZone`.

**Justificativa.** O fuso é dado do evento. Fazer o processo coincidir com ele só esconde o
defeito até o primeiro evento em outro fuso.

**Consequências.** Os dados gravados antes desta fase **não** foram migrados (dívida **E98**).
`toLocaleString(date)` sem opções não é pego pela catraca: sem opção de data, a varredura não
distingue data de número.

### ADR-639 — A tela que emite certificados não depende de `<Suspense>`, e o "online" do balcão hidrata igual

**Contexto.** No primeiro carregamento, "Simular e emitir" e "Emissão em lote" ficavam num
bloco transmitido que nunca era revelado (erro de hidratação #418). O indicador do balcão
dizia "offline" no servidor.

**Decisão.** A seção de emissão é desenhada direto, sem `<Suspense>`. O indicador usa
`useSyncExternalStore`, com o servidor respondendo `true`.

**Consequências.** A tela espera a consulta inteira antes do primeiro byte (medido: imperceptível
no volume do piloto). Outras telas ainda usam `<Suspense>` (§8).

### ADR-640 — A portaria só conta presença a partir da véspera do evento

**Contexto.** O check-in foi aceito 12 dias antes, com XP. O teste de balcão vira presença real.

**Decisão.** `canRecordEventAttendance` abre às 00:00 locais do dia anterior ao início
(`EVENT_ATTENDANCE_EARLY_DAYS = 1`), no fuso do evento, e não fecha. O check-in, o crachá e o
autoatendimento recusam antes disso com `WINDOW_NOT_OPEN` e a data de abertura.

**Consequências.** O ensaio do balcão na véspera funciona. Ensaios mais antigos não gravam
nada, por desenho.

### ADR-641 — Chamada científica não vai ao ar sem trilha

**Contexto.** Artigo e pôster exigem trilha no envio. Sem trilha cadastrada, o autor via o envio
desabilitado sem explicação.

**Decisão.** `setCallPublished` recusa (`TRACK_REQUIRED`) publicar uma chamada `PAPER`/`POSTER`
num evento sem trilha. A prontidão marca `chamada-sem-trilha` como **bloqueio**, sem depender de
haver atividade. O template Simpósio Acadêmico cria a "Trilha geral" quando o evento recebe
trabalhos e a pessoa tem `track:manage`. O rascunho do autor explica a falta e não oferece
"Sem trilha" quando a trilha é obrigatória.

**Consequências.** Quem já tinha chamada científica publicada sem trilha vê o bloqueio no painel.
A chamada continua no ar.

### ADR-642 — Tudo o que a vitrine diz sobre inscrição sai de uma regra, a mesma do servidor

**Contexto.** Topo, bloco do meio e botões das atividades se contradiziam, e a atividade aberta
oferecia uma inscrição que o servidor recusa.

**Decisão.** `publicActivityAction` (`register` / `included` / `closed` com o motivo),
`programRegistrationSentence` e `publicEventRegistrationState`, todas sobre
`evaluateRegistrationWindow` e com o mesmo `now` para a página inteira. Com as inscrições
fechadas, o bloco "Garanta sua vaga" troca o título do organizador pelo motivo.

**Consequências.** O texto que o organizador escreveu para a fase aberta não aparece com as
inscrições fechadas. O FAQ continua sendo texto livre do organizador, e o do seed foi corrigido.

### ADR-643 — O revisor cego recebe "Trabalho <protocolo>", por uma rota que confere a atribuição

**Contexto.** O nome do arquivo identificava os autores, e a chave do objeto (dentro da URL
assinada) também.

**Decisão.** `reviewerFacingFileName` devolve `Trabalho <protocolo>.<ext>` na revisão cega.
`GET /api/t/<slug>/revisoes/<submissionId>/arquivos/<fileId>` exige sessão, atribuição viva e
os portões de sempre (inspeção, revisão cega). A rota transmite os bytes com o nome neutro e
`Cache-Control: private, no-store`. Sem atribuição, a resposta é 404, igual a "não existe".

**Consequências.** Fora da revisão cega o revisor vê o nome original. `getFileDownloadUrl`
continua servindo autores e comitê.

### ADR-644 — "Quem organiza" mostra os líderes e quem escolheu aparecer

**Contexto.** O bloco listava a equipe inteira pelo nome, sem escolha individual.

**Decisão.** Campo novo `eventTeams` no perfil público, `PRIVATE` por padrão. O bloco mostra o
líder de equipe sempre e os demais só com `eventTeams: 'PUBLIC'`. O filtro fica em
`buildPublicTeam`, a fonte única da vitrine da equipe.

**Consequências.** Sem migração: a escolha mora no JSON `profileAudiences`. Uma equipe sem
líder e sem opt-in faz o bloco sumir.

### ADR-645 — A vitrine só mostra domínio de verdade

**Contexto.** O rodapé e o diretório mostravam `instituicao.lvh.me`.

**Decisão.** `publicShowcaseDomain(ROOT_DOMAIN)` devolve `null` para domínios de desenvolvimento
(lvh.me, localhost, `.localhost`, `.test`, `.local`, IP), e a vitrine não mostra endereço.

**Consequências.** Em desenvolvimento o diretório não mostra subdomínio. O E2E agora prende essa
ausência.

---

## 5. Lições Aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| "09:00" aparecia 06:00 na página e no crachá, e 09:00 em "Minhas inscrições" | `new Date(texto)` no fuso do processo (UTC no contêiner), e formatadores sem `timeZone` dos dois lados | ADR-638; a suíte passou a rodar em UTC |
| A chamada de trabalhos andava +3 h a cada salvamento | A escrita já usava o fuso do evento, mas a edição reabria com `toDatetimeLocalInput(date)` no fuso do processo | `toDatetimeLocalInput(date, timeZone)` com o fuso obrigatório |
| Erro de hidratação no balcão só com o servidor em UTC (porta 3001, `TZ=UTC`) | O Node 21+ tem `navigator` global sem `onLine`: o servidor desenhava "offline" | `useSyncExternalStore` com o servidor respondendo `true` |
| Ao acrescentar o campo de descrição, a edição da atividade se mostrou **destrutiva** | A action grava `description: null` quando o campo não chega, e o formulário de edição não tinha o campo | O campo entra na edição com o valor gravado; teto de 2.000 caracteres |
| Trocar o `Content-Disposition` não bastava para a revisão cega | A chave do objeto (`.../blind_pdf/v1/Relato-Silva-e-Souza.pdf`) vai inteira na URL assinada | Download por rota da aplicação (ADR-643) |
| 21 "Instituição da caixa XXXX" públicas no diretório | `caixa-de-mensagens.spec.ts` não chamava `cleanupRun`, e `isPublic` nasce `true` | `afterAll(cleanupRun)` no arquivo e `isPublic: false` por padrão no helper |
| `tsc` acusou `AdminEventRow.timezone` opcional depois da troca de `toLocalInput` | O tipo deixava a tela passar `undefined` como fuso, que é exatamente o defeito | O campo virou obrigatório |
| `f90` (unitário) quebrou depois da mudança na página de novo evento | O mock do `catalog-service` não tinha `getEventTimeZone` | Mock acrescentado |
| 21 testes do Vitest em 12 arquivos vermelhos na primeira rodada completa | Eram as próprias regras novas: fixtures que publicavam chamada científica sem trilha, credenciavam semanas antes do evento ou esperavam ver na equipe quem não escolheu aparecer | Cada fixture passou a montar o cenário que a regra agora exige (trilha antes de publicar, `now` na janela da portaria, `eventTeams: 'PUBLIC'`), sem afrouxar a regra |
| 16 vermelhos no E2E completo | As mesmas três regras nas fixtures do navegador (chamada sem trilha, evento daqui a 30 dias com credenciamento hoje, equipe sem escolha) e o rodapé da raiz 9 px mais baixo sem a linha do `lvh.me` | Fixtures ajustadas como no Vitest (evento começando em 12 h, trilha criada antes de publicar, `eventTeams: 'PUBLIC'`); as duas linhas de base do rodapé foram conferidas a olho e regravadas — só elas |
| `f115`: a fila manual continuou em "Portaria" depois de o monitor trocar para a atividade (só na suíte cheia; isolado passava) | O monitor anuncia o contexto por evento de janela, e o evento só alcança quem já está ouvindo: sob carga a fila hidratava depois do anúncio e o perdia — o cartão mostrava um lugar e o clique gravava em outro | O monitor guarda o último contexto anunciado e a fila o lê ao assinar; sair do balcão esquece o contexto |

---

## 6. Evidência de Verificação

```text
$ npm run lint                → 0 erros, 0 warnings
$ npm run typecheck           → 0 erros
$ npm test
 Test Files  412 passed (412)
      Tests  5845 passed (5845)
$ npm run build
✓ Compiled successfully
├ ƒ /api/t/[tenantSlug]/revisoes/[submissionId]/arquivos/[fileId]
$ npm run db:verify           → Contrato íntegro.
$ npm run db:verify:isolation → 9/9 verificações passaram.
$ npm run db:partitions       → · todas as partições do intervalo já existiam
$ docker compose --profile app up -d --build web worker   (imagem eventflow/web: 6 seconds ago)
$ curl /api/t/x/revisoes/<uuid>/arquivos/<uuid>          → 401 (a rota nova existe e exige sessão)
$ npm run test:e2e
  1 skipped
  623 passed (12.3m)

Primeira rodada completa do E2E (antes das correções das fixtures): 16 failed · 559 passed ·
48 did not run. Segunda: 623 passed. Terceira, depois de mover o canal do balcão para um
módulo próprio: 623 passed (12.3m).
```

---

## 7. Comandos Operacionais

```bash
# conferir um horário gravado no fuso do evento
psql "$DATABASE_URL" -c "SELECT title, timezone, \"startsAt\" AT TIME ZONE timezone AS parede FROM events ORDER BY \"startsAt\" DESC LIMIT 10"
# o download do revisor (com sessão de quem tem a atribuição)
curl -I -b cookies.txt http://localhost:3000/api/t/<slug>/revisoes/<submissionId>/arquivos/<fileId>
```

---

## 8. Dívidas Técnicas e Pontos de Atenção

* **E98 (declarada).** Horários gravados antes da F182 não foram migrados. Não há como saber, linha a
  linha, em que máquina cada um foi digitado. Quem cadastrou evento no contêiner precisa
  conferir e salvar de novo.
* **Atenção — `<Suspense>` restante.** Comitê, credenciamento, participantes e
  `/superadmin/metricas` ainda transmitem conteúdo dentro de `<Suspense>`. Com erro de
  hidratação, o conteúdo fica escondido, como aconteceu na tela de certificados. Hoje elas
  hidratam limpo, mas a regra da ADR-622 vale para elas.
* **Atenção — "Minhas inscrições"** ainda conta a palestra incluída como inscrição e oferece
  "Cancelar" nela (P1 da análise, fora do P0).
* **Lixo de teste no banco de desenvolvimento (P0-9), listado e não apagado:**
  - as 21 instituições `caixa-*` ("Instituição da caixa XXXX");
  - a submissão `2026-XX9L` "testes teste" (ufba-demo);
  - o palestrante "TESTE" (ufba-demo);
  - o evento "Simpósio do Piloto 2026" (ufba-demo), criado no teste de ponta a ponta.

  "Palestrante de Teste" é do `db:seed:dev` e fica. Nada foi apagado sem confirmação.

---

## 9. Checklist de Aceite

- [x] P0-3 — botões e bloco de inscrição leem a situação real; atividade passada "Encerrada", sem botão
- [x] P0-4 — frase única do modelo de inscrição; atividade aberta "Incluída na inscrição do evento"; FAQ do seed coerente
- [x] P0-5 — credenciamento e crachás sem corte a 375 px; código do balcão legível a 800 e 1100 px
- [x] P0-6 — descrição da atividade na criação e na edição (e a edição não apaga mais)
- [x] P0-7 — revisor cego vê e baixa "Trabalho <protocolo>.pdf", sem o nome na URL
- [x] P0-8 — "Quem organiza" opt-in por pessoa, mais os líderes
- [x] P0-9 — E2E não deixam instituições públicas; lixo listado para confirmação
- [x] P0-10 — `lvh.me` fora da vitrine
- [x] P0-11 — horários no fuso do evento em escrita, edição e exibição; suíte em UTC; catraca
- [x] P0-12 — chamada científica sem trilha recusada, prontidão em bloqueio, trilha no template, aviso ao autor
- [x] P0-13 — check-in só a partir da véspera, com o motivo
- [x] P0-14 — emissão de certificados visível no primeiro carregamento
- [x] Bateria de verificação (§6)
