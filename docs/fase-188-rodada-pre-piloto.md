# FASE 188 — Rodada pré-piloto: o que a segunda passada achou

## 1. Sumário Executivo

A segunda passada de UX (`docs/analise-ux-pre-piloto.md`, F187) percorreu de novo todos os perfis
e telas e achou **21 problemas** (S1 a S21): telas que rolam para o lado no celular **e no
notebook**, títulos que prometem o que a lista não entrega, contagens que somam o que foi
excluído, nome técnico na tela, um lembrete que não para nunca e links que perdem o destino. Esta
fase corrige os 21, deixa o **patrocinador se inscrever**, põe o **contêiner de backup** no ar em
desenvolvimento e reescreve o **texto do certificado** — sem mudar nenhum documento já emitido.

| Item | O que estava errado | O que mudou |
|---|---|---|
| S1 · S6 · S7 · S15 | Home, Participantes, Panorama e o balcão **mais largos que a tela** (412 px em 375; 1129 e 1294 em 1024) | A causa comum era o texto `sr-only` (posição absoluta) escapando de um contêiner `overflow-x-auto` **sem posição**: o recorte não vale para ele, e a página inteira alarga. `relative` em todo `overflow-x-auto` (22 arquivos), `min-w-0` nos itens de grade/flex e `basis-56` no envio de imagem. Catraca no código e E2E que mede **26 telas em 375, 800 e 1024 px** (ADR-673) |
| S2 | "Próximos eventos com inscrições abertas" listando evento em andamento, com "Participar" | "Acontecendo agora e próximos eventos" e "Ver evento" — o título diz o que a lista é |
| S3 | "5 atividades" no cartão e 4 na programação | A contagem do cartão usa a régua da programação pública (`PUBLIC_PROGRAM_ACTIVITY_WHERE`: sem excluídas nem rascunhos) |
| S4 | "3935339 de 5368709120" no armazenamento | "3,8 MB de 5 GB", em pt-BR (`storageUsageLabel`, `formatBytes` com vírgula) |
| S5 | "Meu perfil público" do palestrante com papel no EVENTO levava ao Painel | A tela e as duas ações aceitam papel de escopo `TENANT` **ou** `EVENT` (`guardSelfServiceAction.allowedScopes`) |
| S8 | "Chamadas abertas" sobre quatro encerradas; "Trilhas — Submeta seu trabalho" **duas vezes** sem chamada aberta; calendário em atividade encerrada; FAQ errado no seed | Título pela situação; convite das trilhas só com chamada **aberta**; bloco de dado só uma vez por página (na tela, no editor e no servidor); calendário só para o que vem; FAQ e título do seed corrigidos (ADR-674) |
| S9 | Lixo de teste no Congresso | Limpeza executada com a lista e o sim, como na F182 §8 |
| S10 | Plano como `FREE`/`PROFESSIONAL`; "CREATE event sistema" em "ações de plataforma"; datas em ISO/UTC | Nome do plano pela régua da F173; o quadro lê só os tipos de plataforma (`PLATFORM_AUDIT_ENTITY_TYPES`); datas em pt-BR (ADR-680) |
| S11 | "Leitura · Event api key · Campos: Motivo, Chave Hash" | Rótulos de entidade e de campo em português, e catraca: todo `entityType` gravado em `src` tem rótulo (ADR-680) |
| S12 | Proposta retirada com "Analisar e aceitar" | A ação da linha sai do serviço pela situação (`proposalRowAction`): retirada → "Ver proposta"; decidida → "Ver decisão" |
| S13 | "Demanda atrasada há 63 dias", todo dia | Lembrete no **1º** e no **7º** dia de atraso, e só (ADR-677) |
| S14 | Situação manual com 8 opções depois que a F181 passou a andar a situação sozinha; "Hexadecimal ou oklch()" | À mão: Rascunho, Publicado e Cancelado; "Publicado" deixa a situação seguir as datas; texto da cor sem nome técnico (ADR-675) |
| S15 | "offline-first"; "Fechar as presenças abertas" duas vezes | Texto em português simples; um botão só (sem a cópia do `<noscript>`) |
| S16 | `/eventos` com sessão mostrava "Entrar" | O cabeçalho lê a sessão como a home ("Minha área") |
| S17 | Evento em Goiás nascia com o fuso de Salvador | O estado sugere o fuso — só enquanto a pessoa não escolheu um à mão — e avisa |
| S18 | Mesa-redonda passada "Agendada" no portal do palestrante | A mesma situação calculada da programação (`activityLiveStatus`), na linha e no resumo do topo |
| S19 | `/t/<slug>/explorar` sem sessão voltava para o Painel | O login guarda a tela pedida, só dentro da mesma instituição (ADR-676) |
| S20 | Convidado como "Participante" no seletor | "Convite: Revisor(a)" — o papel do convite pendente |
| S21 | Link direto para a outra instituição caía no seletor | A instituição da URL vale quando a pessoa tem vínculo ativo nela (ADR-676) |
| Atividade aberta | Quem já estava inscrito no evento abria a atividade por "Ver atividade" e lia "Inscrever-se no evento"; o rodapé dizia que a atividade "pode ser cancelada" sozinha | "Você participa desta atividade" (ou "aguarda confirmação", com a vaga do evento retida), com "Ver minhas inscrições" e "Ver minha agenda"; o rodapé diz que ela sai junto com o evento, como em "Minhas inscrições". A página da atividade passou a ler a situação **pelo relógio** (`activityLiveStatus`, como a vitrine): a atividade passada mostra o selo "Encerrada", diz "Esta atividade já aconteceu" a quem estava inscrito e não oferece inscrição a quem não estava; a que está acontecendo diz "Acontecendo agora" (ou "aguarda confirmação", com a vaga retida) |
| Patrocinador | Sem permissão de se inscrever | `SPONSOR` ganha as permissões de inscrição do participante — nenhuma permissão nova (ADR-678) |
| Certificado | Autoria sem o trabalho; "realizado em 18/12/2026 a 19/12/2026"; evento futuro no passado | "é autor(a) do trabalho "X", em coautoria com A e B"; "de 18 a 19 de dezembro de 2026"; "que será realizado" antes do evento; emitidos intactos (ADR-679) |
| Backup | Contêiner nunca subiu em desenvolvimento | Bucket `backups` no MinIO local, chave `age` fora do repositório, primeira cópia feita e restauração conferida por `backup:verify` |

