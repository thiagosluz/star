# FASE 189 — Central de ajuda: o manual que acompanha o sistema

## 1. Sumário Executivo

Quem chegava ao Koveno pela primeira vez não tinha onde aprender a usá-lo: o conhecimento estava
nos documentos de fase (escritos para quem constrói, não para quem usa) e na cabeça de quem já
tinha feito. Esta fase entrega uma **central de ajuda** dentro do sistema, organizada pelo que cada
pessoa faz e pelo que o papel dela permite, pesquisável, com passo a passo e capturas de tela
numeradas. Ela também passa a **andar junto com o código**: os guias vivem no repositório e os
testes reprovam quando um guia aponta para tela, permissão ou captura que não existe mais, ou
quando aparece uma tela nova sem guia.

| Entrega | Como ficou |
|---|---|
| Guias em Markdown no repositório | `conteudo/ajuda/*.md` (**41 guias**) com cabeçalho (`perfis`, `trilha`, `permissoes`, `abrir`, `telas`, `palavras`, `relacionados`, `publico`, `atualizado`) e quatro seções obrigatórias, na ordem: *O que você vai conseguir · Passo a passo · O que acontece depois · Problemas comuns*. Um subconjunto pequeno de Markdown, interpretado por regra pura (ADR-681) |
| Página inicial "O que você faz aqui?" | `/t/<slug>/ajuda`: cartões por perfil (Participo de eventos, Envio trabalhos, Organizo eventos, Cuido do engajamento, Trabalho no credenciamento, Comitê científico, Palestrante, Patrocinador, Administração, Primeiros passos), cada um abrindo a **trilha** do perfil em ordem |
| Por permissão | Só aparecem os guias que o acesso da pessoa abre (permissões em qualquer escopo). "Ver guias de outros perfis" mostra o resto com o selo **"Precisa do papel X"** (ADR-682) |
| Busca | Sem acento e sem maiúscula, com trecho e o termo destacado; pesa título, palavras-chave, resumo e corpo. Também no `Ctrl+K` (grupo "Ajuda") |
| O guia | Quem pode, **"Abrir esta tela"** (link direto para a tela da instituição), passos numerados com a captura de cada um, dicas e avisos, "Neste guia" e relacionados |
| O "?" de cada tela | Botão ao lado do sino (e no topo do celular). Sem JavaScript é um link para a central; com JavaScript abre um painel lateral **não modal** com os passos do guia daquela tela, para seguir ao lado (ADR-683) |
| "Isto ajudou?" | Sim/Não no fim de cada guia. Guarda **só a contagem** por guia (`help_feedback`, tabela de plataforma sem RLS e sem acesso para a role de runtime), sem pessoa, sem instituição, sem horário de voto. Limitado por IP. A plataforma lê em `/superadmin/ajuda`, ordenado pelos "Não" (ADR-684) |
| Ajuda pública | `/ajuda`: só os guias marcados `publico: sim` (criar conta, inscrever-se, certificados…). Guia de tela interna responde 404 ali e na API |
| Capturas geradas | `npm run ajuda:capturas` entra com as contas de teste, abre cada tela em 1280 × 800, tema claro, sem animação, desenha os **destaques numerados** e grava `public/ajuda/capturas/<id>.jpg` (**56 capturas**) a partir de `conteudo/ajuda/capturas.json` (ADR-685) |
| Catracas | Todo guia válido; `abrir`, `telas`, links e relacionados existem; toda captura está no registro, no disco e é usada; **toda tela do painel tem guia**, sem lista de exceção (a lista `TELAS_SEM_GUIA` nasceu com 28 telas e foi zerada nesta mesma fase, §1.1); cada perfil tem guias com posições de trilha únicas; o `Dockerfile` copia `conteudo/` |
| Protocolo | O §2 do `AGENTS.md` ganhou o item **"artigo da central criado/atualizado"** na entrega de cada fase |

### Números da fase

