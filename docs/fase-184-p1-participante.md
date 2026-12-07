# FASE 184 — P1 do participante, da equipe e do convidado

## 1. Sumário Executivo

A análise de UX antes do piloto ([`docs/analise-ux-pre-piloto.md`](analise-ux-pre-piloto.md))
dividiu os itens **P1** em três fases por quem usa a tela. A F183 cuidou do organizador. Esta
fase cuida do **participante**, da **equipe de credenciamento**, de quem foi **convidado**, de
quem foi **suspenso** e de quem tem **mais de uma instituição**. A F185 fica com público,
palestrante, patrocinador e revisor.

| Item | O que estava errado | O que mudou |
|---|---|---|
| P1 · Painel | O painel mostrava atalhos e o nível, mas não respondia "o que eu faço agora?" | No topo, **"Seu próximo compromisso"** (ou "Acontecendo agora"): a atividade, quando e onde, no fuso do evento, com link para a agenda. Logo abaixo, **"Certificado pronto"** quando há um emitido nos últimos 30 dias. Nenhuma consulta nova: a leitura de inscrições ganhou campos (ADR-653) |
| P2 · "Eventos" no menu | Levava ao site público, sem o menu lateral e com outro cabeçalho. Parecia que a pessoa tinha saído da conta | Rota nova **`/t/<slug>/explorar`**, dentro do painel, com a mesma lista e a mesma consulta da vitrine. A paginação fica dentro da conta (ADR-655) |
| P3 · Certificados | A tela pedia para o participante **emitir**: 30 eventos da casa × sete tipos, e a recusa só vinha depois do clique | A lista de documentos vem **primeiro**. O pedido fica recolhido em "Falta algum? Emitir outro certificado" quando já há documento pronto. O formulário oferece **só** os eventos com vínculo da pessoa e os tipos que a emissão aceitaria, pela mesma régua (`listRequestableCertificates`, ADR-656) |
| P4 · Pesquisa | "Como foi o evento?" aparecia para quem tinha 0 inscrições | A pesquisa só aparece para evento com inscrição confirmada ou com certificado |
| P5 · Nível | "Nível 4 · Iniciante": subir três vezes não mudava o nome | 1 Iniciante, 2–3 **Aprendiz**, 4 **Entusiasta**, 5 Explorador. Os degraus de cima continuam |
| P6 · Conquistas | 502 px de largura a 375 px (a página rolava de lado) | A grade usa `minmax(0,1fr)` e os itens `min-w-0`; a linha da missão quebra. **502 → 375 px** |
| P7 · Atividade na vitrine | Quatro ações lado a lado: inscrever-se, marcar na agenda, Google e `.ics` | Google e `.ics` ficam num menu **"⋯ Calendário"** (`<details>`, abre sem JavaScript). A inscrição é o único botão principal (ADR-657) |
| P8 · Fuso | "Horários em America/Bahia" | **"Horário de Salvador (UTC−3)"**, na vitrine, na faixa "acontecendo agora" e na página da instituição (`timeZoneShortLabel`) |
| P9 · Minhas inscrições | "2 inscrições" para um evento e a palestra incluída, e **"Cancelar"** na palestra que a pessoa nunca pediu | A palestra incluída sai do total ("+ 1 atividade incluída pelo evento") e não tem "Cancelar": a linha explica que ela sai junto com o cancelamento do evento |
| P10 · Inscrição | A confirmação dizia que os minicursos exigem inscrição própria **sem link**; o minicurso pedia **os mesmos consentimentos de novo** | A confirmação lista os minicursos com link "Inscrever-se em …". O minicurso reaproveita o consentimento da inscrição do evento quando o termo é o mesmo, conferido no servidor (ADR-658) |
| E1 · Modo do menu | A equipe da portaria e a presidente do comitê entravam em "Participante", num menu sem Credenciamento nem Comitê. "Organizador" não descreve um voluntário | STAFF, CHAIR e FINANCE começam no lado da gestão, que passou a se chamar **"Equipe"**. Revisor continua no próprio lado (ADR-654) |
| E2 · Balcão | Contexto, três sentidos de leitura, saída pontual e fechamento de sessões **antes** do campo do código | Em cima: o código, a câmera e o resultado grande. O resto fica em **"Configurar balcão"**, com o contexto e o sentido atuais escritos no título (ADR-659) |
| C1 · Convite pendente | A linha mostrava "Entrar" desabilitado, sem explicar | "Convite pendente — abra o link do e-mail para aceitar." e o botão **"Reenviar o convite"**: só o convite do próprio endereço, um pedido a cada 10 minutos, o link anterior deixa de valer (ADR-652) |
| C2 · Página do convite | "você terá avaliação…" e um ponto solto depois do e-mail | "Ao aceitar, seu papel inclui: …" e a frase do e-mail num só bloco |
| C3 · Depois do aceite | O aceite levava ao painel sem dizer o que mudou | **Boas-vindas pelo papel** ("Agora você é revisor(a)" e onde o trabalho aparece). Só aparece se o papel está mesmo na sessão |
| S1 · Suspenso | "Sua conta não está ligada a nenhuma instituição", que é falso | **"Acesso suspenso"**: "Seu acesso a UFBA está suspenso. Fale com a organização." |
| M1 · Título do painel | "Painel de Fundação Oswaldo Cruz" | **"Painel · Fundação Oswaldo Cruz"**: o separador não depende do gênero do nome |

