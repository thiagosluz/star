# FASE 185 — P1 do público, do palestrante, do patrocinador e do revisor

## 1. Sumário Executivo

A análise de UX antes do piloto ([`docs/analise-ux-pre-piloto.md`](analise-ux-pre-piloto.md))
dividiu os itens **P1** em três fases por quem usa a tela. A F183 cuidou do organizador, a F184
do participante, da equipe e do convidado. Esta fase fecha o P1 com o **público** (a vitrine da
plataforma), o **palestrante**, o **patrocinador** e o **revisor** — e com o comitê, que é quem
lê o que o revisor entrega. Dois itens ficaram de fora de propósito (§8): o texto do
certificado, que muda a versão do documento, e a permissão de inscrição do patrocinador, que é
decisão de produto.

| Item | O que estava errado | O que mudou |
|---|---|---|
| Público · Números | A página inicial dizia **"2+ eventos realizados · 3+ inscrições · 4+ certificados"** — prova social às avessas | A faixa só vai ao ar quando **todos** os contadores passam do mínimo (3 instituições, 10 eventos, 100 inscrições, 50 certificados). É tudo ou nada: esconder só o contador pequeno deixaria um buraco que pergunta pelo número (ADR-660) |
| Público · Capa | Cartão de evento sem imagem mostrava um retângulo com a palavra **"Geral"** | A capa mostra o **dia e o mês** do evento, grandes. O selo de categoria só existe quando há categoria (ADR-661) |
| Público · Título da aba | "Explorar Eventos e Instituições · Koveno · Koveno" | O modelo do layout raiz já acrescenta a marca; as páginas filhas não a repetem. Uma catraca prende a regra |
| Público · Seletor de tema | O nome do botão no rodapé era "Claro — Sempre claro, mesmo que o seu sistema operacional esteja no escuro." | Frases curtas: "Sempre claro.", "Sempre escuro.", "Segue o seu sistema operacional (padrão)." |
| Palestrante · Certificado | Botão "Emitir" ao lado de **"Emissão indisponível por enquanto"** e da razão ("emitido após o término do evento") — três frases para "ainda não" | Quando não dá, só a razão; o botão aparece quando a emissão é possível (ADR-662) |
| Palestrante · Menu | "Portal do palestrante" era o último de dez itens em "Minha participação" | Quem tem o **papel** `SPEAKER` (ou o convite) vê o portal no **topo** do grupo. O dono, que só detém a permissão, continua vendo onde estava |
| Patrocinador · Evento | **"Nenhum evento com QR cadastrado ainda"** para quem está ligado ao Congresso | A linha "Eventos" junta o evento do patrocinador, o da cota e o dos QR. Sem nenhum, diz "Patrocínio da instituição, sem evento específico". A área também sobe no menu |
| Patrocinador · Painel | O atalho prometia **"QR do estande"** a quem não tinha QR | "Instituto X — Congresso", e "· 2 QR codes do estande" só quando eles existem. A descrição fixa do bloco deixou de prometer o QR |
| Revisor · Prazo | A fila dizia "Prazo: 18/12/26" e só avisava depois de vencido. **Nenhuma tela** deixava o comitê marcar o prazo | Campo **"Prazo do parecer (opcional)"** na atribuição; o dia vira 23:59 daquele dia no fuso do evento. A fila mostra **"faltam 3 dias"**, "vence amanhã", "vence hoje", "atrasado há 2 dias" (ADR-663) |
| Comitê · Decisão | "Decisão registrada: **ACCEPTED**."; "Faltam **1 parecer de 1** exigidos"; o cabeçalho seguia "Em avaliação" até recarregar; **dois formulários** aceitavam a mesma proposta de chamada | "Decisão registrada: trabalho aceito."; "Falta 1 parecer de 1 exigido."; a ação revalida a página; a proposta de chamada é aceita só pelo Protocolo de aceite, e o formulário fica com revisão e rejeição (ADR-664) |
| Organizador · Painel | **"Meus pareceres · 0 pendentes"** no painel de quem nunca foi revisor | O bloco é de quem tem o papel `REVIEWER` ou alguma atribuição de parecer (ADR-665) |