### Números da fase

| Medida | Antes | Depois |
|---|---|---|
| Vitest (aprovados/total) | 5995/5995 (427 arquivos) | **6038/6038 (431 arquivos)** |
| E2E | 630 + 1 skip | **635 + 1 skip** |
| ADRs | 672 | **680** (ADR-673 … 680) |
| Dívidas abertas | 38 | **38** (nenhuma quitada nem declarada) |
| Migrações | — | nenhuma |
| Permissões | 66 | **66** (o patrocinador ganhou concessões, não permissões novas) |
| Testes novos | — | 25 unitários + 2 catracas · 1 de integração (e o texto do certificado conferido na emissão) · 14 de componente · 5 E2E |

---

## 2. O Problema Mais Difícil da Fase

**Achar por que tabelas com rolagem própria alargavam a página inteira.**

Participantes e Panorama já tinham a tabela dentro de `overflow-x-auto`, e mesmo assim a página
media 1129 px num notebook de 1024. O E2E novo reporta o elemento mais largo com o texto dele, e
o culpado não era a tabela: era o **rótulo `sr-only`** de um botão dentro dela. `sr-only` é
`position: absolute`; um elemento absoluto é recortado pelo `overflow` do **ancestral
posicionado mais próximo**, não pelo do pai. Com o contêiner sem `position`, o rótulo escapava
para o `<body>` e esticava o documento — a rolagem da tabela estava lá, mas não continha o que
importava.