| Medida | Antes | Depois |
|---|---|---|
| Vitest (aprovados/total) | 6038/6038 (431 arquivos) | **6087/6087 (434 arquivos)** |
| E2E | 635 + 1 skip | **641 + 1 skip** |
| ADRs | 680 | **685** (ADR-681 … 685) |
| Dívidas abertas | 38 | **38** (a cobertura de guias é dívida medida pela catraca, não item novo — ver §8) |
| Migrações | — | **2** (`20261207140000_f189_help_feedback` e `20261208100000_f189_help_feedback_motivos`) |
| Permissões | 66 | **66** (a central lê as permissões; não cria nenhuma) |
| Tabelas de plataforma | 4 | **5** (`help_feedback`) |
| Conteúdo | — | 41 guias · 56 capturas · 10 perfis · 87 telas do painel, todas com guia |
| Testes novos | — | 20 unitários + 6 catracas · 5 de integração · 18 de componente · 6 E2E (+ 5 telas no E2E de larguras; 15 linhas de base da F62 regeradas, §5) |

### 1.1 Complemento: toda tela do painel com guia

Depois da entrega, o humano pediu para analisar as 28 telas sem guia e cobri-las ainda na F189.
Foram **12 guias novos** e um estendido, e um **perfil novo**, "Cuido do engajamento" (missões,
cartas, sorteios, reconhecimento e pesquisa):

| Guia | Perfis | Telas cobertas |
|---|---|---|
| `demandas-da-equipe` | organizador, equipe | quadro e cartão da demanda |
| `palestrantes-do-evento` | organizador | lista e cadastro |
| `patrocinadores-e-cotas` | organizador | patrocinadores, cotas e edição (5) |
| `midia-kit-de-patrocinio` | organizador | mídia kit |
| `financas-e-fomento` | organizador, administração | finanças, fontes e lançamentos (5) |
| `anais-do-evento` | organizador, comitê | anais |
| `api-do-evento` | organizador | API do evento |
| `sorteios` · `pesquisa-de-satisfacao` | engajamento | sorteios · pesquisa |
| `reconhecimento-do-comite` | engajamento, comitê | reconhecimento |
| `cartas-colecionaveis` | engajamento | catálogo, nova e edição (3) |
| `missoes-e-engajamento` | engajamento | missões, nova, edição e engajamento (4) |
| `criar-evento` (estendido) | organizador | + a página de exemplo |

A lista `TELAS_SEM_GUIA` foi **apagada**: a catraca agora diz "toda tela do painel tem guia", sem
exceção, e o mínimo de guias subiu para 41. Escrever os guias contra as telas renderizadas achou
**dois defeitos reais** na tela de reconhecimento (§5).

### 1.2 Complemento: o painel "?" sem sair da tela, e o porquê do "Não"

Uma segunda análise do humano trouxe seis pontos; quatro viraram código, um já existia e um virou
regra do protocolo:

| Ponto | Decisão |
|---|---|
| A busca do painel "?" levava para fora da tela | Os resultados aparecem **no painel** enquanto se digita (título, resumo e palavras-chave — o índice que o navegador já tem), o guia escolhido abre **ali**, "Voltar ao guia desta tela" e Enter abre o primeiro. "Ver todos os resultados" leva à busca completa, que também lê o texto. Sem JavaScript o formulário continua sendo o `GET` para a central |
| Falha de rede sem "Tentar novamente" | Botão **Tentar novamente**. E um defeito junto: quem reabria o painel depois de uma falha via "Não conseguimos carregar" enquanto a nova busca corria — a falha agora vale só para a tentativa em que aconteceu |
| "Não" sem motivo | Depois do "Não", **três motivos fechados** e opcionais: *Não achei o botão ou a tela · Faltou o meu caso · Não funcionou como descrito*. Três contadores a mais em `help_feedback`, sem texto livre; a soma nunca passa do número de "Não" (`UPDATE` condicional + `CHECK`). `/superadmin/ajuda` ganhou a coluna "Por que não ajudou" |
| O painel cobria os botões no notebook | **Minimizar**: o painel vira uma aba no canto ("Passo a passo: …") e reabre onde estava, com os passos e a rolagem preservados (fica montado, só escondido). Trocar de lado foi descartado: à esquerda fica a barra lateral |
| Link "Ajuda" na barra lateral | **Já existia** (grupo Geral, desde a entrega). Texto ao lado do "?" não cabe no topo |
| Capturas que envelhecem | Comparar imagens daria alarme falso (as fontes do build e o seed mudam pixels). Virou regra: o §2 do `AGENTS.md` pede **"artigo da central e as capturas das telas mexidas"** |