### Números da fase

| Medida | Antes | Depois |
|---|---|---|
| Vitest (aprovados/total) | 5930/5930 (419 arquivos) | **5958/5958** (422 arquivos) |
| E2E | 625 + 1 skip | **626 + 1 skip** |
| ADRs | 659 | **665** (ADR-660 … 665) |
| Dívidas abertas | 38 | **38** (nenhuma quitada nem declarada) |
| Migrações | — | **0** |
| Páginas novas | — | 0 |
| Testes novos | — | 16 unitários + 1 catraca · 6 de integração · 4 de componente · 1 E2E · 4 testes ajustados (f84 e f112 de unidade; f71 e f84 de E2E) · 4 imagens de referência da f62 refeitas |

---

## 2. O Problema Mais Difícil da Fase

**O prazo do parecer não tinha escritor.** O item parecia de apresentação — "mostrar quanto
falta" —, mas a fila da revisora nunca teria o que mostrar: a coluna `review_assignments.dueAt`
existia, o lembrete do worker (`review-deadlines`) varria prazos, a ação de atribuição aceitava
`dueAt`… e o botão "Atribuir" não mandava o campo. Fora do seed, todo prazo era `null`.

Acrescentar o campo trouxe a armadilha que a F182 fechou nas outras telas. A ação fazia
`new Date(data.dueAt)`, e `new Date("2026-12-18")` é **meia-noite UTC** — 21h do dia 17 em
Salvador. Um prazo marcado para o dia 18 venceria na véspera, e a fila diria "atrasado" a
quem ainda tinha o dia inteiro. O conserto segue a régua das demandas (F38): a ação passa o
**dia** (`dueDay`), e o serviço o converte no fim daquele dia **no fuso do evento**
(`dueAtFromDay`), lido na mesma transação da atribuição. Dia que não é data é recusado com
`INVALID_INPUT`, em vez de gravar um prazo qualquer.

A segunda metade foi a contagem. Contar horas ("faltam 0 dias" às 23h) produz a frase que
ninguém entende; contar pelo relógio do processo erra o dia perto da meia-noite. A contagem é
por **dia de calendário no fuso do evento** (`reviewDueSummary`), e o "prazo vencido" do
resumo de carga passou a sair do **mesmo** resumo — antes eram duas réguas para um prazo só
(milissegundos para o atraso, data curta para a tela).

---

## 3. Decisões Técnicas

* **A faixa de números é tudo ou nada.** *Descartado:* esconder só o contador abaixo do
  mínimo — o visitante lê três números e se pergunta pelo quarto. Os mínimos ficam no domínio
  (`PLATFORM_METRICS_MINIMUMS`) e a página só pergunta `shouldShowPlatformMetrics`.
* **A capa sem imagem mostra a data, não a categoria.** A data é o que se usa para escolher;
  a categoria já tem selo próprio quando existe. *Descartado:* a inicial do título — não diz
  nada que o título logo abaixo não diga. A capa é `aria-hidden`, porque a data completa está
  escrita no corpo do cartão.
* **O título da aba é regra de código, não de tela.** A catraca mora em
  `catracas-de-codigo.test.ts` (F175): varre `page.tsx`/`layout.tsx` de `src/app` e recusa
  `title: '… · Koveno'` fora da raiz. O teto de arquivos que leem `src` não subiu.
* **A porta do papel sobe pelo PAPEL.** `pinned` no item do menu e um `sort` estável. Para o
  palestrante, vale o papel `SPEAKER` vigente ou o convite pendente — o dono detém a permissão
  `speaker:profile:update:own` e não tem nada a fazer no portal. *Descartado:* subir pela
  permissão — reordenaria o menu de todo dono.