A correção é uma palavra (`relative`), mas aparecia em 22 arquivos, e o próximo `overflow-x-auto`
nasceria sem ela. Por isso a regra virou catraca: todo `className` com `overflow-x-auto` em `src`
declara uma posição. E a prova não é o código: o E2E abre 26 telas em três larguras e falha com o
nome do elemento que estoura. Foi ele que achou o segundo caso (o envio de imagem a 375 px, um
`flex-1` com base zero que nunca quebrava linha) e descartou um falso (o "Buscar" do balcão
parecia cortado, mas era o rótulo `sr-only`).

---

## 3. Decisões Técnicas

- **Medir a largura no navegador, não procurar classe.** A catraca de código prende a causa
  conhecida; o E2E prende o sintoma, qualquer que seja a causa. Os dois juntos: a catraca dá a
  mensagem certa no `vitest`, o E2E pega a causa que ninguém previu.
- **Bloco de dado uma vez por página, nas três camadas.** O renderizador descarta a repetição
  (página já gravada com dois blocos de trilhas), o editor esconde a opção e o servidor recusa.
  Descartado: migração que apagasse a duplicata — o renderizador já resolve, e apagar conteúdo
  do organizador sem ele pedir é pior.
- **Situação manual reduzida, não removida.** Rascunho e Cancelado são decisões humanas; o resto
  é relógio. "Publicado" deixa de ser uma situação gravada para ser "siga as datas".
- **A instituição da URL vence o cookie, só com vínculo ativo.** Sem vínculo, nada muda: o
  seletor continua sendo o lugar de escolher, e a RLS continua sendo a última linha.
- **Texto novo do certificado sem payload canônico v3.** O texto já é gravado (`bodyText`) e
  assinado no documento; trocar a frase muda só o que nasce daqui em diante.

---

## 4. ADRs

### ADR-673 — Contêiner com rolagem lateral declara posição, e a largura é medida no navegador

- **Contexto:** Participantes, Panorama, a home e o balcão alargavam a página (S1, S6, S7, S15). A
  causa era o `sr-only` absoluto escapando de `overflow-x-auto` sem posição.
- **Decisão:** `relative` em todo `overflow-x-auto`, com catraca em
  `tests/unit/catracas-de-codigo.test.ts`; `min-w-0` em itens de grade/flex com texto truncado; o
  E2E `f188-larguras.spec.ts` mede `scrollWidth > clientWidth` em 26 telas a 375, 800 e 1024 px.
- **Justificativa:** a catraca impede a causa conhecida de voltar; a medida pega o que nenhuma
  regra previu (foi assim que o envio de imagem a 375 px apareceu).
- **Consequências:** tela nova com tabela larga precisa de `relative`; tela nova importante entra
  na lista do E2E.

### ADR-674 — Um bloco de dado por página, e o convite das trilhas só com chamada aberta

- **Contexto:** a página do Congresso mostrava "Trilhas temáticas — Submeta seu trabalho" duas
  vezes, sem nenhuma chamada aberta, e "Chamadas abertas" sobre chamadas encerradas (S8).
- **Decisão:** `SINGLE_INSTANCE_BLOCK_TYPES` (capa, programação, palestrantes, equipe,
  patrocinadores, contagem, mapa, trilhas, chamadas): o renderizador descarta a repetição, o
  editor não oferece e `addPageBlock` recusa. `tracksAnnouncement` exige chamada **aberta**; o
  título das chamadas segue a situação; calendário só para atividade que não acabou.
- **Justificativa:** esses blocos leem o dado do evento — dois iguais mostram a mesma coisa duas
  vezes. Convidar a submeter sem chamada aberta leva a um formulário fechado.
- **Consequências:** página antiga com duplicata continua gravada, mas aparece uma vez.

### ADR-675 — À mão, só Rascunho, Publicado e Cancelado

- **Contexto:** desde a F181 a rotina anda a situação pelas datas, mas o formulário ainda oferecia
  as 8 situações (S14).