---

## 2. O Problema Mais Difícil da Fase

Manual de sistema **apodrece**. O botão muda de nome, a tela muda de lugar, a permissão é
dividida em duas — e o manual continua descrevendo o sistema de seis meses atrás, com a
autoridade de quem parece saber. Um manual errado é pior que nenhum: a pessoa segue o passo, não
encontra o botão e conclui que o erro é dela.

Isso decidiu o desenho inteiro:

1. **O guia mora no repositório**, ao lado do código, e não num banco editável pela tela. Só assim
   o mesmo `npm test` que confere o código confere o guia. (A instituição escrever os próprios
   guias ficou para depois do piloto, por decisão do humano.)
2. **Tudo o que o guia AFIRMA sobre o sistema é dado conferível**: a tela que ele abre (`abrir`),
   as telas que ele explica (`telas`), as permissões que ele exige (`permissoes`, checadas contra
   o catálogo de RBAC), os links internos e as capturas. Uma rota removida, uma permissão
   renomeada ou uma captura apagada reprovam a suíte.
3. **A tela nova sem guia também reprova**: a catraca varre as páginas do painel, e toda rota
   precisa estar coberta por algum guia. Sem lista de exceção: a que existiu (28 telas) foi zerada
   ainda nesta fase.
4. **As capturas são geradas**, não tiradas à mão: quando a tela muda, roda-se o script e a
   imagem acompanha. O que o script não consegue garantir (que o TEXTO do passo continua certo)
   é o que o protocolo de fase passou a exigir explicitamente.

O que a catraca NÃO prova — e por isso está no protocolo e não só no teste — é que "Clique em
**Salvar**" ainda é o rótulo do botão. Os rótulos dos 41 guias foram conferidos contra o código e
contra as telas renderizadas nesta fase (§5 registra os que estavam errados no rascunho).

---

## 3. Decisões Técnicas

**Markdown com um subconjunto fechado, interpretado no domínio.** Títulos `##`/`###`, parágrafo,
listas (ordenada = passo a passo), `**negrito**`, `` `código` ``, `[link](destino)`,
`![texto](captura:id)` e citação como dica/aviso. Descartados: MDX (código executável no conteúdo,
e outro compilador no build) e uma biblioteca de Markdown completa (HTML cru no conteúdo exigiria
`dangerouslySetInnerHTML`, que é lista congelada no projeto). O interpretador devolve blocos
tipados que o React desenha — não há HTML gerado a partir de texto.

**Destinos de link com significado.** `artigo:<slug>` liga a outro guia (na central da
instituição ou na pública, conforme onde se lê); `/t/{tenant}/…` vira a tela da instituição de
quem lê; `https://` é externo. Qualquer outra coisa não vira link — e a catraca reprova.

**As mesmas vistas para as duas centrais.** `HelpHome` e `HelpArticleView` servem à central da
instituição e à pública; o que muda é a biblioteca de entrada (todos os guias com o acesso da
pessoa × só os públicos, todos liberados) e o `basePath`. As páginas montam o `<main>` e o
`PageHeader` (regra da F78); as vistas não.

**O "?" decide a tela no navegador.** O layout do painel não é redesenhado na navegação do App
Router, então um guia escolhido no servidor ficaria preso à primeira tela. O índice (slug, título,
resumo, telas, palavras) vai do layout para a casca, já filtrado pelo acesso; o botão casa
`usePathname()` com os padrões de `telas` (o mais específico primeiro) e busca os passos em
`/api/ajuda/<slug>` só quando é aberto.