### Números da fase

| Medida | Antes | Depois |
|---|---|---|
| Vitest (aprovados/total) | 5901/5901 (416 arquivos) | **5930/5930** (419 arquivos) |
| E2E | 624 + 1 skip | **625 + 1 skip** |
| ADRs | 651 | **659** (ADR-652 … 659) |
| Dívidas abertas | 38 | **38** (nenhuma quitada nem declarada) |
| Migrações | — | **0** |
| Páginas novas | — | 1 (`/t/[tenantSlug]/explorar`) |
| Testes novos | — | 18 unitários · 8 de integração · 3 de componente · 1 E2E · 16 arquivos de teste ajustados + 17 imagens da F62 regravadas |

---

## 2. O Problema Mais Difícil da Fase

**Dizer menos sem esconder o que a pessoa precisa.** Quase todo item desta fase tira algo da
frente de alguém: o formulário de emissão, os botões de calendário, os ajustes do balcão, a
palestra incluída do total. Cada remoção tinha um caminho que dependia dela:

* **O formulário de certificado.** Recolher o formulário é fácil; o difícil é não oferecer o
  que a emissão vai recusar. A tela não pode ter régua própria, senão diverge da emissão no
  primeiro ajuste de política. `listRequestableCertificates` usa a **mesma** montagem de fatos
  (`loadFacts`) e a **mesma** decisão (`eligibleKindsFor` → `evaluateEligibility`) que
  `issueCertificate`. Quando não há nada a emitir, a tela diz quando haverá (a presença ou o
  fim do evento), em vez de mostrar um formulário que só sabe recusar.
* **O consentimento repetido.** Não perguntar de novo não pode virar "o cliente afirma que a
  pessoa consentiu". O formulário só pede o reaproveitamento (`reuseEventConsent=1`); quem
  decide é a linha gravada da inscrição do evento, **no mesmo termo** (`consentVersion`). Termo
  novo é texto novo, e aí perguntar de novo é a obrigação.
* **A palestra incluída.** Tirar "Cancelar" só é honesto porque o cancelamento do **evento**
  já leva as linhas `EVENT_AUTO` junto (F70). A regra (`isIncludedActivity`) exige as duas
  coisas — é atividade **e** é automática — porque a linha do **evento** também nasce
  automática quando uma atividade a materializa, e essa continua cancelável.
* **O balcão.** Recolher o contexto esconde a informação que mais causa erro na portaria
  (ler no contexto errado). Por isso o título de "Configurar balcão" escreve o estado atual:
  "Portaria do evento · entrada e saída alternadas".

---

## 3. Decisões Técnicas

* **O próximo compromisso é regra pura.** `nextCommitment` recebe as inscrições que a página
  já lê (`listMyRegistrations`, agora com sala, fim e local) e devolve o primeiro que não
  terminou. Fila de espera e vaga retida não são compromisso. Sem atividade por vir, vale o
  evento. O rótulo ("Agora, até 11:00", "Hoje, 14:00", "sex., 18/12, 09:00") sai no fuso do
  **evento**, pela régua da F182. *Descartado:* uma consulta nova "próxima atividade" —
  duplicaria a leitura que a página já faz.
* **"Explorar" é a mesma lista com outra casca.** `PublicEventList` ganhou `listPath` para
  a paginação ficar dentro da conta. *Descartado:* desenhar o menu lateral na rota pública —
  a casca pública atende quem não tem conta e não sabe o papel de ninguém.
