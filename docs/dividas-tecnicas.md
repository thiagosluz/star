
> **Documento vivo.** Reúne as dívidas e pontos de atenção declarados nas FASES 1 a 11B,
> verifica quais continuam abertos **no código de hoje** e propõe um agrupamento para
> implementação. Atualize-o quando uma fase quitar itens — o histórico do que já foi
> resolvido está em [`dividas-quitadas.md`](dividas-quitadas.md), para que este documento não repita trabalho feito.
>
> Levantamento feito em **2025-09-17**, sobre a árvore em `FASES 1 a 11B (70 ADRs)`.


---

## 1. Como este levantamento foi feito

1. **Extração** da seção "Dívidas técnicas e pontos de atenção" (ou "trabalho adiado",
   nas fases 1–8) de cada `docs/fase-*.md`.
2. **Verificação no código** de cada item que pudesse ter sido resolvido por uma fase
   posterior — com busca dirigida em `src/**` (ex.: `maxMembers`, `REVIEWER_TOP`,
   `scanStatus`, `unstable_cache`, `SPONSOR_MANAGE`, `axe-core`, `pgbouncer`).
3. **Classificação** por tema, impacto e esforço, com a coluna **"verificado"**
   indicando se a ausência foi confirmada no código ou se é decorrência declarada.

**Esforço:** `P` ≈ até meio dia · `M` ≈ 1–2 dias · `G` ≈ 3+ dias ou exige desenho novo.

---

> **FASE 175.** Este documento guarda só o que está **aberto**. O histórico — o que já foi
> quitado (§2 antiga), as notas de contagem fase a fase (§3), as linhas riscadas de cada tema
> (§4) e o agrupamento das fases executadas (§5) — foi movido, como estava, para
> [`dividas-quitadas.md`](dividas-quitadas.md).

## 2. Resumo por tema

| Tema | Itens abertos | Dos quais rápidos (P) | Risco se ficar como está |
|---|---|---|---|
| A. Segurança e conformidade | 4 | 0 | Médio — **a varredura de arquivos foi entregue na FASE 36**; resta a assinatura assimétrica do certificado, a auditoria de leitura, o login social e o falso positivo do casamento por fragmento de tipo (A7, declarado na FASE 70) |
| B. Confiabilidade e operação | 0 | 0 | ~~Baixo~~ **Zerado na FASE 130**: **B5** (migração de `unstable_cache` para Redis versionado) e **B8** (retenção fail-closed de partições + CLI `db:partitions:prune`) quitadas |
| C. Quotas e billing | 0 | 0 | ~~Médio~~ **Zerado na FASE 130**: **C6** (reconciliação Banco × MinIO com janela de carência de 24h + CLI `storage:reconcile`) quitada |
| D. Comunicação e comunidade | 3 | 2 | Médio — o e-mail agora sai, mas sem domínio verificado só chega a um endereço, e não há webhook de entrega nem central de preferências por tipo de aviso (o **recado em massa** tem opt-out desde a FASE 67 — ver D9) |
| E. Jornada do participante | 26 | 1 | Médio — atrito e listas sem paginação (acervo de mídia agora paginado por `?pagina=` na FASE 119; a lista de certificados da instituição segue sem, **E96**, declarada na FASE 177); a FASE 67 acrescentou **E87**, a FASE 76 **E89** (quitada na F89), a FASE 78 **E90** (quitada na F89), a FASE 84 **E91**, a FASE 85 **E92** (quitada na F86), a FASE 86 **E93** e **E94**, e a FASE 87 **E95** (**quitada na FASE 119**); a FASE 178 declarou **E97** e a FASE 182, **E98** |
| F. Gamificação | 5 | 0 | Baixo — mecânicas já existem sem gatilho automático |
| G. Sorteios | 0 | 0 | ~~Médio~~ **Zerado na FASE 22**: as seis dívidas do tema (G8–G13) foram quitadas — desfazer entrega, busca no histórico, premiar N revisores, página do resultado, chave versionada e prévia ao vivo |
| H. Design e acessibilidade | 0 | 0 | ~~Baixo — aparência consistente; composição heterogênea~~ **Zerado na FASE 78**: a H1 (cabeçalhos e cartões escritos à mão) foi fechada pelo topo único — 81 páginas no `PageHeader` + 15 exceções motivadas |
| I. Interface, documentação e plataforma | 0 | 0 | ~~Baixo~~ **Zerado na FASE 119**: **I1** e **I2** fechadas na FASE 60, **I3** na FASE 62, **I9** e **I10** na FASE 88, e **I8** fechada na FASE 119 por catraca de sincronia entre `AGENTS.md`, `README.md`, `docs/dividas-tecnicas.md` e `docs/armadilhas.md` |
| **Total** | **38** | **3** | (as fases quitadas estão item a item nas tabelas: 8 na FASE 12 · 5 na FASE 13 · 3 na FASE 14 · 7 na FASE 15 · 8 na FASE 16 · 4 na FASE 17 · 2 na FASE 21 · 6 na FASE 22 · 5 na FASE 23 · 4 na FASE 24 · 1 na FASE 33 · **3 na FASE 36** — A3, B7 e E47 — · **2 na FASE 37** — E41 e E48 — · **1 na FASE 44** — E35 — · **5 na FASE 69** — E82, E83, E84, E86 e E88 — · **2 declarados na FASE 70** — A7 e B10 — · **1 declarado na FASE 72** — B11 — · **1 declarado na FASE 76** — E89 — · **1 declarado na FASE 78** — E90 — **1 quitado na FASE 78** — H1 — · **1 declarado na FASE 79** — I8 — · **1 declarado na FASE 82** — I9 — · **2 declarados na FASE 84** — E91 e I10 — · **1 declarado na FASE 85** — E92 — · **1 quitado na FASE 86** — E92 — · **2 declarados na FASE 86** — E93 e E94 — · **1 declarado na FASE 87** — E95 — · **3 quitados na FASE 88** — B10, I9 e I10 — · **2 quitados na FASE 89** — E89 e E90 — · **2 quitados na FASE 110** — B6 e B9 — · **3 quitados na FASE 119** — B11, E95 e I8 — · **1 declarado na FASE 177** — E96 — · **1 declarado na FASE 178** — E97 — · **1 declarado na FASE 182** — E98 — mais o escopo próprio da FASE 25 e as revisões) |