**Contagem, não registro.** O voto é um `UPSERT … SET helpful = helpful + 1` numa linha por guia.
Não há linha por voto: não existe o que identificar, nem por cruzamento de horário.

---

## 4. ADRs

### ADR-681 — O guia é Markdown no repositório, com um subconjunto conferido pelo domínio

**Contexto.** O humano pediu um manual didático que "corresponda sempre ao sistema atual", escrito
"só no repositório, versionado com o código, para os testes conferirem".
**Decisão.** `conteudo/ajuda/<slug>.md` com cabeçalho obrigatório e quatro seções na ordem;
`parseHelpArticle` (puro) valida slug = nome do arquivo, perfis conhecidos, permissões do catálogo,
datas, rotas e seções. O carregador (`loadHelpLibrary`) pula guia inválido com log — a catraca é que
reprova, antes de chegar à produção.
**Justificativa.** Revisão de guia vira revisão de código; o teste confere o que o guia afirma.
**Consequências.** Mudar um guia exige um commit. O `Dockerfile` copia `conteudo/` para a imagem
(catraca). Guias da instituição ficam para depois do piloto.

### ADR-682 — A central mostra o que o acesso da pessoa abre, e diz o papel do resto

**Contexto.** Um manual para todos os perfis afoga o participante em guias de organizador; esconder
tudo impede o participante de saber que aquilo existe e a quem pedir.
**Decisão.** O acesso é calculado com as permissões que a pessoa tem em **qualquer** escopo
(`permissionsHeldAnywhere`: concessões ativas, vínculo operacional). Guia sem `permissoes` é para
todos. Por padrão só o acessível aparece; "Ver guias de outros perfis" (`?todos=1`) mostra o resto
com "Precisa do papel X", calculado do catálogo de RBAC (sem SUPERADMIN).
**Justificativa.** O escopo de evento conta: quem é da equipe de UM evento precisa do guia do
balcão, embora não tenha o papel na instituição.
**Consequências.** A central pública não tem papéis para comparar: mostra só os guias `publico: sim`
e não oferece "outros perfis".

### ADR-683 — O "?" de cada tela é um link que, com JavaScript, abre um painel não modal

**Contexto.** A ajuda mais útil é a da tela em que a pessoa está, e o passo a passo precisa ser
seguido AO LADO da tela.
**Decisão.** `HelpContextButton` é um `<a href="/t/<slug>/ajuda">` (funciona sem JavaScript). Com
JavaScript abre um `aside role="dialog" aria-modal="false"`, foca o botão de fechar, fecha com Esc
devolvendo o foco e fecha sozinho quando a rota muda (o estado guarda a ROTA em que abriu, não um
booleano). A tela é decidida por `usePathname()`; os passos vêm de `/api/ajuda/<slug>`
(`Cache-Control: private`), que exige sessão para guia não público.
**Justificativa.** Modal cobriria justamente o que o passo manda clicar; escolher o guia no
servidor o prenderia à primeira tela aberta (o layout não é redesenhado na navegação).
**Consequências.** Tela sem guia mostra a busca e a central, sem inventar passos.
**Complemento (§1.2).** A busca acontece NO painel, sobre o índice que a casca já tem (sem o corpo
dos guias, por isso "Ver todos os resultados" leva à busca completa); o guia escolhido abre no
painel; a falha vale para UMA tentativa (`{slug, attempt}`), com "Tentar novamente"; e o painel
minimiza para uma aba no canto, continuando montado. Nenhum estado novo usa `setState` dentro de
efeito: a tentativa sobe no clique, e a falha antiga deixa de valer sozinha.

### ADR-684 — "Isto ajudou?" guarda só a contagem, numa tabela de plataforma