* **O modo inicial vem do papel mais operacional, não do escopo.** STAFF por evento conta
  igual a STAFF da instituição: quem faz portaria em um evento só também precisa do
  Credenciamento no menu. O valor do cookie (`organizador`) não mudou; só o rótulo.
* **O reenvio do convite reaproveita `reissueInvitation`.** O convite é procurado pelo
  endereço **da sessão**, nunca por um id vindo do formulário, e o convidante continua o
  original (`inviterId`). O intervalo de 10 minutos é medido pelo `lastSentAt`, não pelo
  clique.
* **O fuso curto deriva do rótulo da lista.** "horário de Salvador (UTC−3)" sai da primeira
  cidade e do deslocamento do rótulo da F183. Fuso fora da lista fica como está — inventar
  uma cidade seria pior do que o identificador.

---

## 4. ADRs

### ADR-652 — Cada perfil de entrada lê a frase que é verdade para ele

**Contexto.** O suspenso lia "nenhuma instituição vinculada"; o convidado via "Entrar"
desabilitado; quem aceitava um convite caía no painel sem saber o que mudou; o título
"Painel de X" errava a concordância.

**Decisão.** As frases vivem em `entry-messages-rules.ts`: `noActiveMembershipMessage`
(com os nomes das instituições suspensas), `PENDING_INVITE_HINT`, `welcomeAfterAcceptance`
e `dashboardTitle`. O convidado pode pedir o convite de novo (`resendOwnInvitation`): só o
do próprio endereço, a cada 10 minutos, reemitido pelo caminho de sempre.

**Justificativa.** A tela de entrada é a primeira coisa que cada perfil lê; uma frase falsa
ali vira chamado de suporte.

**Consequências.** `inviteMember`/`reissueInvitation` aceitam `inviterId` separado de
`actorId` (quem pede o reenvio é o convidado; quem convidou continua o mesmo). As boas-vindas
só aparecem se o papel da URL está nas concessões da sessão.

### ADR-653 — O painel responde "o que eu faço agora?"

**Contexto.** O painel do participante tinha atalhos e o nível, sem a próxima atividade nem o
certificado pronto.

**Decisão.** `nextCommitment` e `recentCertificate` (regras puras) alimentam dois cartões no
topo, com dados que a página já lia.

**Justificativa.** A pergunta de quem abre o painel no dia do evento é "onde eu tenho de
estar".

**Consequências.** `MyRegistration` ganhou sala, fim da atividade e início, fim, fuso e local
do evento — campos no `select` existente.

### ADR-654 — O modo inicial do menu nasce do papel mais operacional, e se chama "Equipe"

**Contexto.** STAFF e CHAIR começavam em "Participante", num menu sem Credenciamento nem
Comitê.

**Decisão.** `OPERATIONAL_ROLES` (OWNER, ADMIN, ORGANIZER, STAFF, CHAIR, FINANCE) começam no
lado da gestão, rotulado **"Equipe"** (`NAV_VIEW_LABELS`). Revisor e participante continuam no
próprio lado.

**Justificativa.** O voluntário da portaria não se reconhece em "Organizador", e o trabalho
dele não pode depender de achar um cartão no painel.

**Consequências.** O cookie `ef_modo` continua `organizador`/`participante`; quem já escolheu
um lado mantém a escolha.

### ADR-655 — "Eventos" no menu fica dentro da conta

**Contexto.** O item levava à vitrine pública.

**Decisão.** Rota `/t/<slug>/explorar` no grupo `(app)`, com o mesmo `PublicEventList`, a
mesma consulta e a mesma régua de visibilidade; `listPath` mantém a paginação ali.

**Consequências.** O cartão do evento continua levando à página pública do evento, onde a
inscrição acontece. Os estados vazios de Minhas inscrições e Conquistas apontam para
`/explorar`.

### ADR-656 — O formulário de certificado oferece só o que a emissão aceitaria

**Contexto.** O formulário vinha primeiro e oferecia 30 eventos × sete tipos.

**Decisão.** Os documentos vêm primeiro; o pedido fica recolhido quando já há documento
pronto. `listRequestableCertificates` devolve os pares evento × tipo possíveis, pela mesma
régua da emissão, só em eventos com vínculo da pessoa, sem o que já foi emitido.

**Consequências.** Com vários eventos, a lista de tipos é a união; a recusa do servidor
continua explicando o motivo de uma combinação que não serve. A pesquisa "Como foi o evento?"
passou a olhar só eventos com inscrição confirmada ou certificado.