- **Decisão:** `MANUAL_EVENT_STATUSES` e `resolveManualEventStatus`: "Publicado" aplica
  `scheduledEventStatus` a partir da posição gravada (nunca para trás); Arquivado só aparece para
  quem já está arquivado. A tela mostra a situação atual e explica.
- **Justificativa:** quem escolhe "Em andamento" à mão briga com a rotina 15 minutos depois.
- **Consequências:** `saveEvent` recebe `statusIsManualChoice` só da tela de Dados.

### ADR-676 — A instituição da URL e a volta do login

- **Contexto:** link direto para a outra instituição caía no seletor (S21); `/explorar` sem
  sessão voltava para o Painel (S19).
- **Decisão:** `resolveSession` usa a instituição da URL quando há vínculo ativo nela (pela
  mesma `pickActiveMembership`); o proxy passa o caminho pedido (`x-ef-tenant-path`) e
  `tenantLoginReturnPath` aceita a volta só se for segura e começar por `/t/<slug>/`.
- **Justificativa:** o prefixo com a barra final impede que `/t/ufba` aceite `/t/ufba-2`.
- **Consequências:** o cookie continua valendo onde a URL não diz a instituição.

### ADR-677 — Lembrete de demanda atrasada no 1º e no 7º dia

- **Contexto:** "Demanda atrasada há 63 dias", todo dia, para sempre (S13).
- **Decisão:** `DEMAND_OVERDUE_REMINDER_DAYS = [1, 7]` e `shouldRemindOverdue`; a varredura da
  F38 consulta a regra.
- **Justificativa:** depois de uma semana o quadro já mostra o atraso; o e-mail diário ensina a
  ignorar todos os avisos.
- **Consequências:** demanda atrasada há mais de 7 dias só aparece no quadro.

### ADR-678 — O patrocinador se inscreve como participante

- **Contexto:** a conta `SPONSOR` não conseguia se inscrever no evento que patrocina.
- **Decisão:** `SPONSOR` recebe `ACTIVITY_READ`, `REGISTRATION_CREATE`,
  `REGISTRATION_READ_OWN`, `REGISTRATION_CANCEL_OWN` e `CERTIFICATE_READ_OWN`.
- **Justificativa:** são as permissões `:own` do participante, com posse exigida (invariante 4);
  nenhuma permissão nova — o total segue 66.
- **Consequências:** o patrocinador vê "Participação" no painel do perfil.

### ADR-679 — O texto novo do certificado vale do próximo documento em diante

- **Contexto:** o certificado de autoria não dizia o trabalho nem os coautores; o período saía
  "18/12/2026 a 19/12/2026"; o evento futuro aparecia no passado.