**Contexto.** O humano quer saber o que melhorar, "sem identificar as pessoas".
**Decisão.** `help_feedback (articleSlug PK, helpful, notHelpful, updatedAt)`, com `CHECK ≥ 0`.
Tabela de plataforma: sem RLS, sem `tenantId`, **sem privilégio para `eventflow_app`** (REVOKE na
migração e em `00-roles.sql`), gravada por `eventflow_platform` em `src/lib/platform/**`
(`SELECT, INSERT, UPDATE` — sem `DELETE`). Voto por `upsert` com incremento; limitador por IP
(`HELP_FEEDBACK`, 30 em 10 min). Falha ao gravar não derruba a página.
**Justificativa.** Sem linha por voto não há o que vazar nem cruzar; a instituição não é
registrada porque o guia é o mesmo para todas.
**Consequências.** Não dá para saber "quem achou ruim" — de propósito. A leitura é da plataforma
(`/superadmin/ajuda`), ordenada pelos "Não", com "—" sem votos (`null` não é `0`).
**Complemento (§1.2).** O "Não" pergunta o motivo em **três opções fechadas** — três contadores
(`reasonNotFound`, `reasonMissingCase`, `reasonDidNotWork`). Texto livre foi descartado: diria
mais, mas abriria a porta para dado pessoal numa tabela que existe para não ter nenhum. O motivo
só conta se a soma ainda está abaixo do número de "Não" (`UPDATE` condicional, uma consulta
estática por coluna, escolhida pelo mapa do domínio) e o `CHECK help_feedback_reasons_check` é a
última linha — motivo forjado sem voto não entra. Mesmo limitador do voto.

### ADR-685 — As capturas são geradas por script a partir de um registro

**Contexto.** Captura tirada à mão envelhece na primeira mudança de tela e ninguém refaz.
**Decisão.** `conteudo/ajuda/capturas.json` descreve cada captura (conta de teste, rota com
`{tenant}`/`{evento}`, rolagem, clique, seletores de destaque); `ops/ajuda/capturas.mjs`
(Playwright, recusa produção) entra pela API de login, esconde o aviso de cookies e o indicador de
desenvolvimento, desenha os destaques numerados e grava JPEG em `public/ajuda/capturas/`. A
catraca exige: toda captura usada está no registro e no disco, e toda captura do registro é usada.
**Justificativa.** Refazer é um comando; destaque que não acha o seletor **falha** o script, em
vez de gerar imagem sem a marcação.
**Consequências.** As imagens vão no repositório (3,4 MB). Mudança de tela que o guia cobre pede
rodar o script — item do protocolo.

---