* **O evento do patrocínio tem três fontes.** `sponsors.eventId`, `sponsor_tiers.eventId` e os
  QR codes, sem repetição (`sponsoredEventTitles`). A leitura acrescenta duas relações à
  consulta que já existia; nenhuma consulta nova.
* **A proposta de chamada tem uma porta para cada decisão.** O Protocolo de aceite já
  registrava o aceite pelo mesmo motor; o formulário comum deixa de oferecer "Aceitar" quando
  há protocolo. Revisão e rejeição continuam no formulário.
* **Decidida, a página diz a decisão.** A ação revalida o comitê, a fila e a página do autor.
  Com a submissão aceita ou rejeitada, o servidor desenha a mesma confirmação
  (`decision-recorded`) no lugar do formulário — o retorno da ação não some no re-render
  (armadilha 76).
* **"Meus pareceres" pergunta ao banco só quando precisa.** Quem tem o papel `REVIEWER` já tem
  o bloco; para os demais, uma consulta `findFirst` por atribuição viva
  (`hasReviewAssignments`).

---

## 4. ADRs

### ADR-660 — A vitrine só afirma o que depõe a favor

**Contexto.** A faixa "A força da nossa rede em números" mostrava "2+ eventos" numa plataforma
nova, e o seletor de tema do rodapé tinha frases longas que viravam o nome do botão.

**Decisão.** A faixa vai ao ar só quando todos os contadores passam de
`PLATFORM_METRICS_MINIMUMS` (3 · 10 · 100 · 50). As frases do tema ficam curtas, com "Sempre"
dizendo que a escolha vence o sistema.

**Justificativa.** Número pequeno com "+" convence do contrário. Frase de botão longa é lida
inteira a cada tecla Tab.

**Consequências.** Numa instalação nova, a página inicial não tem a faixa até haver uso real.
O E2E da F71 deixou de exigir a faixa: ele conta o banco com a mesma consulta e decide pela
mesma regra se a faixa deve estar lá — o banco do E2E **não** passa dos mínimos.

### ADR-661 — O cartão sem capa mostra quando; a aba não repete a marca

**Contexto.** O cartão sem imagem mostrava "Geral"; as páginas `/eventos` e
`/para-instituicoes` escreviam "· Koveno", que o modelo do layout raiz também acrescenta.

**Decisão.** `EventCoverDate` (dia e mês, no fuso da plataforma, `aria-hidden`) no lugar do
rótulo; o selo de categoria só com categoria. Títulos sem a marca, presos por catraca.

**Justificativa.** O espaço da capa é o mais visível do cartão; ele deve carregar o fato que a
pessoa usa para escolher.

**Consequências.** A capa mora em `src/components/platform/`: a catraca de contraste da F69
reprova `text-primary` em componente de `src/components/events/`, que vive dentro do tema do
evento — e este cartão é da plataforma.

### ADR-662 — A área de cada papel diz o que existe

**Contexto.** O palestrante lia três frases de "ainda não"; o portal ficava no fim do menu; o
patrocinador sem QR não via o evento que patrocina, e o painel prometia um QR inexistente.

**Decisão.** Botão de certificado só quando elegível, com a razão do domínio sozinha. Portal e
área do patrocinador no topo de "Minha participação" para quem tem o papel. Evento do
patrocínio por `sponsoredEventTitles`; atalho por `sponsorShortcutFact`.

**Justificativa.** A frase que não é verdade para aquela pessoa é a que vira chamado de
suporte.

**Consequências.** `SponsorAccess` ganhou `qrCount`. O componente `CertificateRequestButton`
perdeu a prop `eligible`: quem decide é a página.

### ADR-663 — O prazo do parecer tem escritor e é contado por dia no fuso do evento

**Contexto.** Nenhuma tela marcava o prazo; a ação convertia a data como meia-noite UTC; a fila
mostrava só a data.

**Decisão.** Campo de data na atribuição. A ação passa `dueDay`, e `assignReviewer` grava o fim
do dia no fuso do evento (`dueAtFromDay`). `listReviewerTasks` devolve `due`
(`reviewDueSummary`: tom e contagem por dia), e `isOverdue` sai do mesmo resumo.