- **Decisão:** `buildCertificateText` com frase por tipo, `formatPeriod` por extenso ("de 18 a 19
  de dezembro de 2026", meses e anos diferentes tratados), tempo verbal pela data de emissão e
  autoria com os trabalhos aceitos e coautores (convidado sem conta entra pelo nome). As datas
  saem no fuso do **evento**. Sem payload canônico v3.
- **Justificativa:** o texto já é gravado e assinado no documento: o emitido não muda, e a
  validação pública continua lendo o que foi assinado.
- **Consequências:** dois certificados do mesmo evento podem ter frases diferentes conforme a data
  de emissão — o que é verdade em cada data.

### ADR-680 — Auditoria de plataforma por tipo, e rótulo para todo tipo gravado

- **Contexto:** "Últimas ações de plataforma" listava "CREATE event sistema" (S10): o
  `audit_logs.tenantId` é `ON DELETE SET NULL`, e a auditoria de instituições de teste apagadas
  virava linha "sem instituição". A tela da instituição mostrava "Event api key" (S11).
- **Decisão:** `listPlatformAudit` filtra por `PLATFORM_AUDIT_ENTITY_TYPES`; `audit-presentation-rules`
  ganha rótulos de entidade e campo; catraca: todo literal `entityType: '…'` em `src` satisfaz
  `hasAuditEntityLabel`.
- **Justificativa:** "sem instituição" não é "de plataforma"; o filtro diz o que o quadro promete.
- **Consequências:** tipo de auditoria novo precisa de rótulo, ou o `vitest` reprova.

---

## 5. Lições Aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| Participantes 1129 px em 1024, mesmo com a tabela em `overflow-x-auto` | `sr-only` é absoluto e escapa de `overflow` sem ancestral posicionado | `relative` no contêiner + catraca (ADR-673) |
| Administração › Página 377 px em 375 ("Enviar imagem") | `flex-1` tem base 0: o item nunca quebra para a linha de baixo | `basis-56` na coluna de texto |
| "Buscar" do balcão parecia cortado a 800 e 1024 | Falso positivo: era o rótulo `sr-only` | `relative` no formulário; o E2E passou a dizer o elemento |
| "CREATE event sistema" em ações de plataforma | `ON DELETE SET NULL` na FK de `audit_logs.tenantId` | Filtro por tipo de plataforma (ADR-680) |
| A volta do login aceitava `/t/ufba-2` para `/t/ufba` | `tenantPath(slug, '/')` devolve sem a barra final | Prefixo `${tenantPath(slug)}/` |
| f74 e f82 reprovaram | A página usava `proposal.status`; a sessão comparava `status === 'ACTIVE'` à mão | Ação da linha no serviço; `pickActiveMembership` e módulo próprio para a volta do login |
| f119 reprovou: `certificate-service` com 1682 linhas (teto 1650) | A leitura dos trabalhos de autoria cresceu dentro do serviço | `certificate-context.ts` com o contexto do documento (o serviço caiu para 1564) |
| f93 reprovou: `Cannot read 'pending'` | O mock do serviço não tinha o campo `action` novo | Mock atualizado |
| Terceira passada: "Chamadas encerradas" com "envie sua proposta" logo abaixo | O sobretítulo mudou pela situação, o texto padrão não | Texto padrão pela mesma situação; teste de componente que reprova com o texto antigo |
| E2E `f65-minha-agenda`: `redirectTo` era `/minha-agenda`, o teste esperava `/dashboard` | O teste afirmava o comportamento que o S19 corrigiu (o próprio título dizia "destino preservado") | Expectativa atualizada para a tela pedida |
| E2E `registration-journey` (RBAC): o patrocinador se inscreveu | O exemplo de "membro sem permissão" era `SPONSOR`, que a ADR-678 passou a deixar se inscrever | O exemplo passou a ser `FINANCE` (vínculo e `event:read`, sem `registration:create`) |
| E2E `f62-regressao-visual`: 6 telas com 1 a 39 pixels diferentes, todas na borda de letras; a mesma árvore tinha passado uma hora antes | A imagem das 11:05 baixou do Google Fonts **outros arquivos** de fonte (4 de 11 `woff2` com conteúdo diferente). O `next/font/google` busca as fontes a cada `next build` da imagem, e o servidor não devolve sempre os mesmos bytes (armadilha 61: as fontes são a única dependência externa do build) | Diagnóstico pelo hash dos `woff2` (o build local, com cache, e a imagem refeita `--no-cache` às 11:29 têm o conjunto da linha de base); com eles a F62 deu 23/23. Linhas de base **não** foram regeradas: a diferença não era desenho |
| Revisão do humano: a cerimônia de 05/11 seguia "futura" em dezembro na página da atividade ("Está na sua agenda"; sem inscrição, o convite) | A página decidia "encerrada" pela situação **gravada**, que só a rotina da F181 move para o evento, não para a atividade; a vitrine e o portal do palestrante já usavam o relógio | `activityLiveStatus` na página, no selo e no quadro; o comentário encolheu para a página caber no teto de 230 linhas da F121 |
| Revisão do humano: inscrito no evento lia "Inscrever-se no evento" na atividade aberta | O quadro da atividade aberta não olhava a inscrição que a página já carregava (era dela que saía o rodapé "Inscrição #…"); o E2E da jornada afirmava o convite para quem acabara de se inscrever | Quadro próprio para a inscrição vinda do evento; o E2E passou a afirmar "Você participa desta atividade"; teste de componente que reprova sem a correção |
| Terceira passada: a mesa-redonda "Concluída" na lista e "0 concluídas" no resumo | O S18 trocou a linha da atividade para o relógio, e o resumo (`computeSpeakerPortalKpis`) seguia a situação gravada | O resumo recebe `now` e as datas e usa `activityLiveStatus` |

---

## 6. Evidência de Verificação

```text
npm run lint                  → 0 erros, 0 warnings
npm run typecheck             → 0 erros
npm test                      → Test Files  431 passed (431) · Tests  6038 passed (6038)
npm run build                 → ✓ Compiled successfully
npm run db:verify             → Contrato íntegro.
npm run db:verify:isolation   → 9/9 verificações passaram.
npm run db:partitions         → todas as partições do intervalo já existiam
npm run backup:verify -- <chave>
  → backup: restaurado e conferido · tables 94 · rows 883279 · files 9351
  → Contrato íntegro. · 9/9 verificações passaram.
  → certificados assinados: 4 · assinatura válida: 4 · documento presente: 4
  → ✓ Backup restaurado e conferido em 100 s.
imagem web .................. eventflow/web:local 2026-12-07 14:31:20 (fontes conferidas: as 11 da linha de base; ver §5)
npm run test:e2e              → 635 passed · 1 skipped (13.6m)
```

Antes da última rodada completa, uma rodada inteira do E2E (633 + 2 reprovados + 1 skip) achou dois
testes que afirmavam o comportamento antigo — corrigidos, ver §5 — e a reexecução das 8 suítes
afetadas na imagem nova deu **41/41**.

---

## 7. Comandos Operacionais

```bash
# larguras: 26 telas em 375, 800 e 1024 px (exige o contêiner web com o código novo)
npx playwright test tests/e2e/f188-larguras.spec.ts
# navegação: volta do login, cabeçalho da vitrine, link direto para outra instituição
npx playwright test tests/e2e/f188-rodada-pre-piloto.spec.ts
# regras da fase
npx vitest run tests/unit/f188-rodada-pre-piloto.test.ts tests/componentes/f188-fuso-pelo-estado.test.tsx
# backup em desenvolvimento (runbook completo em docs/fase-170-operacao.md §7)
docker compose --profile backup up -d
npm run backup:verify -- <arquivo da chave age>
```

---

## 8. Dívidas Técnicas e Pontos de Atenção

- **Domínio do Resend** continua não verificado (fora do escopo, por decisão): e-mail só chega ao
  dono da conta.
- A página do Congresso ainda guarda o bloco de trilhas duplicado; ele só não aparece.
- O E2E de larguras cobre 26 telas, não todas: telas novas entram na lista à mão.
- **Fontes do build:** a imagem pode nascer com `woff2` diferentes dos da linha de base da F62, e
  a regressão visual reprova por antialiasing sem mudança de desenho. Conferir o hash dos arquivos
  em `.next/static/media` antes de regerar qualquer linha de base; a saída definitiva é servir as
  fontes do próprio repositório (`next/font/local`), fora desta fase. **Feito em 18/12/2026**
  (`src/app/fontes`).
- Nenhuma dívida quitada ou declarada: **38 abertas**.

---

## 9. Checklist de Aceite

- [x] S1 a S21 corrigidos (S9 por limpeza de dados com confirmação)
- [x] Patrocinador se inscreve (ADR-678)
- [x] Contêiner de backup no ar em desenvolvimento, com restauração conferida
- [x] Certificado: autoria com trabalho e coautores, período por extenso, tempo verbal certo, emitidos intactos (ADR-679)
- [x] Catracas: posição em `overflow-x-auto` e rótulo para todo `entityType`
- [x] Bateria completa com os números reais (§6)
- [x] Terceira passada no navegador e `docs/analise-ux-pre-piloto.md` atualizado
- [ ] Verificação do domínio no Resend — fora desta fase, por decisão