## 5. Lições Aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| 7 testes unitários reprovaram ao ligar a central | Catracas do projeto: `next/link` em componente de cliente, `dangerouslySetInnerHTML` (a palavra num **comentário** já reprova), `text-[0.85em]` fora da escala, `PageHeader` dentro da vista (F78) e o menu com um item novo | `AppLink`, comentário reescrito, `text-xs`, `PageHeader` nas páginas e contagens da F78 atualizadas (141/124) |
| Dica com duas linhas `>` virava duas dicas, a segunda sem o tom | A continuação procurava o `>` com `rest.indexOf` na linha seguinte | Bandeira `inCallout`: linhas `>` consecutivas são um bloco só |
| `tsc` acusou dependência invertida | `HelpItem` e `HelpIndexEntry` nasceram no componente e no `lib` | Tipos movidos para `src/domain/help/help-rules.ts` |
| Classe sem efeito na tela | `text-body` e `text-success` não existem no tema | `text-body-lg` e `text-success-strong` |
| ESLint `react-hooks/set-state-in-effect` (2) | O painel fechava e marcava a falha com `setState` dentro do efeito | Estado derivado (`openPath === pathname`) e a falha gravada só no `catch` assíncrono |
| A catraca acusou duas posições iguais na trilha do participante | "Criar conta" e "Trocar de instituição" estavam também no perfil participante | Ficaram só em Primeiros passos |
| Rascunhos dos guias com rótulos que a tela não tem | Escritos de memória: "Inscrever-se" no lugar de "Inscrever-se no evento"; "Cancelar" em atividade incluída pelo evento; permissão errada em chamadas e modelos de certificado (é `event:manage`), em crachás (`attendance:manage`) e em confirmações (`registration:update:any`) | Conferidos contra o código e as telas renderizadas; a catraca prende as permissões |
| Teste de componente: "1 guia de outros perfis não aparece porque **pedem** outro papel" | O verbo não tinha a marca de plural do `concordarPt` | `pede(m)` |
| E2E: o cartão "Participante" não existia | O rótulo do perfil é "Participo de eventos"; o teste usou o nome do papel | Seletor pela chave (`data-profile=participante`) |
| Suíte inteira: o teste F188 · S13 (atraso no 1º e no 7º dia) reprovou às 23h | O teste calculava "há N dias" pelo dia **UTC** (`toISOString().slice(0, 10)`), e o prazo vence no fim do dia **do evento**: depois das 21h em Salvador o 7º dia virava o 6º. Defeito do teste, não do código | `localDayKey(…, TIME_ZONE)`, a régua do próprio domínio; o teste passa a qualquer hora |
| E2E F189: contraste no escuro reprovou na suíte inteira (13 nós do produto: aviso de cookies, menu, cartões) e passou sozinho | A troca para o escuro acontecia no meio das transições de cor, e o axe lia a cor do instante — a corrida que a F50 já documentou | A mesma régua da F50 no auxiliar do teste: transições e animações desligadas antes da troca |
| E2E F62: 15 capturas de regressão visual reprovaram (1.704 a 42.482 pixels) | Mudança de desenho desta fase: o "?" ao lado do sino e o item "Ajuda" no menu empurram a barra lateral. O diff ficou **só** na barra; o resto da página (e portanto as fontes, armadilha da F188) bateu | Diffs conferidos um a um e as 15 linhas de base regeradas com `--update-snapshots`; as outras 8 ficaram intactas |
| E2E inteiro com `ECONNREFUSED` e o Playwright tentando `npm run dev` | O Docker Desktop tinha parado no meio da fase; sem o web no ar, o `webServer` do Playwright sobe um servidor que também não acha o banco | Docker reiniciado, `compose up` e a rota conferida (200) antes de rodar o E2E |

| Guia de reconhecimento: a tela mandava criar carta com o gatilho **"Revisor destaque"**, que não existe na lista do formulário de carta | O nome estava escrito à mão no componente; o catálogo único de fatos (F178) chama o gatilho de "Destaque entre os revisores" | A tela lê o rótulo do catálogo (`factForCardTrigger('REVIEWER_TOP')`) — não diverge mais |
| O botão **"Configurar cartas →"** da mesma tela levava a 404 | O link apontava para `/administracao/gamificacao`, rota que não existe (as cartas ficam em `/administracao/cartas`) | Link corrigido; a captura do guia mostra a tela nova |
| A catraca de trilha reprovou os guias de sorteio, pesquisa e missões | A posição única na trilha vale em **todo** perfil listado: sorteio (4) e pesquisa (5) colidiam no organizador, missões (1) na administração | Os três ficaram só no perfil novo "Cuido do engajamento" |
| Rascunhos do complemento com afirmações erradas | "Os patrocínios entram como fonte sozinhos" (é o botão **Importar contratos de patrocínio**); o selo dos anais (é "Termo aceito pelo autor"); a carta de prêmio de missão (só gatilho "Concessão pela organização") | Conferidos contra o código e reescritos |
| Script de leitura das telas parou por tempo no reconhecimento | `networkidle` nunca chega numa tela com conexão aberta | O registro de capturas ganhou `"espera": "load"`; `"clicar"` passou a esperar a navegação (cartão da demanda) |
| Complemento, E2E inteiro: 634 + **6 reprovados** (F62, 1 a 99 pixels, todos na borda de letras, em telas que o complemento não tocou) | A armadilha da F188 de novo: a imagem refeita baixou do Google Fonts 4 de 11 `woff2` com bytes diferentes dos da linha de base | Hash dos `woff2` conferido (local × imagem), imagem refeita com `--no-cache` (0 diferenças) e F62 + F189 28/28. Linhas de base **não** regeradas: não era desenho |