**Justificativa.** O prazo é combinado em dias, e o fuso que vale é o do evento — o mesmo das
demandas (F38) e da confirmação de vaga (F37).

**Consequências.** O lembrete `review-deadlines` passa a ter prazos de verdade para varrer.
`ReviewErrorCode` ganhou `INVALID_INPUT`.

### ADR-664 — O comitê lê a decisão em português, numa porta só

**Contexto.** Enum cru na confirmação, quórum sem concordância, cabeçalho desatualizado e dois
formulários que aceitavam a mesma proposta.

**Decisão.** `decisionRecordedMessage`; quórum com verbo, substantivo e particípio
concordando; `revalidatePath` na decisão; `acceptViaProtocol` tira "Aceitar" do formulário
quando há Protocolo de aceite; decidida, a página desenha a confirmação no lugar do formulário.

**Justificativa.** A decisão é definitiva para o autor; a frase que a confirma não pode ser um
identificador interno.

**Consequências.** Depois de aceitar ou rejeitar, o formulário não volta a aparecer — o motor já
recusaria a transição.

### ADR-665 — "Meus pareceres" é de quem avalia

**Contexto.** O bloco aparecia por `review:submit:own`, que o pacote do dono e do organizador
também tem.

**Decisão.** O bloco aplica com o papel `REVIEWER` ou `hasReviewAssignments` (atribuição viva
na instituição).

**Justificativa.** Atalho vazio no painel ocupa o lugar de um que a pessoa usa (o teto é cinco).

**Consequências.** O dono designado como revisor continua vendo o bloco. A matriz de blocos da
F84 e da F112 foi refeita com o caso novo.

---

## 5. Lições Aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| A fila da revisora nunca mostraria quanto falta | O botão "Atribuir" não mandava `dueAt`: a coluna, o lembrete e a ação existiam sem escritor | Campo de data na atribuição (ADR-663) |
| Um prazo para o dia 18 venceria às 21h do dia 17 em Salvador | A ação fazia `new Date("2026-12-18")`, meia-noite UTC | A ação passa o dia; o serviço usa `dueAtFromDay` no fuso do evento |
| A catraca da F69 reprovou a capa nova | `text-primary` num componente de `src/components/events/`, pasta que vive dentro do tema do evento | O componente foi para `src/components/platform/` |
| A catraca da F175 reprovou o teste de unidade da fase | A varredura do título lia `src` num arquivo novo, e o teto de arquivos que leem `src` só desce | A varredura mudou para `catracas-de-codigo.test.ts` |
| O E2E esperou `assigned-ok` e não o achou, com a atribuição gravada | A atribuição revalida a página e a revisora sai da lista de elegíveis, levando o botão junto | O teste confere a lista de atribuídos ("Convidado") |
| O atalho do patrocinador ainda dizia "QR" sem QR | A frase do fato foi corrigida, mas a **descrição fixa** do bloco também prometia "O QR do estande" | Descrição: "O que a sua empresa patrocina, a cota e as visitas ao estande." |
| O documento desta fase afirmava que o E2E da F71 "continua vendo a faixa", e ele falhou | O banco do E2E fica abaixo dos mínimos: a afirmação foi escrita sem medir | O teste calcula a expectativa com a mesma contagem e a mesma regra da página; o ADR-660 foi corrigido |
| O caso "o teto corta e a tela anuncia" (f84 E2E) passou a ver só 1 atalho escondido | O perfil cheio era dono, e "Meus pareceres" vinha da permissão — que deixou de bastar (ADR-665) | O perfil ganhou o papel de revisor, que devolve os sete destinos que o caso mede |
| A imagem do painel regenerada com `-g` falhou na rodada seguinte ("2 publicados" × "3") | O contador de eventos depende dos testes anteriores do mesmo arquivo; com `-g` o arquivo roda pela metade | Referências refeitas rodando o arquivo da f62 inteiro, e a combinação conferida em seguida (38/38) |
| `landing-page.spec.ts` (cotas da F41) caiu na rodada completa | `ECONNRESET` no `sign-out` — rede, não código | Repetido isolado e na combinação: passa. Não é defeito desta fase |