## 3. Levantamento detalhado

### A. Segurança e conformidade

| # | Item | Origem | O que falta exatamente | Impacto | Esforço | Verificado |
|---|---|---|---|---|---|---|
| A2 | **Assinatura assimétrica de certificado (PKCS#7/CMS)** | F1, F6 | Trocar HMAC por chave privada + certificado; `signatureAlg`/`keyId` já preparados; exige cofre de chave | Terceiros não validam offline sem confiar na instituição | G | Decorrente |
| A4 | **Auditoria de leitura de dados pessoais** | F7 | A trilha registra mutações; quem **visualizou** não é registrado | Sem rastro em incidente de acesso indevido | M | Decorrente |
| A6 | **Login social (Google/ORCID)** | F2 | Tabela `account` é multi-provedor; falta o provedor e as credenciais | Atrito de cadastro em público acadêmico | M | Sim |
| A7 | **O casamento por FRAGMENTO de tipo sensível recusa nomes parecidos** | FASE 70 (novo) | O formulário do organizador recusa tipo declarado que **contenha** um fragmento da lista de dados sensíveis (`FORBIDDEN_FIELD_TYPE_FRAGMENTS`), já normalizado (minúsculas, sem separadores). É o que faz `cpf`, `CPF` e `cpf_do_titular` caírem no mesmo lugar — e é também o que recusa `DOCENTE` (contém `doc`). Um casamento por palavra inteira reduziria o falso positivo e **abriria** o buraco que a lista existe para fechar | O organizador que quiser um tipo com nome parecido escolhe outro rótulo — a recusa é explícita e cita o fragmento. O erro é para o lado certo (recusar é barato; deixar passar é o defeito), e a decisão de manter assim é declarada | P | Sim |

> A5 (verificação de e-mail) continua agrupado com **D1** na F14 candidata: depende do
> provedor de e-mail, que é o item que a fase de Comunicação entrega primeiro.

### B. Confiabilidade e operação

| # | Item | Origem | O que falta exatamente | Impacto | Esforço | Verificado |
|---|---|---|---|---|---|---|

### C. Quotas e billing

> **C4 e C5 foram quitados na FASE 21** — `docs/fase-21-ciclo-de-vida-do-membro-e-storage.md`.
> A quota de armazenamento passou a ser medida (submissões + mídia + materiais +
> certificados) e **aplicada** antes de assinar cada URL de upload; o ciclo de vida do membro
> ganhou tela (trocar papéis e remover acesso). O que a fase declarou de novo está abaixo.

| # | Item | Origem | O que falta exatamente | Impacto | Esforço | Verificado |
|---|---|---|---|---|---|---|

### D. Comunicação e comunidade

| # | Item | Origem | O que falta exatamente | Impacto | Esforço | Verificado |
|---|---|---|---|---|---|---|
| D7 | **Domínio de envio não verificado** | FASE 15 (novo) | A conta do Resend é de **teste**: o remetente tem de ser `onboarding@resend.dev` e a entrega só alcança o endereço dono da conta. Falta verificar um domínio em `resend.com/domains` e trocar `EMAIL_FROM` | Convite, aviso de avaliação e certificado só chegam a UM endereço enquanto isso | P | Sim |
| D8 | **Sem webhook de entrega** | FASE 15 (novo) | `SENT` significa "aceito pelo provedor"; não há webhook de `delivered`/`bounced`/`complained` nem supressão de endereço inválido | Mensagem aceita e não entregue só aparece no painel do provedor; endereço que quica continua recebendo tentativa | M | Sim |
| D9 | **Opt-out parcial: só o recado em massa** | FASE 15 (novo, **reescrita na FASE 67**) | O **recado em massa** (campanha segmentada) tem caminho de saída desde a FASE 67 — link no rodapé, página sem login e caminho de volta. Continuam **sem** como desligar: os avisos transacionais (por decisão declarada no ADR-340: são obrigação da instituição com a pessoa) e a celebração de carta (D5). Não há central de preferências por tipo de aviso | Quem não quiser a celebração da carta, ou quiser parar também com o transacional, tem de falar com a instituição | P | Sim |

### E. Jornada do participante

| # | Item | Origem | O que falta exatamente | Impacto | Esforço | Verificado |
|---|---|---|---|---|---|---|
| E20 | **Sincronizar todas as cópias de uma vez** | FASE 24 (novo) | A sincronia é por patrocinador (ADR-111); falta aplicar a mesma origem a todas as cópias de uma vez | Instituição com muitas edições sincroniza uma cópia por vez | M | Sim |
| E27 | **Foto do palestrante só entra por upload** | FASE 25 (novo) | Não há campo de URL para quem hospeda a foto fora (decisão de segurança: a esteira valida a assinatura real) | Quem tem a foto em outro site precisa baixá-la e enviá-la | P | Sim |
| E28 | **Convite em lote / reenvio automático** | FASE 25 (novo) | Cada convite é gerado por palestrante, e regerar invalida o anterior (ADR-114) | Turma grande de convidados exige repetir o fluxo | M | Sim |
| E29 | **`activity_speakers` mantém as colunas legadas duplicadas** | FASE 25 (novo) | Nome, e-mail, instituição e bio existem no perfil e no vínculo, sincronizados por dois caminhos de escrita (ADR-113) | Duas fontes do mesmo dado; a divergência exigiria um backfill | M | Sim |
| E34 | **A sala de uma atividade ABERTA não limita o público do evento** | FASE 3 (revisão da sala, ADR-135) | O teto da sala é aplicado na reserva de vaga das atividades com inscrição própria. Atividade ABERTA recebe automaticamente quem se inscreveu no evento (ADR-124) e não tem fila: aplicar o teto ali significaria negar acesso em silêncio a quem já está inscrito. Hoje o painel **avisa** quando o público do evento excede a sala (`activity-room-overflow`), mas não bloqueia nem redistribui | O público pode passar do que a sala comporta e a organização só descobre pelo aviso da tela — a decisão (sala maior, atividade com vagas ou limite no evento) fica com quem organiza | M | Sim |
| E36 | **A lista publicada do sorteio não pode ser comprometida antes da apuração** | FASE 29 (novo, ADR-142) | O compromisso assina a SEMENTE (`sha256` publicado na criação). A lista de elegíveis é gravada na apuração, entra no payload do resultado (versão 3) e é publicada com o hash — mas só existe no momento da apuração, porque o credenciamento continua aberto até lá. Quem tem acesso ao banco poderia montar a lista e escolher a semente até gostar do resultado, desde que publique o compromisso depois | A auditoria prova que a semente foi fixada antes, que a lista publicada gerou o resultado e que nada mudou depois — **e declara na própria página que não prova a autenticidade da lista**. O caminho forte (notarização externa do compromisso, ou congelamento antecipado do credenciamento com segunda cerimônia) exige mudar o produto | G | Sim |
| E46 | **A proposta de uma chamada não aceita anexo INLINE — o beco foi fechado, a segunda esteira continua fora** | FASE 33 (novo, ADR-161/162) → **RE-ESCOPADA na FASE 74** | O formulário público pede texto e os campos do TIPO (carga horária, público-alvo, minibiografia) e não tem upload. A F74 **não** duplicou a esteira (decisão A) e fechou o **caminho**: a chamada avisa antes do formulário, a recusa de prontidão devolve o rascunho e o link, e o autor anexa e envia na área dele, onde a esteira inteira existe. **O que continua fora é o anexo na própria página pública**, com a visibilidade e o portão de inspeção da F36. O custo de B está medido: **três ações novas** na página (pedido, confirmação e envio), **conclusão duplicada** (dados × arquivo, com o envio morando na área do autor) e um passo que só funciona com **JavaScript** numa página que hoje funciona sem ele | A organização decide com o que o autor anexou **no caminho do autor**; quem quiser anexar sem sair da chamada ainda não pode — mas não fica mais sem caminho. O esforço de B é o que a fase recusou | M | Sim |
| E56 | **O aceite do convite de patrocinador cria vínculo `PARTICIPANT`, que não conta na quota de membros** | FASE 42 (novo, §3.5) | O contato comercial da empresa costuma não ter vínculo nenhum com a instituição, e exigir vínculo para aceitar criaria o impasse já conhecido (sem vínculo não se aceita, e sem aceitar não há vínculo). O aceite faz o `upsert` de `user_tenant_profiles` com `kind = PARTICIPANT` — a mesma régua da inscrição pública e do convite de palestrante, e por isso **não** consome a quota de membros do plano | É decisão de NEGÓCIO, não de código: a instituição pode querer contar contatos de patrocinador como equipe (eles entram no painel, aparecem na área do patrocinador e recebem avisos). Confirmar com o humano antes de mudar; o caminho seria `kind = MEMBER` com a quota aplicada no aceite, como no convite de equipe (FASE 15) | P | Sim |
| E64 | **Quem está na equipe aparece com o nome na página pública, sem opt-out próprio** | FASE 45 (novo, ADR-245) | O consentimento cobre **foto e contato**; o NOME é informação do evento (decisão do humano: nome e equipe sempre). A pessoa que não quiser aparecer precisa pedir para sair da equipe — não há interruptor para "estou na equipe, mas não me liste" | É a fronteira entre o direito de imagem e de nome da pessoa e a necessidade de a instituição dizer quem organiza. O caminho é um campo por vínculo (`showOnPublicPage`), com a tela de equipes mostrando quem está oculto — e a decisão de negócio a tomar é se a instituição pode reverter a escolha de quem trabalha no evento | M | Sim |
| E60 | **Não há mensagem entre participantes** | FASE 44 (novo, §3.7) | A instituição fala com a pessoa (FASE 32) e o perfil público existe, mas **duas pessoas não conversam** pela plataforma: não há conversa direta, nem comentário, nem "seguir". O perfil é uma vitrine de mão única | É a metade social da gamificação — o que faria o perfil circular entre os participantes. Não entrou nesta fase porque traz junto **moderação, bloqueio e denúncia**, que são um escopo inteiro (e a E62): abrir mensagem sem esses três é abrir um canal de assédio sem saída. O caminho é uma conversa por par (instituição, pessoa A, pessoa B) com bloqueio na própria conversa e denúncia na trilha | M | Sim |
| E61 | **Não há visão da pessoa entre instituições** | FASE 44 (novo, ADR-243) | O `@handle` é **global**, mas a página é sempre de UMA instituição: não existe um "hub" que mostre a participação somada (XP, cartas, eventos) das várias casas. Quem participa de três instituições tem três páginas, cada uma com a sua parte | Quem mais participa é quem mais perde: a trajetória fica partida em pedaços, e o próprio perfil não conta a história toda. O caminho esbarra numa decisão de produto: o XP e as cartas são **por instituição** desde a FASE 5 (a instituição é a dona do jogo), então o hub teria de mostrar a lista de participações e deixar claro que os números não se somam — ou somar com uma regra explícita, que muda o significado do ranking | M | Sim |
| E68 | **Sem o celular E sem os códigos, só o suporte resolve — e não há confiança de dispositivo** | FASE 47 (novo, ADR-255) | Não existe caminho de administração para desligar o segundo fator de alguém (nem para a própria pessoa, fora os 10 códigos de recuperação). O plugin também oferece "confiar neste dispositivo por 30 dias" (`trustDevice`), que reduziria a frequência do código — e não foi exposto nesta fase | Quem perde o aparelho e os códigos fica sem entrar até alguém intervir no banco, o que é operação de risco (alterar `twoFactorEnabled` à mão não deixa rastro). O caminho tem duas partes: uma tela de suporte COM trilha (autor, motivo e alvo) para desligar o segundo fator, e a confiança de dispositivo por 30 dias na tela do desafio | M | Sim |
| E69 | **A arte da carta entra por URL, não pelo acervo** | FASE 48 (novo, ADR-260) | Frente e verso da carta são endereços http(s) validados por allowlist — como a frente é desde a FASE 5. Uma imagem externa colada ali **não** passa pela conversão WebP da FASE 46, não entra em `media_assets` e por isso não conta quota, não é reaproveitada por checksum e não aparece no acervo da instituição | A mesma instituição tem dois caminhos de imagem com regras diferentes: o acervo (convertido, medido, com biblioteca) e a carta (URL livre). Levar a arte da carta para a esteira exige um alvo **sem evento** — a carta pode ser da instituição, não de um evento —, o que a esteira de hoje não cobre (ela particiona por `tenants/<id>/eventos/<id>/`) | M | Sim |
| E72 | **A trilha de identidade não tem expurgo nem alerta** | FASE 49 (novo, ADR-271) | A tabela cresce para sempre (a retenção é a mesma decisão em aberto da trilha de instituição, dívida B8) e um fato `CRITICAL` — segundo fator desligado, senha trocada, código de recuperação usado — **não avisa ninguém**: aparece para quem for olhar a tela | Sem alerta, a trilha serve para investigar DEPOIS; com alerta, serviria para reagir DURANTE. O canal já existe (e-mail de plataforma e a rotina `job_runs`, FASE 36) — falta a decisão de quem avisar e com que frequência | M | Não |
| E76 | **A ação em linha antes do BUNDLE não vira requisição** | FASE 50 (novo, medido) | Com o JavaScript ligado e o bundle ainda carregando, o React intercepta o `submit` para reexecutá-lo depois da hidratação — e sem hidratação não há reexecução: o clique se perde, sem erro na tela e sem linha no log. Medição da FASE 50: com o JavaScript DESLIGADO o mesmo formulário funciona (o caso está no E2E, verde); nesta janela o item fica `PENDING` | As duas saídas conhecidas mexem em todas as telas de operação: (a) `<form>` com `action` de URL de verdade, executada por rota que redireciona de volta; ou (b) caminho duplo React/nativo. Até lá, o E2E tem o caso medido em `test.fixme` com o número, para a decisão não se perder | M | Sim |### F. Gamificação
| E77 | **O logo da instituição não é embutido na etiqueta do crachá** | FASE 51 (novo, ADR-288) | A identidade visual chegou como **cor do tema + faixa de categoria + nome da instituição**; o logo em imagem ficou de fora. O renderizador embute **JPEG** (é o formato do desenho do certificado) e o `logoUrl` é URL pública do MinIO: embutir exige baixar e converter a imagem no caminho de impressão — e a falha desse download passaria a poder derrubar a impressão do crachá no balcão | Decidir onde cachear a imagem convertida (por instituição? por evento?) e só então embutir, com erro que NÃO impeça a impressão (o crachá sai sem logo, com aviso na trilha) | M | Sim |
| E78 | **A imagem EM USO não é convertida pelo reprocessador** | FASE 56 (novo, ADR-312) | A conversão troca a chave do objeto, e a URL está gravada nas referências (capa do evento, logotipo de patrocinador, foto de palestrante, JSON dos blocos da página). Reescrever todas elas é trabalho com risco próprio — o relatório do `media:reprocess` conta quantas ficaram | Acervo publicado segue pesado | M | Sim |
| E79 | **Superfícies que citam a pessoa não respeitam a ocultação do perfil** | FASE 56 (novo, ADR-314) | O bloco "Equipe do evento" (F45) e o link público selado da carta continuam mostrando nome e equipe de quem teve o perfil oculto pela moderação: o efeito da E62 é sobre o PERFIL PÚBLICO, e estendê-lo a toda superfície que cita a pessoa é uma varredura própria | Dado de quem foi ocultado segue visível em duas superfícies | M | Sim |
| E85 | **A agenda não tem assinatura (`webcal`) nem revogação individual do endereço** | FASE 65 (novo, ADR-336) | O endereço do `.ics` é um token **derivado** (`HMAC-SHA256` sobre `tenantId:userId`, sem tabela): ele vale enquanto o vínculo valer, e não existe "gerar um link novo". Sem isso não há assinatura de calendário — uma assinatura exige endereço ESTÁVEL e um cliente que o releia, e prometer revogação que não existe é pior do que não ter a assinatura. O caminho alternativo está escrito no ADR-336: token aleatório em tabela (com `revokedAt`), que exigiria a migração que a fatia 1 fechou de propósito | Quem quer a grade sempre atualizada no celular precisa baixar o arquivo de novo; um endereço vazado não pode ser cortado sozinho (só desativando o vínculo) | M | Sim |
| E87 | **Não há revogação individual do endereço de descadastro** | FASE 67 (novo, ADR-338) | O token é DERIVADO do par (instituição, pessoa) — não há linha de token por endereço para revogar. Desativar o vínculo corta o acesso na hora; "gerar um link novo" não existe. É o mesmo custo declarado do `.ics` da FASE 65 | Quem desconfia que o endereço vazou não tem como invalidá-lo sem trocar o `BETTER_AUTH_SECRET` (o que invalida TODOS os endereços de todos os caminhos que usam o segredo) | M | Não |
| E91 | **`tenant:billing:manage` não tem leitor — não existe tela de financeiro** | FASE 84 (novo, medido no catálogo) | A permissão existe desde o catálogo da F2 e o papel `FINANCE` a recebe; **nenhuma superfície do produto a consulta** (três ocorrências no código, todas no catálogo: a definição, a exclusão do pacote do `ADMIN` e a concessão ao `FINANCE`). O efeito medido na FASE 84 é o painel do financeiro: **oito permissões e nenhum destino**, e por isso o estado vazio honesto em vez de um cartão "Financeiro" que levaria a lugar nenhum. É a régua da **armadilha 75** ("uma coluna que o schema promete e ninguém lê") aplicada a uma **permissão** | O papel promete uma capacidade que o produto não oferece, e o painel precisa esconder a promessa. O caminho tem duas saídas: a **tela de financeiro** (faturas, cobrança, situação do plano — que também decide se o `FINANCE` vê a instituição inteira) ou **retirar a permissão do catálogo**, para o papel não carregar o que ninguém usa. Enquanto isso, `FINANCE` fica no estado vazio com o caminho para `/conta#seus-acessos` | M | Sim |
| E93 | **O detalhamento congelado não é assinado — a política gravada não tem prova criptográfica** | FASE 86 (novo, medido na integração) | O `workloadBreakdown` passou a guardar `{ policy, entries }` (a régua do dia da emissão e as entradas do cálculo), mas **não entra em `buildCanonicalPayload`/`V2`**: adulterar o JSON no banco muda a EXPLICAÇÃO do documento e mantém `contentHash` e `signatureValid`. A prova está em `tests/integration/f86-politica-do-evento.test.ts` (troca a política para 100 % / 240 min, `entries: []`, e a assinatura continua válida). O número que o documento AFIRMA (`workloadMinutes`) continua assinado | Quem altera o banco consegue reescrever a justificativa de um documento emitido sem que a conferência pública perceba — a explicação deixa de ser confiável como prova, embora o conteúdo afirmado continue íntegro. O conserto é a **v3** do conteúdo canônico incluindo o detalhamento (ou uma assinatura separada do breakdown), o que muda o hash de todo documento novo e exige versionamento — decisão de produto, não de tela | M | Sim |
| E94 | **`Activity.minAttendancePercent`/`requiresAttendance` sem leitor** | FASE 86 (novo, medido no schema) | As duas colunas existem no modelo de atividade e **nenhum caminho do produto as consulta**: a régua de presença passou a ser por EVENTO (`Event.settings.certificatePolicy`, ADR-388). É a armadilha 75 aplicada a duas colunas — o schema promete uma regra por atividade que a emissão, a simulação e a política não leem | Quem configurar (ou herdar de uma versão antiga) um valor por atividade acredita que ele vale, e ele não vale: a decisão é sempre a do evento. O caminho tem duas saídas: dar LEITOR às colunas (precedência EVENTO → ATIVIDADE, com a tela e a validação correspondentes) ou **removê-las** do schema numa migração — manter as duas sem leitor é o que não pode | P | Sim |
| E96 | **A lista de certificados da instituição não é paginada** | FASE 177 (novo, medido com a carga `carga-f177`) | `/t/<slug>/administracao/certificados` carrega e desenha **todos** os certificados da instituição numa página só: com 2.400 emitidos, 93 ms de servidor e um HTML que cresce linearmente com o acervo. Falta `?pagina=` com a régua do acervo de mídia (F119) e a busca por nome/código no servidor | Médio — a tela fica mais lenta a cada evento encerrado; não perde dado | M | ✅ medido na F177 (`node ops/perf/paginas-admin.mjs --tenant=carga-f177`) |
| E97 | **Os tipos de missão Única, Conquista e Do evento se comportam igual** | FASE 178 (novo, achado ao escrever a dica dos tipos) | `periodKey` só distingue diária, semanal e a repetição em horas: Única, Conquista e Do evento valem **uma vez por pessoa** e aparecem do mesmo jeito. O nome promete diferença — "Conquista" sugere surpresa escondida até ser completada; "Do evento", que acaba com o evento. A F178 fez a tela dizer a verdade (`MISSION_KIND_HINTS`); falta decidir se os tipos ganham o comportamento que o nome promete ou se viram um só | Baixo — o organizador escolhe um tipo esperando um efeito que não acontece; nada se perde | P | Sim |
| E98 | **Horários gravados antes da F182 seguem deslocados pelo fuso do processo** | FASE 182 (novo, decisão do P0-11) | Antes da F182, evento, atividade e janela de inscrição salvos pelo formulário eram lidos no fuso do SERVIDOR; no contêiner (`TZ=UTC`) "09:00" virou 09:00 UTC = 06:00 em Salvador. A F182 corrigiu a leitura e a escrita daqui para a frente, e **não migrou** os dados já gravados — não há como saber, linha a linha, em que máquina (UTC ou UTC−3) cada horário foi digitado. Quem editou em produção precisa conferir e salvar de novo; uma migração exigiria a lista dos eventos afetados, decidida com cada instituição | Médio — no piloto, um evento cadastrado antes da correção mostra 3 h de diferença até ser salvo de novo | M | Sim |
| # | Item | Origem | O que falta exatamente | Impacto | Esforço | Verificado |
|---|---|---|---|---|---|---|
| F2 | **Trocas e crafting de duplicatas** | F5 | `UserCard.quantity` acumula; não há conversão nem troca | Duplicata sem valor percebido | G | Decorrente |
| F3 | **Níveis de carta** | F5 | `UserCard.level` existe e fica em 1 | Mecânica futura | M | Decorrente |
| F4 | **Histórico de temporadas** | F5 | `seasonXp`/`seasonKey` sem arquivo nem reset agendado | Sem memória de temporada | M | Decorrente |
| F5 | **Ranking por evento** | F5 | Ranking é da instituição; filtrar por evento exige decidir semântica do XP | Relatório por evento limitado | M | Decorrente |
| F6 | **Antifraude de proximidade no credenciamento** | F5 | `latitude`/`longitude`/`qrNonce` existem; validação não | Check-in pode ser feito de qualquer lugar | M | Decorrente |

### G. Sorteios

| # | Item | Origem | O que falta exatamente | Impacto | Esforço | Verificado |
|---|---|---|---|---|---|---|

### H. Design e acessibilidade

| # | Item | Origem | O que falta exatamente | Impacto | Esforço | Verificado |
|---|---|---|---|---|---|---|
### I. Interface, documentação e plataforma

| # | Item | Origem | O que falta exatamente | Impacto | Esforço | Verificado |
|---|---|---|---|---|---|---|

---

## 4. Como manter este documento

1. Ao **iniciar** uma fase candidata: mover os itens dela para o topo do documento de fase
   (`docs/fase-NN-*.md`) com o requisito escrito.
2. Ao **concluir**: remover as linhas daqui e registrá-las em [`dividas-quitadas.md`](dividas-quitadas.md)
   (o que já foi quitado), com fase e evidência.
3. Item novo descoberto por teste ou uso entra **na seção do tema**, com a coluna
   "verificado" preenchida — foi assim que I7 entrou.
4. O rodapé de cada documento de fase continua sendo a fonte primária; este documento é o
   **consolidado** e não substitui o registro histórico de cada fase.