| Complemento II: quem reabria o "?" depois de uma falha de rede via o erro da vez anterior enquanto a nova busca corria | A falha ficava gravada por guia e só era limpa por um sucesso; reabrir disparava a busca, mas a tela já lia a falha antiga | A falha guarda a TENTATIVA (`{slug, attempt}`) e cada abertura ou "Tentar novamente" soma uma; o teste de componente reprova com o código antigo (conferido quebrando a condição) |
| `npx prisma format` reescreveu 330 linhas do `schema.prisma` para mudar um modelo | O schema do projeto não está no alinhamento do formatador; o comando formata o arquivo inteiro | Desfeito; a mudança entrou à mão (12 linhas). **Não rodar `prisma format` no schema** — mesma régua do "não rodar prettier no arquivo inteiro" |
| Complemento II, E2E inteiro: F188 (larguras) reprovou `/conta` a 375 px (378/375; sozinho, 380/375) **sem apontar elemento** | Quem estourava era TEXTO, não caixa: o e-mail da conta é uma "palavra" sem ponto de quebra, e o do teste leva dois ids aleatórios — a largura muda a cada rodada, por isso passou antes. Defeito real: e-mail comprido rolava a tela do celular | `break-words` no aviso "Confirme seu e-mail" e no "E-mail da conta"; F188 + F62 + F189 31/31 |

---

## 6. Evidência de Verificação

```text
npm run lint                  → 0 erros, 0 warnings
npm run typecheck             → 0 erros
npm test                      → Test Files  434 passed (434) · Tests  6076 passed (6076)
npm run build                 → ✓ Compiled successfully · /ajuda · /ajuda/[artigo] · /api/ajuda/[artigo]
                                 · /superadmin/ajuda · /t/[tenantSlug]/ajuda · /t/[tenantSlug]/ajuda/[artigo]
npm run db:verify             → Contrato íntegro. (help_feedback sem acesso para eventflow_app)
npm run db:verify:isolation   → 9/9 verificações passaram.
npm run db:partitions         → todas as partições do intervalo já existiam
npm run ajuda:capturas        → 37 captura(s) · 0 falha(s); no complemento, as 19 novas · 0 falha(s) (56 no registro e no disco)
imagem web .................. eventflow/web 2026-12-07 23:29:12 · GET /ajuda → 200
npm run test:e2e              → 640 passed · 1 skipped (12.3m)
```

**Complemento (toda tela com guia), mesma bateria, números reais de 2026-12-08:**

```text
npm run lint · typecheck      → 0 · 0
npm test                      → Test Files  434 passed (434) · Tests  6076 passed (6076)
npm run build                 → ✓ Compiled successfully
npm run db:verify             → Contrato íntegro. · isolation 9/9 · partições já existentes
npm run ajuda:capturas        → as 19 novas · 0 falha(s) (56 no registro e no disco)
imagem web .................. eventflow/web 2026-12-08 09:21:40 (--no-cache; 11 woff2 iguais aos da linha de base)
npm run test:e2e              → 640 passed · 1 skipped (14.4m)
```

**Complemento II (painel "?", motivo do "Não", e-mail longo em `/conta`), números reais de 2026-12-08:**

```text
npm run lint · typecheck      → 0 · 0
npm test                      → Test Files  434 passed (434) · Tests  6087 passed (6087)
npm run build                 → ✓ Compiled successfully
npm run db:migrate:deploy     → Applying migration `20261208100000_f189_help_feedback_motivos`
npm run db:verify             → Contrato íntegro. · isolation 9/9 · partições já existentes
imagem web .................. eventflow/web 2026-12-08 11:18:47 (11 woff2 iguais aos da linha de base)
npm run test:e2e              → 641 passed · 1 skipped (14.1m)
```

A rodada anterior deu 640 + 1 reprovado (F188, `/conta` a 375 px — ver §5); com o `break-words`, F188 + F62 + F189 deram 31/31 e a rodada acima foi a suíte inteira.