### ADR-657 — Na vitrine, a inscrição é o botão; o calendário fica no "⋯"

**Contexto.** Quatro ações no cartão da atividade misturavam dois conceitos (lugar × agenda).

**Decisão.** `ActivityExportLinks` ganhou `collapsed`: na vitrine, Google e `.ics` ficam num
`<details>` "Calendário". Em "Minha agenda", continuam abertos.

**Consequências.** O `data-testid` do bloco (`exportacao-<id>`) e dos links não mudou.

### ADR-658 — O consentimento dado na inscrição do evento vale para as atividades, no mesmo termo

**Contexto.** O minicurso pedia de novo os dois consentimentos, com o mesmo texto.

**Decisão.** Com inscrição no evento cujo `consentVersion` é o termo vigente, o formulário da
atividade mostra que os consentimentos já valem e envia `reuseEventConsent=1`. A ação lê a
linha (`findEventConsent`) e só então considera o consentimento dado, com a escolha de imagem
gravada.

**Justificativa.** A pergunta repetida sugere que a primeira resposta se perdeu. A
verificação no servidor impede que o cliente afirme um consentimento que não existe.

**Consequências.** Termo novo volta a perguntar. Quem não tem inscrição no evento vê os
campos de sempre.

### ADR-659 — O balcão mostra a leitura; o ajuste do turno fica em "Configurar balcão"

**Contexto.** O voluntário do primeiro dia encontrava contexto, sentidos de leitura, saída
pontual e fechamento de sessões antes do campo do código.

**Decisão.** `MonitorSettingsPanel` (arquivo próprio) recolhe contexto, sentido, saída
pontual e fechamento num `<details>` abaixo da leitura. O título mostra o contexto e o sentido
atuais. O resultado da leitura ficou maior.

**Consequências.** Os testes que mudam o contexto abrem o painel antes. `monitor-console.tsx`
voltou a caber no teto de 350 linhas da F120.

---

## 5. Lições Aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| A medição a 375 px respondeu `login falhou 500` | O `next dev` da porta 3001 estava com o worker de rotas morto (`exited with code 3221225794`) | Processo encerrado e servidor novo |
| O formulário de certificado do teste de integração veio vazio para quem estava inscrito | A política padrão é `FREQUENCY`: inscrição sem presença não dá certificado — a régua da emissão estava certa | O teste cria o evento com `ALL_REGISTERED`, o caso em que há o que emitir, e afirma que a lista não é vazia |
| `monitor-console.tsx` passou de 350 linhas com o painel recolhido | A catraca da F120 prende o tamanho do console | O painel virou `MonitorSettingsPanel`, que tem o próprio `useActionState` do fechamento |
| A edição do console por script falhou na primeira tentativa | O fim do bloco tinha um comentário entre `</div>` e a função seguinte | A âncora passou a ser o trecho exato, conferido antes |
| A função nova de `session.ts` ficou entre o comentário de `loadMemberships` e a função | Inserção pelo `export` seguinte | Movida para antes do bloco de comentário |
| A primeira Vitest deu 4 vermelhos: `certificate-service.ts` com 1723 linhas | A catraca da F119 prende o serviço abaixo de 1650 linhas, e a lista de certificados a emitir entrou nele | Função movida para `certificate-requestable-service.ts`; o serviço só exporta `loadFacts` (1645 linhas) |
| A catraca da F78 reprovou `/explorar` | Página nova no painel sem o rótulo de seção do topo e fora do catálogo | `eyebrow` "Geral" no `PublicEventList` e a página no `TOPO_COMPARTILHADO` (137 / 120 / 2) |
| A catraca da F175 reprovou o documento | `docs/fase-184-*.md` ainda não estava em `docs/indice.md` | Linha da fase no índice |
| O E2E da fase recusou a atividade criada pelo teste | O tipo `TALK` não existe no enum `ActivityType` | O teste usa `LECTURE` |
| `certificate-batch` não achou o aviso de emissão concluída | Com os certificados emitidos, a lista de emissíveis esvaziava e o formulário era desmontado, levando o aviso junto | O formulário continua montado e mostra o aviso e o texto "Nada a emitir agora" |
| `registration-confirmation` 4 e 5 não acharam a caixa de consentimento | A pessoa já tinha consentido na inscrição do evento, e a inscrição da atividade agora reaproveita o consentimento (P5) | O teste confere o aviso `registration-consent-reused` |
| 17 imagens da F62 divergiram | Mudanças pedidas: o menu "Organizador" virou "Equipe", o título do painel, o cartão do próximo compromisso e o fuso no rodapé do evento | Cada diferença conferida na imagem antes de regravar; a data do compromisso depende do relógio e é mascarada (`dashboard-next-commitment-when`) |
| A bateria inteira deu 1 vermelho na F111 (`event-proceedings-link` ausente), e o mesmo arquivo sozinho passou uma vez e falhou na outra | Defeito anterior à fase: publicar ou despublicar os anais não invalidava o cache público do evento (Redis + tag), e `revalidatePath` não chega a ele; a página pública guardava `hasPublishedProceedings` antigo conforme o que estava no Redis | `proceedings-actions.ts` chama `invalidatePublicEventCache` depois de publicar e de despublicar; F111 passou 15/15 em `--repeat-each 3` |