---

## 6. Evidência de Verificação

```text
$ npm run lint
> eslint .                                   (0 erros, 0 avisos)
$ npm run typecheck
> tsc --noEmit                               (0 erros)
$ npm test
 Test Files  422 passed (422)
      Tests  5958 passed (5958)
$ npm run build
✓ Compiled successfully in 5.0s
$ npm run db:verify
  Contrato íntegro.
$ npm run db:verify:isolation
  9/9 verificações passaram.
$ npm run db:partitions
  · todas as partições do intervalo já existiam
$ docker compose --profile app up -d --build web worker
eventflow/web 2026-12-06 20:41:33 -0300     (imagem reconstruída depois da última mudança em src)
$ curl -s http://localhost:3000/para-instituicoes | grep -o "<title>[^<]*</title>"
<title>Para Instituições · Koveno</title>
$ npm run test:e2e
  1 skipped
  626 passed (13.1m)
```

---

## 7. Comandos Operacionais

```bash
# atribuições com prazo (o fim do dia no fuso do evento)
psql "$DATABASE_URL" -c "SELECT ra.\"dueAt\", e.timezone FROM review_assignments ra JOIN submissions s ON s.id = ra.\"submissionId\" JOIN events e ON e.id = s.\"eventId\" WHERE ra.\"dueAt\" IS NOT NULL ORDER BY ra.\"dueAt\" LIMIT 20"
# os contadores da vitrine e os mínimos da faixa (3 · 10 · 100 · 50)
psql "$DATABASE_URL" -c "SELECT (SELECT count(*) FROM tenants WHERE status = 'ACTIVE' AND \"deletedAt\" IS NULL) AS instituicoes"
```

---

## 8. Dívidas Técnicas e Pontos de Atenção

* **Nenhuma dívida quitada ou declarada.** Os itens abaixo são pontos de atenção.
* **Fora de propósito — texto do certificado.** Título do trabalho e coautores no certificado de
  autoria, "de 18 a 19 de dezembro de 2026" e evento futuro no passado mudam a versão do
  snapshot (invariante 7). Fica para a fase própria (item 7 do plano da análise).
* **Fora de propósito — inscrição do patrocinador.** `SPONSOR` não tem permissão de inscrição;
  a análise marca como decisão de produto. O RBAC não mudou.
* **Atenção — prazos gravados antes da fase.** Prazos vindos do seed ou da API como meia-noite
  UTC continuam como estão; a contagem por dia no fuso do evento os lê como o dia anterior.
  Não há prazo gravado pela interface antes desta fase.
* **Atenção — mínimos da faixa.** Os números (3 · 10 · 100 · 50) são uma escolha; se o piloto
  quiser a faixa antes, o ajuste é em `PLATFORM_METRICS_MINIMUMS`.

---

## 9. Checklist de Aceite

- [x] Faixa de números escondida abaixo do mínimo (tudo ou nada)
- [x] Cartão sem capa mostra a data; sem selo "Geral"
- [x] Título da aba sem a marca repetida, com catraca
- [x] Seletor de tema com frases curtas
- [x] Certificado do palestrante: uma frase quando não dá, botão quando dá
- [x] Portal do palestrante e área do patrocinador no topo do menu para quem tem o papel
- [x] Patrocinador sem QR vê o evento; atalho sem promessa de QR
- [x] Prazo do parecer marcado na atribuição, no fuso do evento, e contagem na fila
- [x] Decisão em português, quórum com concordância, cabeçalho atualizado, uma porta por decisão
- [x] "Meus pareceres" só para quem avalia
- [x] Testes: unidade, integração, componente e E2E
- [x] Bateria completa com os números reais