A rodada completa anterior (622 + 18 reprovados + 1 skip) achou as 15 linhas de base da F62 e a corrida de contraste no teste da F189 — ver §5; com as correções, F62 + F189 deram 28/28 e a rodada final acima foi inteira, sem recorte.

---

## 7. Comandos Operacionais

```bash
# regenerar as capturas (exige o app no ar em :3000 e as contas de teste: npm run db:seed:dev)
npm run ajuda:capturas            # todas
npm run ajuda:capturas -- evento  # só as que começam com "evento"
# conferir guias, rotas, permissões, capturas e cobertura
npx vitest run tests/unit/catracas-de-codigo.test.ts tests/unit/f189-central-de-ajuda.test.ts
# navegador
npx playwright test tests/e2e/f189-central-de-ajuda.spec.ts
```

**Escrever ou atualizar um guia:** criar `conteudo/ajuda/<slug>.md` com o cabeçalho e as quatro
seções (copiar um existente), apontar `abrir` e `telas` para as rotas, listar as `permissoes` do
catálogo, registrar as capturas em `capturas.json` e rodar `npm run ajuda:capturas -- <id>`.
**Mexeu numa tela que tem guia?** Rode também as capturas dela — é item do protocolo (§2 do
`AGENTS.md`), porque a catraca prova que a imagem existe, não que ela ainda é a tela. Tela
com conexão aberta (palco do sorteio, ranking ao vivo) declara `"espera": "load"`; tela que se
abre por um clique usa `"clicar"` (o script espera a navegação).

---

## 8. Dívidas Técnicas e Pontos de Atenção

- **Cobertura de telas: zerada.** As 28 telas que nasceram sem guia ganharam guia no complemento
  (§1.1) e a catraca não tem mais lista de exceção — tela nova do painel reprova sem guia.
- O ranking de reconhecimento repete "Nenhum parecer concluído neste evento ainda." (no cartão
  vazio e abaixo dele) — anterior a esta fase, visto na captura; não corrigido aqui.
- **Rótulos no texto do passo não são conferidos automaticamente** — só rotas, permissões, links e
  capturas. A defesa é o item do protocolo e a captura regenerada.
- **Estados vazios ligados ao guia**: planejado e não feito nesta fase; o "?" de cada tela cobre o
  caminho, mas o estado vazio ainda não aponta o guia.
- **Guias da instituição** (escritos pela própria instituição): adiado para depois do piloto, por
  decisão.
- As capturas usam os dados de demonstração de `ufba-demo`; um seed diferente muda as imagens.
- Nenhuma dívida quitada ou declarada: **38 abertas**.

---

## 9. Checklist de Aceite

- [x] Guias por perfil e por permissão, com trilha ordenada (41 guias, 10 perfis)
- [x] Busca sem acento, com trecho e destaque, também no `Ctrl+K`
- [x] Telas com capturas numeradas, geradas por script (56)
- [x] "?" contextual em cada tela, funcionando sem JavaScript
- [x] "Ver guias de outros perfis" com "Precisa do papel X"
- [x] Ajuda pública em `/ajuda`, sem guia de tela interna
- [x] "Isto ajudou?" com só a contagem, sem identificar a pessoa (ADR-684)
- [x] Catracas que prendem o guia ao sistema, e **toda tela do painel com guia** (87 de 87)
- [x] Protocolo de fase com "artigo da central criado/atualizado"
- [x] Celular, dois temas e acessibilidade (axe nas telas da central; larguras 375/800/1024)
- [x] Bateria completa com os números reais (§6)
- [x] Busca e guia dentro do painel "?", "Tentar novamente" e "Minimizar" (§1.2)
- [x] Motivo fechado do "Não", só contagem e nunca acima do número de "Não" (§1.2, ADR-684)
- [ ] Estados vazios ligando ao guia — fora desta fase (§8)
- [ ] Guias escritos pela instituição — depois do piloto, por decisão