---

## 6. Evidência de Verificação

```text
$ npm run lint
> eslint .                                    (0 erros, 0 avisos)
$ npm run typecheck
> tsc --noEmit                                (0 erros)
$ npm test
 Test Files  419 passed (419)
      Tests  5930 passed (5930)
   Duration  260.49s
$ npm run build
 ✓ Compiled successfully in 3.7s
 ├ ƒ /t/[tenantSlug]/explorar
$ npm run db:verify
  Contrato íntegro.
$ npm run db:verify:isolation
  9/9 verificações passaram.
$ npm run db:partitions
  · todas as partições do intervalo já existiam
$ docker compose --profile app up -d --build web worker   (imagem eventflow/web "8 seconds ago"; /t/<slug>/explorar → 307)
$ npm run test:e2e
  1 skipped
  625 passed (11.9m)
$ (Get-Item AGENTS.md).Length
64572
```

---

## 7. Comandos Operacionais

```bash
# convites pendentes com reenvio recente (o botão "Reenviar o convite" recusa por 10 min)
psql "$DATABASE_URL" -c "SELECT email, \"sendCount\", \"lastSentAt\" FROM tenant_invitations WHERE status = 'PENDING' ORDER BY \"lastSentAt\" DESC NULLS LAST LIMIT 20"
# inscrições de atividade que reaproveitaram o consentimento do evento
psql "$DATABASE_URL" -c "SELECT \"consentVersion\", count(*) FROM registrations WHERE \"activityId\" IS NOT NULL GROUP BY 1"
```

---

## 8. Dívidas Técnicas e Pontos de Atenção

* **Nenhuma dívida quitada ou declarada.** Os itens abaixo são pontos de atenção.
* **Atenção — tipos de certificado com vários eventos.** O formulário mostra a união dos tipos
  possíveis; uma combinação evento × tipo que não serve é recusada pelo servidor, com o motivo.
  Se o piloto mostrar confusão, o formulário vira uma lista única de pares.
* **Atenção — o cartão do evento em "Explorar".** Ele leva à página pública do evento (é onde
  a inscrição acontece). A pessoa sai do painel nesse clique, de propósito.
* **Atenção — termo de consentimento.** Ao trocar `REGISTRATION_CONSENT_VERSION`, todo minicurso
  volta a perguntar até a pessoa se inscrever de novo num evento.

---

## 9. Checklist de Aceite

- [x] P1 — painel com o próximo compromisso e "certificado pronto"
- [x] P2 — "Eventos" no menu sem sair da conta (`/explorar`)
- [x] P3 — certificados prontos primeiro, formulário recolhido e só com o possível
- [x] P4 — pesquisa só para quem tem inscrição ou certificado
- [x] P5 — nome do nível acompanha o número
- [x] P6 — Conquistas cabe em 375 px
- [x] P7 — uma ação principal na atividade, calendário no "⋯"
- [x] P8 — "horário de Salvador (UTC−3)"
- [x] P9 — palestra incluída fora do total e sem "Cancelar"
- [x] P10 — link para os minicursos e consentimento pedido uma vez
- [x] E1 — modo inicial pelo papel, rótulo "Equipe"
- [x] E2 — balcão com a leitura em cima e "Configurar balcão"
- [x] C1 — convite pendente com instrução e "Reenviar o convite"
- [x] C2 — textos da página do convite
- [x] C3 — boas-vindas depois do aceite
- [x] S1 — mensagem verdadeira para quem foi suspenso
- [x] M1 — "Painel · X"
- [x] Bateria de verificação (§6)
