# Koveno

Plataforma SaaS multi-tenant para gestão de **eventos acadêmicos, corporativos e
comunitários** — da inscrição ao certificado, passando por submissão de trabalhos,
avaliação por pares e gamificação.

> **Estado:** FASES 1 a 17, 21 a 25, 29 a 174 concluídas · **F174 entregue** (**Antes do piloto: storage, worker e índices** — `storage:reconcile` só apaga o que tem dono conhecido, worker empacotado em imagem de 303 MB, relatório de índices e 3 redundantes removidos, `ADR-611` … `613`); **35 dívidas abertas** · **5568 testes** unitários/integração (380 arquivos) · **616 testes E2E** aprovados (+ 1 skip)
> · ESLint e `tsc` sem erros · isolamento multi-tenant provado contra o banco real
> (inclusive sob PgBouncer em modo transação) · métricas em `/api/metrics`, `audit_logs`
> particionada por mês · **quotas de plano aplicadas** (eventos, membros da equipe e
> **armazenamento**), com **ciclo de vida do membro** (trocar papéis e remover),
> **página pública editável** pela instituição com patrocínio, autoria, **biblioteca de
> mídia** com reaproveitamento, **janela de exibição** agendada no fuso do evento,
> **portal do palestrante** com convite (que aparece na área do próprio palestrante), materiais
> e certificado · **inscrição no EVENTO** que já inclui as atividades abertas, com
> programação editável (rótulos em português) · **credenciamento por crachá** (um crachá por
> pessoa, contexto da leitura, folha A4 e crachá na tela) · **central do participante**
> (diretório de todos os eventos, ficha 360, recados com caixa de entrada e panorama da
> instituição) · **resiliência de balcão e palco** (credenciamento offline-first em IndexedDB,
> modos estritos contra bipes duplos, edição imediata de anúncio no telão e controles de roleta)
> · **rotinas automáticas com painel de operação** (`/superadmin/rotinas`: histórico, saúde e
> "executar agora"), **inspeção antivírus** dos arquivos enviados (com o padrão em não
> inspecionar), **lote de certificados em ZIP** por evento e **aviso de decisão** ao proponente
> da chamada · **crachá em etiqueta adesiva** (PDF com a grade da folha em milímetros) e em
> **impressora térmica** (ZPL II, com dpi e medida do rolo) e **confirmação de vaga por ITEM**
> (cada exigência com o próprio estado, e a vaga confirmada quando as obrigatórias acabam)
> · **quadro de demandas internas do evento** (Kanban com colunas configuráveis, equipes com
> líder, prazo no fuso do evento, comentários com menção, avisos por e-mail e caixa de entrada,
> e o cartão movido por arrastar **ou** por formulário — o quadro funciona sem JavaScript)
> · **rubrica de avaliação com número livre de critérios** (até 12, na trilha e na chamada, com a
> chave derivada do rótulo e a FORMA congelada a partir do primeiro parecer — a régua da nota não
> muda debaixo de quem já avaliou)
> · **editor visual do certificado** (arte de fundo da instituição, texto montado com variáveis,
> posicionamento por arrastar **ou** por milímetro digitado — funciona sem JavaScript —, cinco
> modelos prontos para personalizar e o desenho **congelado** em cada certificado emitido)
> · **equipe do evento na página pública** (bloco que o organizador adiciona ou não, com o corpo
> lido das equipes reais — nome e equipe são do evento, foto e contato são da pessoa)
> · **toda imagem enviada é gravada em WebP** (convertida no servidor, com o original apagado, os
> dados da câmera fora e logotipo sem perda) e **a organização publica a foto do palestrante que
> não tem conta**, com declaração de autorização na trilha e a pessoa podendo trocá-la ou removê-la

---

## Índice

1. [O que a plataforma faz](#1-o-que-a-plataforma-faz)
2. [Stack](#2-stack)
3. [Requisitos](#3-requisitos)
4. [Instalação inicial (passo a passo)](#4-instalação-inicial-passo-a-passo)
5. [Stack completa em containers (com worker)](#5-stack-completa-em-containers-com-worker)
6. [Dados de demonstração (seed)](#6-dados-de-demonstração-seed)
7. [Usuários padrão do seed](#7-usuários-padrão-do-seed)
8. [Variáveis de ambiente](#8-variáveis-de-ambiente)
9. [Scripts disponíveis](#9-scripts-disponíveis)
10. [Testes](#10-testes)
11. [Documentação centralizada](#11-documentação-centralizada)
12. [Arquitetura em uma página](#12-arquitetura-em-uma-página)
13. [Segurança e isolamento multi-tenant](#13-segurança-e-isolamento-multi-tenant)
14. [Solução de problemas](#14-solução-de-problemas)
15. [Limitações conhecidas](#15-limitações-conhecidas)

---

## 1. O que a plataforma faz

| Domínio | Capacidade |
|---|---|
| **Multi-tenancy + RBAC** | Uma base, várias instituições isoladas por Row-Level Security; 11 papéis e 66 permissões, com acúmulo de papéis e troca de contexto sem perder a sessão |
| **Eventos e inscrições** | Eventos, atividades, salas, vagas sem superlotação (mesmo sob concorrência), lista de espera FIFO, landing pages públicas personalizáveis e **inscrição aberta**: quem se inscreve passa a ser participante da instituição (vínculo suspenso ou removido continua bloqueado). A inscrição pode ser **no evento** — e ela já inclui as atividades **abertas** (palestra, mesa-redonda), que não pedem inscrição própria e ignoram lotação — ou **por atividade** (minicurso, oficina), que continua com vaga e fila. A programação é **editável e excluível** pelo organizador (excluir só o cadastro nunca usado; com inscritos ou presença, a mensagem manda cancelar), e os tipos e situações aparecem **em português** |
| **Salas e vagas** | A sala tem **ciclo de vida próprio** na tela do evento: criar, **editar** e **excluir** (a exclusão é recusada enquanto alguma atividade a usa, com a contagem — a FK é `ON DELETE SET NULL` e sem a guarda a sala sumiria da programação em silêncio). A **capacidade é opcional**: em branco significa **sem limite**, e quem limita é a lotação da atividade. Com capacidade declarada, a sala passa a ser o **teto das vagas**: a atividade que não couber é recusada ao salvar, e a **reserva de vaga** (a mesma instrução atômica que impede superlotação sob concorrência) para no limite da sala — uma atividade sem vagas declaradas numa sala de 40 confirma 40, não mais. Reduzir a capacidade abaixo das vagas configuradas ou dos inscritos é recusado com o número. A página pública anuncia o limite **efetivo**, dizendo quando a sala é quem limita |
| **Submissão e avaliação** | Chamada de trabalhos por trilha, upload de PDF direto ao storage, revisão cega, rubrica com nota ponderada, conflito de interesse e decisão do comitê. O autor cria o rascunho e **cai direto na página da submissão** (anexar e enviar), **edita** título, resumo e palavras-chave enquanto ela não foi enviada — as regras do envio (resumo mínimo, 3 a 8 palavras-chave distintas) valem já na criação, com contagem em tempo real no campo — e pode **excluir os próprios rascunhos**: submissões enviadas são registro da avaliação e não se apagam |
| **Chamadas de propostas** | A chamada deixou de ser uma só e de servir apenas ao artigo: cada **chamada** tem o próprio TIPO (artigo, palestrante, minicurso, oficina, mesa-redonda, pôster ou outra atividade), o próprio texto e a própria janela. A organização **cria, publica e despublica** pela tela do evento, escolhe **trilha** (opcional: palestrante e minicurso não têm eixo temático), **cegueira** e **rubrica própria** (que vence a da trilha) e o **limite de propostas por autor NA CHAMADA**. A proposta é uma submissão — mesmo motor de pareceres, quórum e decisão — com **campos por tipo** (carga horária, público-alvo, minibiografia, formato…) validados no domínio; fora da ciência a trilha deixa de ser obrigatória e a ausência de anexo **avisa** em vez de bloquear. O **formulário é público** (leitura sem login; envio com conta criada no caminho, e o vínculo de participante nasce da proposta), e o bloco **"Chamadas de propostas"** da página pública é posicionado pelo organizador, lendo prazo e estado calculados no servidor. O **protocolo de aceite** fecha o ciclo: a decisão é do comitê e **criar a atividade na programação** (com a carga horária declarada) e **convidar o proponente como palestrante** (convite por e-mail, token mostrado uma vez) são **escolhas do organizador** |
| **Gamificação** | XP com livro-razão idempotente, cartas colecionáveis com raridade e foil, missões, ofensiva, níveis e prestígio |
| **Certificação** | PDF/SVG assinado (HMAC-SHA256), hash de integridade, QR Code e **validação pública sem login** |
| **O certificado é do evento (F86)** | O organizador escreve o **corpo** do documento — um gabarito com as **12 variáveis** canônicas, limite de **2.000** caracteres e prévia que mostra o pior caso —, o **modelo** tem endereço dentro do evento (com a posse do `eventId` validada e o desenho inválido denunciado) e a **régua de presença** virou política do evento: 50–100 % da carga, piso de 1–240 min, congelada no detalhamento do documento. O texto é resolvido **uma vez** na emissão e assinado; o hash dos modelos antigos **não muda** |
| **Credenciamento** | Check-in/check-out com carga horária real, por busca ou por leitor de QR Code |
| **Painel administrativo** | Eventos, salas, programação, trilhas, cartas, missões e certificados pela interface, com trilha de auditoria |
| **Sorteios** | Sorteio por evento, dia ou atividade, elegível apenas por **presença real**, com amostragem criptográfica, **suplentes**, **chance proporcional ao tempo de presença**, hash auditável, **prova de commit-reveal** (semente comprometida na criação e revelada na apuração), **registro de entrega do prêmio**, publicação opcional do resultado com nome mascarado, histórico paginado e prévia que acompanha o credenciamento ao vivo |
| **Operação de palco** | O sorteio no dia do evento: **desfazer** uma entrega marcada por engano exigindo o **motivo** (a posição continua sendo a ganhadora e a trilha guarda as duas pontas), **filtrar o histórico** por situação e período no fuso da instituição, **premiar N revisores** com o corte do ranking dito antes do clique, **endereço próprio** do resultado publicado (para projetar e compartilhar, com a prova da semente), **chave do cofre versionada** que gira sem invalidar compromisso publicado e **prévia ao vivo por SSE** — uma conexão por tela, com o polling mantido como caminho de volta declarado |
| **Palco e auditoria** | O sorteio no telão e a conferência pública: página de **palco** com o compromisso da semente visível ANTES da apuração, contagem de elegíveis ao vivo e revelação automática (com efeitos próprios, sem dependência nova); **link copiável + QR Code** na tela de sorteios; e **auditoria** que publica a lista de elegíveis na ordem do sorteio, assina o hash dela no resultado e refaz as três contas (semente, lista e reprodução) **no navegador de quem lê** — além da receita para conferir fora do site |
| **Sorteio ao vivo, em rodadas** | O sorteio deixou de ser um momento só: cada **rodada** tem o próprio compromisso de semente, o próprio **prêmio** (título e descrição) e o próprio **patrocinador** — anunciados no telão e no resultado, e **fora** do documento assinado (corrigir o texto do prêmio não invalida resultado publicado). **"Criar para o palco"** cria o sorteio sem apurar, para o telão existir antes do anúncio; **"Preparar próxima rodada"** publica um compromisso novo (revelar a semente de uma rodada não entrega as seguintes) e **"Sortear a rodada N"** apura. As **posições continuam** entre as rodadas (a entrega do prêmio é por posição) e **quem ganhou não concorre de novo** — no domínio, com o motivo dito na tela. O telão **rola uma roleta** com os nomes reais da lista publicada e para no ganhador; a auditoria e o resultado público passaram a ser **por rodada** |
| **Credenciamento por crachá** | Um **crachá por pessoa** no evento (código opaco, único, sem dado pessoal no QR), emitido individualmente ou **em massa** na área de crachás, impresso em **folha A4** (QR Code + código + nome, 8 por página) e disponível também no **crachá online** do próprio participante. O **modo monitor** lê o QR pela **câmera** do celular/computador (API nativa do navegador com decodificador local de reserva), por leitor USB ou digitando o código — escolhendo o CONTEXTO da leitura: **portaria** (chegada ao evento) ou **atividade** (frequência, com entrada, saída e minutos). Presença sem inscrição é registrada com aviso; a janela de credenciamento da atividade é respeitada; o crachá revogado identifica a pessoa e não vale; e quem esquece de registrar a saída é fechado no **fim da atividade**, pelo worker ou pelo painel |
| **Governança da plataforma** | Papel `SUPERADMIN` em escopo próprio (`PLATFORM`), provisionamento atômico de instituições, métricas consolidadas, suspensão com corte imediato de tráfego e **diretório público** de instituições em `/organizacoes` |
| **Central do participante** | A visão da **PESSOA**, que antes só existia por evento: **diretório** de todos os participantes da instituição (união de vínculo e inscrição) com busca, filtro por evento/certificado/presença e paginação; **ficha 360** com os eventos que a pessoa viveu, frequência e minutos, certificados, cartas, XP e toda a comunicação recebida; **recado** por e-mail **e** mensagem na **caixa de entrada** do participante (com marcação de lida por posse); **panorama** da instituição com taxa de comparecimento, minutos, certificados, cartas, XP e **série por evento**, recortada por período no **fuso da instituição**; e **exportação em CSV** com escape contra fórmula, teto de linhas e registro na trilha. A abertura da ficha entra na auditoria (`READ`) e o e-mail aparece **mascarado** na lista |
| **Identidade visual** | Sistema de design com tokens do `DESIGN.md` (superfícies, marca, estados, raridade), tipografia própria (Plus Jakarta Sans + Inter), **20 primitivos** em `@/components/ui`, shell de navegação agrupado por intenção, guia de estilo vivo em `/superadmin/design` e trava de teste que impede cor crua em código novo (dívida zerada na 11B: **nenhuma** cor crua ou tamanho arbitrário no código de interface) |
| **O topo único (F78)** | Toda tela começa pelo **mesmo `PageHeader`** — e ele é **Server Component**, então a padronização não criou ilha de cliente. O título é o `<h1>` no token de página (28px); o **`eyebrow` é o grupo de navegação** (Geral, Minha participação, Comitê científico, Operação, Plataforma), lido da **fonte única do menu**, e não o nome da instituição (a casca já o mostra); a **volta é derivada da trilha** ("Voltar para Painel"), com nome acessível, e não uma prop paralela; os `data-testid` de título e de descrição que o E2E lia migraram como slots. **81 das 96 páginas** foram migradas e **15 exceções** têm motivo escrito (tema do evento, heróis de marketing, página da casa e redirects). O `text-headline` — classe que não existia, usada em 4 telas que renderizavam o título em 16px — foi eliminado, e 6 telas que só tinham `<h2>` ganharam `<h1>`. A regra é presa por **catraca de fonte** (96 páginas) e por um **par de E2E de 12 telas** (1 `<h1>`, `header h1 === 1`, eyebrow `<p>` fora do `<h1>`); a dívida **H1** está fechada |
| **Operação e segurança** | Rate limit do login contado no **Redis** (vale entre instâncias), métricas no formato **Prometheus** em `/api/metrics` com token, log estruturado com redação de senha/e-mail, RLS criada pela própria migração, `audit_logs` **particionada por mês** e pool de conexões com **PgBouncer** em modo transação |
| **Rotinas automáticas** | As cinco rotinas da plataforma — **prazos de parecer**, **presenças em aberto**, **confirmação de vaga**, **inspeção de arquivos** e **partições da auditoria** — abrem e fecham um registro em `job_runs`: o painel `/superadmin/rotinas` mostra **cadência em português, saúde, última passada, resultado e o motivo da falha**, com histórico das 40 execuções mais recentes e o botão **"Executar agora"** (que enfileira para o worker). A mesma linha que registra é a **exclusão mútua** (índice único parcial, e não advisory lock: o PgBouncer em modo transação não preserva lock de sessão) e execução órfã é encerrada como falha em meia hora, para a rotina nunca travar para sempre |
| **Segurança dos arquivos** | Todo arquivo enviado por gente de fora (submissão e material de palestrante) pode passar por **inspeção antivírus** antes de ser servido: `INFECTED` **nunca** é servido (nem com a inspeção desligada depois), `PENDING` só é bloqueado enquanto a inspeção está ligada, e falha do antivírus **não é veredito** (o arquivo continua pendente). O driver padrão é **não inspecionar** — os arquivos nascem `SKIPPED`, são servidos e a tela diz que não houve inspeção. ClamAV sobe em perfil próprio (`--profile av`) e a ameaça fica na trilha |
| **Lote e avisos** | Os **certificados de um evento** baixam em um **ZIP** montado em fluxo (um PDF por vez, sem carregar o lote em memória), com o nome `<código>-<nome>.pdf`, contagem dos que ficaram de fora e registro na trilha (`EXPORT`); e o **proponente de uma chamada é avisado da decisão** (aceita, recusada ou ajustes solicitados) por **e-mail e na caixa de entrada**, com o parecer do comitê e uma chave por decisão — pedir ajustes e depois aceitar são dois fatos, dois avisos |
| **Planos e quotas** | Planos FREE/STARTER/PROFESSIONAL/ENTERPRISE com quotas de eventos, **membros da equipe** e **armazenamento**; troca de plano e edição de quotas pelo painel de governança (com aviso quando a nova quota fica abaixo do uso); as **três** quotas **recusam de verdade** — e o público de evento, que ganha acesso automático na inscrição pública, **não** consome a quota de membros |
| **Ciclo de vida do membro** | A tela de equipe passou a **operar** o vínculo: trocar os papéis de um membro (checkboxes com os papéis de instituição, gravados de uma vez) e **remover** — remoção **lógica** (`REMOVED`), com **todas** as concessões revogadas em qualquer escopo e a quota liberada; o histórico de quem fez o quê continua legível. Ninguém remove o próprio acesso, e o **último proprietário ativo** não pode ser removido nem rebaixado — a recusa vem escrita. O diálogo **avisa** quando a pessoa tem inscrições, porque o vínculo é único por (instituição, pessoa) |
| **Gamificação (conquistas)** | Cartas por gatilho, incluindo os dois de **marco** que só existiam no catálogo: `EVENT_ATTENDANCE_FULL` (presença em todas as atividades exigidas, concedida no check-out que fecha a última) e `REVIEWER_TOP` (revisor destaque premiado por ranking de pareceres, com piso lido da própria carta) |
| **Página pública e patrocínio** | A instituição **monta a própria vitrine**: página que nasce como rascunho e só vai ao ar quando publicada, 13 tipos de bloco com conteúdo validado por tipo no domínio (destaque, texto, agenda, palestrantes, trilhas, chamadas de propostas, patrocinadores, perguntas frequentes, galeria, contagem, local, chamada de inscrição e HTML exibido como texto), ordem ajustável, blocos ocultáveis, composição sugerida, **tema visual** (cores, tipografia, densidade, cabeçalho e animação) e **capa e logotipo por upload** direto ao storage — com allowlist de tipo e verificação da assinatura real do arquivo (SVG recusado por poder conter script). **Patrocínio** com cotas, ordem de exibição, limite de vagas aplicado na transação e documento fiscal mascarado |
| **Vitrine do patrocínio** | Cada cota define **a cor e o tamanho da logo** na página pública (Pequena · Média · Grande · Destaque), com **prévia do cartão** no próprio formulário e amostras de cor como atalho — o campo aceita hexadecimal e `oklch()` e funciona sem JavaScript. A página desenha **uma faixa por cota**, com marcador na cor, descrição e **cartões tingidos**; a cor entra como **tom** (a cor cheia fica no marcador, nunca atrás de texto) e o nome é dimensionado pela escala quando o patrocinador ainda não tem arquivo de logo |
| **Experiência do patrocinador** | O patrocinador ganha **área própria** — e é o **vínculo**, não o papel, que decide o que ele vê: por **convite com token** (guardado como hash, aceito pelo e-mail da conta) ou por **vínculo direto** de quem já tem conta. Lá dentro é **só leitura**: cota, benefícios, valor e vigência do contrato, os **QR codes do estande** e os contatos autorizados. O **QR** (código público de 8 caracteres, criado pela organização com XP por visita, carta opcional e prazo de autorização de 1 a 365 dias) **sai como imagem pronta para imprimir** — na tela do organizador **e** na do patrocinador, com o endereço absoluto à vista e **download em PNG (para imprimir na hora) e SVG (para cartaz, sem serrilhar)** — credita **XP e/ou carta uma vez por pessoa** e, na mesma leitura, a pessoa escolhe **autorizar** ou **registrar sem compartilhar**: **a recompensa não depende da resposta** (consentimento não é pedágio, LGPD art. 8º §3º). Com autorização, o patrocinador recebe **nome e e-mail, e nada mais**, com o texto lido gravado, prazo e **revogação em um clique** na tela "Meus compartilhamentos" do participante |
| **Catálogo de gamificação** | Carta e missão **editáveis e excluíveis** pela tela (a exclusão é **lógica**, com trilha). Excluir carta a tira do catálogo e **para de concedê-la**, mas ela **continua no álbum de quem a ganhou** — conquista não se apaga; e a carta que é **prêmio de missão ou de QR de patrocinador** recusa a exclusão com a contagem, porque a promessa em vigor não pode ficar sem prêmio. A missão excluída sai das duas listas e **preserva progresso e XP resgatado**, com o número dito no diálogo. E os fatos que a gamificação não enxergava passaram a valer: **inscrição confirmada** (30 XP, nas três portas — inscrição, promoção da lista de espera e confirmação de vaga), **certificado emitido** (50 XP por documento), **sorteio ganho** (0 XP e a carta de "sorteado": o prêmio já é a recompensa) e a **proposta de chamada**, que agora paga o mesmo que o artigo ao enviar e ao ser aceita. O formulário de missão só oferece as origens que **algum caminho do sistema emite** |
| **Carta premium e compartilhamento** | A carta colecionável ganhou **palco 3D**: arrastar gira, o brilho holográfico segue o ponteiro, o **verso** mostra a ficha da conquista (gatilho, data, variante, cópias) e há **Luz e brilho**. A apresentação é **dado da carta** (`holo`, `sheen`, `tilt`, arte do verso) e a **variante foil acende o brilho sozinha**. O participante **compartilha a carta** em WhatsApp, X, LinkedIn, Telegram e e-mail: o link público (`/t/<slug>/carta/<token>`) abre **só aquela carta** — sem exigir perfil público —, é **revogável**, tem **imagem de prévia** gerada no servidor e mostra o nome pela régua do perfil público (nome privado vira `@handle`). O efeito é enfeite: **sem JavaScript** e com movimento reduzido a carta e a ficha continuam na página || **Perfil público do participante** | A pessoa ganha **endereço próprio** (`/t/<slug>/u/<handle>`) e decide **o que** aparece e **para quem** — **dezesseis campos**, cada um com três níveis (`qualquer pessoa na internet` · `só quem participa desta instituição` · `só eu`), com padrão conservador: identidade, nível, cartas em destaque, certificados, interesses, links e contagem de eventos são públicos; **XP, dias seguidos, coleção, lista de eventos e posição relativa** só para quem participa; **e-mail e redes sociais (LinkedIn, Instagram, GitHub e YouTube) nascem FECHADOS**; **diretório e buscadores nascem desligados**. O pacote é montado **campo a campo** com allowlist testada, e **perfil todo privado responde 404** (nunca "existe, mas você não pode ver"). A página **só existe onde a pessoa participa** — o `user` é global e a RLS não o protege, então o `@handle` não é janela para dentro de casa alheia. O `@handle` é **global**, único sem diferenciar maiúscula, com reservadas (rotas da plataforma) e **30 dias entre trocas**; publicar **não dá XP** (consentimento não é pedágio) e a trilha guarda a **decisão** (quais campos foram divulgados), nunca a bio. A mesma tela quita a **E35**: o nome completo no resultado público do sorteio passa a ser uma escolha |
| **Exportação com marca d'água e prazo** | Exportar dado pessoal (diretório de participantes e contatos de patrocinador) deixou de ser um link que baixa o arquivo: virou um **PEDIDO** com **prazo de 24 horas**. O arquivo sai com **marca d'água** — autor, instituição, filtros e validade no topo **e o autor em CADA linha**, para a cópia de uma linha continuar dizendo de onde veio. O download exige **sessão** e reconfere a permissão do tipo, a exportação é **revogável** e a tela lista as **exportações recentes** com prazo e contagem. **O arquivo não é guardado**: o que expira é o direito de baixar de novo, e cada download entra na trilha |
| **Trilha de identidade** | Os fatos globais de segurança da conta — **senha**, **segundo fator**, **códigos de recuperação**, **troca de e-mail**, **sessões encerradas** e **redefinição de senha** — passaram a ter trilha própria (`identity_audit_logs`), numa tabela **sem `tenantId`** e **sem privilégio para a role de runtime**: quem lê é o painel de plataforma. O SuperAdmin vê tudo em **`/superadmin/auditoria`** (com filtros por pessoa, tipo e período) e a própria pessoa vê o histórico dela em **`/conta`** → "Segurança e acessos". Senha, token, código e semente TOTP **nunca** entram na trilha || **Equipe do evento na página pública** | O organizador ganha o bloco **"Equipe do evento"** e escolhe **se ele entra ou não** na página — o corpo é a **equipe real do evento** (as mesmas equipes que organizam as demandas internas, FASE 38), lida na renderização: quem sai da equipe sai da página. Cada cartão traz a foto (ou as **iniciais**), o nome e a **etiqueta do nome da equipe** embaixo da foto — "Presidente", "Programação", "Logística e Infraestrutura / Mostra" quando a pessoa está em duas —, com o **líder primeiro** e ordem estável. **Nome e equipe são informação do evento; foto e contato são da pessoa**: e-mail, LinkedIn, Instagram, GitHub e YouTube só saem quando ela autoriza o campo **"E-mail e redes sociais"** no próprio perfil (que nasce desligado), e o mesmo interruptor acende o contato **no perfil e no cartão da equipe**. Equipe desativada não aparece, e **quem perdeu o vínculo com a instituição sai da vitrine** |
| **Correção e confiabilidade (mutirão F50)** | Onze dívidas quitadas de uma vez: **sair da equipe sem perder a área de participante** (ação "Converter em participante" — o vínculo vira `PARTICIPANT` e as inscrições, certificados e cartas continuam acessíveis); **cancelar devolve o XP** da vaga (estorno no livro-razão, idempotente) e **quem cancelou pode voltar a se inscrever**; o **prazo de confirmação não passa do início da atividade**; o **upload confere o checksum do STORAGE** (corpo divergente é recusado pelo próprio MinIO); o **congelamento da rubrica da trilha** conta só quem avalia por ela; e a **suíte de credenciamento roda caso a caso** (sem depender de ordem) |
| **Acessibilidade e operação sem JavaScript (mutirão F50)** | **Portão WCAG AA** com `@axe-core/playwright` em seis telas públicas e autenticadas, isenção **por nó** e catraca de isenções; **teclado** onde só havia ponteiro (reordenar dentro da coluna do quadro de demandas com `Alt`+setas, mover a caixa do certificado com setas de 1 mm e `Shift` de 10 mm); o **quadro de demandas** passou a ter **janela por coluna** com aviso "mostrando N de M"; e a **ação em linha sem JavaScript** virou teste (medido: o clique vira POST) || **Toda imagem enviada vira WebP** | O arquivo entra no formato que o organizador tem (PNG, JPEG, WebP ou AVIF) e é **guardado em WebP**, convertido **no servidor** na confirmação do upload — o cliente não decide o formato do acervo, e o objeto enviado é **apagado** depois. A codificação é por finalidade: **foto** com perda calibrada e teto de pixels (foto do palestrante 512 px, capa 1920 px, galeria 2560 px — nunca amplia) e **logotipo sem perda**, porque marca tem borda de letra. Os **metadados da câmera (data e local) não são publicados** e a orientação do EXIF é assentada nos pixels. A tela mostra o que ficou gravado e **quanto economizou** ("620 KB — 74% menor"), e o acervo mostra o formato de cada imagem. A conversão é também a **validação de conteúdo**: o arquivo é decodificado, então HTML disfarçado de PNG não passa (e o objeto é removido). Imagem **animada** é recusada com o motivo, em vez de achatada num quadro, e uma imagem que declare pixels demais é recusada pelo cabeçalho, antes de alocar memória. A **arte de fundo do certificado continua JPEG** — PDF não embute WebP |
| **Alcance rápido e fechamento da F49 (mutirão F51)** | Onze dívidas: **trocar a trilha do rascunho** pela tela (liberado só enquanto nada depende dela — nem parecer, nem atribuição); **filtros no acervo de mídia** aplicados no banco (texto, tipo, evento, em uso × sem uso); **arquivados do catálogo de gamificação** com restauração e a data/autor da exclusão; **conferência de certificados em lote** em `/validar/lote` (até 50 códigos, motivo por linha); **ordem manual das equipes** na vitrine (por equipe, líder primeiro); **o link da carta com prazo opcional e contador de acessos**; a **lista de exportações mostrando QUEM baixou**; **interruptor do telão** do sorteio; **avisa e confirma** o QR repetido do patrocínio; **categoria do crachá** com cor do tema e faixa (mais a escolha da lente no balcão); e a **declaração de autorização da foto** guardada com texto, versão, canal e data |
| **Integridade de certificado (F51, defeito real)** | O veredito público passou a considerar a **assinatura**: conteúdo alterado no banco deixa de ser "autêntico" e o **download é recusado** — antes a tela de um código aprovava o que a conferência em lote reprovava. Certificado **sem** assinatura gravada (anterior à F6) não é acusado de adulteração: é "não verificável" || **Foto do palestrante sem conta** | Quem vem de fora costuma nunca entrar na plataforma — e até aqui isso significava vitrine sem foto, sem que a organização pudesse resolver. Agora a organização **envia a foto** no cadastro **e na edição** da ficha (que passou a existir), marcando a **declaração de autorização**, exigida pelo serviço e registrada na **trilha** com autor e hora. A **origem da foto é dado** (`ORGANIZATION` × `SPEAKER`): o portal avisa quando a imagem não foi a pessoa que enviou e oferece as duas saídas — **trocar** ou **remover** (a remoção passou a existir nos dois lados). Corrigir o nome **não apaga** a foto (campo ausente preserva; campo vazio apaga), e a ficha mostra "Foto publicada pela organização" enquanto a vitrine exibe a imagem como qualquer outra |
| **Minha conta** | Área **global** (`/conta`) — a identidade vale em qualquer instituição e existe mesmo para quem não tem vínculo. Reúne **dados** (nome; e-mail com **confirmação no endereço novo** e a senha atual como prova; **foto**), **senha** (trocar com a atual — encerrando as outras sessões — ou **criar**, para quem entrou por convite e nunca teve senha), **segundo fator** (aplicativo autenticador com QR gerado no servidor, **10 códigos de recuperação** de uso único, desligamento exigindo a senha) e **dispositivos conectados** (navegador e sistema legíveis, "este dispositivo", encerrar uma ou todas as outras) |
| **Esqueci minha senha** | Link na tela de entrada, **página de pedido** e **página de nova senha** — o envio existia desde a FASE 15, mas o link do e-mail caía em 404: não havia tela nenhuma. A resposta ao pedido é **a mesma exista ou não a conta** (não é oráculo de quem tem cadastro), o link vale 60 minutos e só serve uma vez, e a redefinição **encerra as sessões abertas**. Com o segundo fator ligado, entrar passa a exigir o código do aplicativo **ou um código de recuperação**, no mesmo campo |
| **Autoria de trabalho** | Coautores editáveis antes do envio, com **ordem de crédito** (a ordem da tela é a ordem de citação), autor correspondente único, ORCID validado e vínculo automático de conta dentro da instituição — o nome de quem tem conta vem do perfil |
| **Operação do conteúdo** | **Pré-visualização** do rascunho antes de publicar (o mesmo componente da página pública, em rota autenticada com selo de estado), **publicação agendada** que entra no ar sozinha na data marcada, **histórico de versões** com restauração (20 por página, sem gravar versão idêntica), **imagem enviada direto do computador** também para a galeria, e **cópia de patrocinador** de outra edição com cota casada pela categoria e cadastro oculto |
| **Mídia e agendamento** | **Biblioteca de mídia** da instituição (`media_assets`, com RLS): todo envio registra autor, tamanho, tipo, checksum e finalidade, a **mesma imagem** é reaproveitada em vez de duplicar o objeto e a exclusão **confere o uso** antes de apagar — recusando com a lista de onde a imagem aparece. **Janela de exibição**: a página entra no ar e **sai sozinha** na data de término (decidido na leitura, sem agendador), com estado próprio para "configurada, publicada e fora do prazo". As datas são digitadas e lidas no **fuso do evento** (o mesmo do rodapé da página), com conversão correta em horário de verão. O patrocinador **copiado** de outra edição guarda a origem e pode ser **sincronizado** — propagando só os dados da empresa e preservando cota, contrato e vigência |
| **Comunicação segmentada (F67)** | **Mala direta por FATOS, não por lista de ids**: o catálogo de **15 condições** (rótulo, parâmetros e frase explicativa) compõe a seleção com um "exceto quem…", e a composição **RECUSA** quando a definição não é a que o organizador pediu — lista vazia, parâmetro inválido ou exclusão inválida (o `E` vazio selecionaria a instituição inteira). A aba **"Segmentos"** monta tudo num formulário `GET` (o resultado é um endereço que se manda para o colega conferir), mostra a **contagem antes do envio**, as frases com o **nome no lugar do uuid** e a prévia **mascarada** pela ocultação da F60, e dispara em **lotes** pelo outbox da FASE 15, com limite de ritmo e reserva com validade. O corpo é **personalizado por destinatário** (`{nome}`, `{instituicao}`, `{evento}`), e **todo e-mail de campanha leva o descadastro daquela pessoa** — token determinístico, página sem login que diz o que para e o que **continua chegando**, e o caminho de volta |\n| **Comunicação** | **E-mail transacional de verdade** (Resend) com fila, tentativas e um **outbox** (`email_messages`) que guarda o que foi enviado antes de sair: assunto, HTML e texto, destinatário, situação, driver e o motivo da falha. **Vinte e três** mensagens em templates puros — confirmação de e-mail, **troca de e-mail**, redefinição de senha, **convite de equipe**, avaliação atribuída, prazo de parecer (aviso e vencimento), carta conquistada, certificado emitido, **recado ao participante**, **proposta recebida**, **convite de palestrante** (com o link do portal e validade de 14 dias), os cinco avisos de **confirmação de vaga**, a **decisão da proposta** e os quatro de **demanda interna**. A instituição **convida a própria equipe** pela tela de equipe (o convite não ocupa vaga no plano; o vínculo nasce no aceite, onde a quota é conferida), acompanha tudo em **Comunicação** e a pessoa confirma o próprio endereço numa página própria. **O padrão é não enviar**: sem `EMAIL_DRIVER=resend` declarado, o e-mail é registrado e não sai da máquina |
| **Portal do palestrante** | O palestrante é uma **pessoa da instituição** (não uma linha da atividade): a organização cadastra nome, e-mail, instituição e minibiografia, **vincula a uma ou mais atividades** com o papel de cada uma ("Keynote" na abertura, "Instrutor" no minicurso) e recebe um **código de convite** (guardado apenas como hash) para entregar a ele. Com o código — ou pelo painel, quando o e-mail confere — o palestrante **assume o perfil** e passa a editar bio, foto, redes e afiliação, publicar **materiais de apoio** (slides, apostilas, links) com visibilidade por material (**aberto**, **só inscritos** ou **rascunho**) e escrever a ementa detalhada da própria atividade. O convite pendente **aparece na área do palestrante** (e no menu, como "Convite de palestrante") assim que ele entra com a conta daquele e-mail — sem depender do link. A **vitrine pública** mostra foto, bio e atividades de cada um, com ficha individual; e a **ficha da atividade** destaca quem ministra e libera o download conforme a inscrição. O **certificado de palestrante** sai pelo próprio portal, somando apenas as atividades **efetivamente ministradas** — exige evento encerrado e credenciamento registrado no balcão |
| **API de leitura do evento (F72)** | **API `/api/v1` por evento, somente leitura**, para um site externo consumir o que já está publicado: evento, programação, palestrantes, patrocinadores e chamadas. A projeção é a **MESMA da página pública** (`getPublicEventView`) e uma catraca de importação impede uma segunda consulta; a chave é **por evento, selada** (AES-256-GCM, o organizador reexibe, o banco sozinho não abre) e revogável, com 401 uniforme. As respostas têm **ETag/304** (o `generatedAt` fica fora do hash), `Cache-Control: public, max-age=60` com **`Vary: Authorization`**, CORS aberto e **120 req/min por IP**. As seções (palestrantes, patrocinadores, chamadas) nascem **desligadas** e respondem 404 quando desligadas; a tela do organizador mostra o estado, a prévia pela rota real e funciona **sem JavaScript** |
| **Proposta com anexo (F74)** | A proposta científica deixou de ser um **beco**: a página da chamada diz, **antes do formulário**, que o envio exige o PDF anonimizado e que o rascunho se completa na área do autor; a recusa `NOT_READY` devolve o `submissionId`, a tela oferece um **link real** para o rascunho e o sucesso redireciona para a página da submissão. A **posse do upload** é conferida no servidor nas duas etapas (`NOT_OWNER`, antes do `inspectObject` — o caminho de integridade apaga o objeto) e a página `/submissoes/<id>` confere o autor (404 uniforme). Rascunho **não é proposta recebida**: lista, contagem, selo e limite leem a MESMA régua, rascunho com arquivo é "em andamento" à parte, e o lote tem **teto de 5** por autor por chamada (a quota da F21 é compartilhada). A fila mostra **o que foi enviado** — inclusive recusada e retirada — com o **status na linha**. A cegueira **herda da trilha** (`null` = herdar; o último degrau é o padrão do tipo), o anúncio lê a cegueira efetiva e o `isBlind` da atribuição alinha; o **seed mantém a chamada de minicursos `false`** (a migração não faz backfill — herdar é escolha do organizador). A E46 foi **re-escopada**: o anexo inline na página pública continua fora (decisão A; custo de B registrado) | ADR-360 … 362 |
| **O refactor que mede antes (F75)** | A fase começou com uma **revisão externa** e terminou com os números **medidos** no lugar dos prometidos. **(1)** As guardas: eram **21** (não 17); migraram **16** para `guardAction` e a da `registration` ganhou um wrapper de tradução, com as **4 exceções declaradas e motivadas** no código — e saíram **760 linhas líquidas**, não 1.500. A rede veio **antes**: **66 casos** de caracterização (permitido × recusado, com a mensagem da casa) escritos contra o comportamento de hoje, verdes **sem uma linha mudar** na migração, mais um catálogo que reprova a guarda nova **com a instrução** de usar `guardAction`. **(2)** Os serviços: as **regras já estavam no domínio**; o que saiu foi a **LEITURA** — **2.324 linhas** (1.857 do sorteio, 467 da inscrição) em três irmãos — e a **escrita ficou** porque compartilha **uma** transação (`cancelRegistration` libera a vaga, decrementa e promove o próximo no mesmo `tx`), com **catraca por AST** que proíbe verbo de escrita e transação própria em quem recebe `tx`. **(3)** O desempenho: `loading.tsx` **não** melhora TTI e, em rota de **27–57 ms**, o esqueleto é flash — o ganho real era o **contexto duplicado**, agora **2 + 2 → 1 + 1** por render (a guarda devolve o que já leu, sem `cache()`), com o veredito honesto de que a diferença em **HTTP é ruído** (a dispersão medida, 27–68 ms, engole os ≈8 ms). **(4)** As páginas que não existiam: `error.tsx` e `not-found.tsx` **por área** (a casca autenticada, a área pública da instituição e a raiz/plataforma), com as **frases no domínio** (404 **uniforme**, sem revelar existência de recurso privado; erro **sem** detalhe técnico e **sem** culpar a pessoa), `error.tsx` **client component** com `reset` de verdade, **um `<main>` por tela** e o portão **WCAG AA** medindo as duas superfícies | ADR-363 … 365 |

---

## 2. Stack

| Camada | Tecnologia |
|---|---|
| Aplicação | Next.js 16 (App Router, Server Components, Server Actions, Route Handlers) · React 19 |
| Arquitetura | Clean Architecture / DDD adaptado ao Next.js (domínio puro, aplicação, infraestrutura) |
| Banco | PostgreSQL 18 com **Row-Level Security** · Prisma 7 (driver adapter `pg`) |
| Cache e filas | Redis 8 · BullMQ (geração de certificados e entrega de e-mails) |
| Storage | MinIO (S3-compatível), buckets privados com URLs pré-assinadas |
| Interface | Tailwind CSS 4 · Shadcn/UI (primitivas) · Lucide · Canvas Confetti |
| Autenticação | Better Auth 1.7 + adapter Prisma |
| E-mail | Resend (API oficial) atrás de um driver com modo `log` para desenvolvimento e teste |
| Qualidade | Vitest · Testing Library · Playwright |
| Infra | Docker · Docker Compose multi-stage |

---

## 3. Requisitos

| Requisito | Versão | Observação |
|---|---|---|
| Node.js | **≥ 24** | `package.json` declara `engines.node` |
| npm | ≥ 10 | os comandos deste README usam `npm` (o projeto versiona `package-lock.json`) |
| Docker + Compose | Docker Desktop recente | precisa estar **em execução** |
| Portas livres | 3000, 5432, 6379, 9000, 9001 | configuráveis em `.env` |

---

## 4. Instalação inicial (passo a passo)

```bash
# 1. Variáveis de ambiente
cp .env.example .env
#    O .env.example já traz valores funcionais para desenvolvimento local.
#    Leia a seção 8 antes de subir para qualquer ambiente compartilhado.

# 2. Dependências
npm install

# 3. Infraestrutura (PostgreSQL, Redis, MinIO + provisionamento de buckets)
docker compose up -d
docker compose ps          # aguarde os três serviços como "healthy"

# 4. Banco: migrações, RLS, verificação do contrato, prova de isolamento e seed
npm run db:setup

# 5. Aplicação
npm run dev                # http://localhost:3000
```

O que o passo 4 faz, em ordem:

| Comando interno | O que garante |
|---|---|
| `db:migrate` | aplica as migrações e regenera o cliente Prisma |
| `db:rls` | (re)aplica as policies de Row-Level Security — **rode sempre que criar tabela com `tenantId`** (desde a FASE 13 elas também vivem em migração: um banco novo nasce íntegro com `db:migrate:deploy`) |
| `db:verify` | falha se alguma tabela de tenant (ou partição) estiver sem RLS/policy ou se a role de runtime puder ignorar a RLS |
| `db:verify:isolation` | executa **9 ataques** reais de isolamento entre instituições |
| `db:seed` | popula os dados de demonstração (seção 6) |

**URLs depois de subir:**

```text
Aplicação .......... http://localhost:3000
Landing pages ...... http://localhost:3000/t/ufba-demo/eventos
Console do MinIO ... http://localhost:9001   (eventflow_minio / eventflow_minio_secret)
Subdomínios ........ http://ufba-demo.lvh.me:3000/eventos   (ROOT_DOMAIN=lvh.me)
```

---

## 5. Stack completa em containers (com worker)

Na FASE 6 a geração de certificados passou a rodar em um **worker BullMQ** separado.
Para exercitar esse caminho (e rodar os E2E), suba a stack completa:

```bash
docker compose --profile app up -d --build
docker compose --profile app ps
docker logs eventflow-worker --tail 30     # fila "certificates"
# O worker roda EMPACOTADO (FASE 174): `dist/worker/index.mjs` + o `sharp`, imagem de ~300 MB.

# Opcional (FASE 13): pool de conexões PgBouncer, porta 6432
docker compose --profile pooler up -d pooler
npm run db:verify:pooling                  # prova que o contexto de tenant não vaza
```

> **Atenção:** se o `--build` falhar, o Compose **mantém o container anterior no ar**.
> Um `docker compose ps` mostrando "healthy" não prova que a imagem é a nova. Confira
> com `docker images | grep eventflow/web` antes de concluir que o código subiu.

---

## 6. Dados de demonstração (seed)

`npm run db:seed` recria **dois** tenants de demonstração de forma idempotente
(remove e recria os dados identificados pelos slugs/e-mails do seed).

### Instituições

| Slug | Nome | Fuso |
|---|---|---|
| `ufba-demo` | Universidade Federal da Bahia | America/Bahia |
| `fiocruz-demo` | Fundação Oswaldo Cruz | America/Sao_Paulo |

### Conteúdo criado

```text
Eventos ......... 2 (Congresso de Tecnologia e Educação 2026 · Simpósio de Saúde Coletiva 2026)
Salas ........... 2 no congresso (Auditório 300 lugares · Sala de Oficinas 40)
Atividades ...... 4 (no congresso: abertura e minicurso Rust — 30 vagas + lista de
                  espera — e mesa-redonda; no simpósio: palestra de epidemiologia).
                  Abertura e a palestra do simpósio são ABERTAS a todos os inscritos
                  do evento (sem inscrição individual); mesa-redonda e minicurso
                  seguem com inscrição por atividade)
Chamada ......... 1 trilha "Tecnologia Educacional": rubrica de 4 critérios (pesos 3/3/1/1),
                  2 pareceres exigidos, aceite ≥ 70, rejeição < 45, revisão cega.
                  E 2 CHAMADAS DE PROPOSTAS publicadas (palestrantes, sem trilha, e
                  minicursos, com rubrica própria de 5 critérios de oficina), com 1
                  proposta de minicurso recebida (protocolo impresso no seed)
Revisores ....... 2 perfis: Bruno declara a UFBA (gera conflito no painel do comitê)
                  e Diego é de outra instituição (candidato elegível)
Gamificação ..... 7 cartas (comum → mítica; duas com tiragem limitada de 50 e 10),
                  6 missões e 9 fatos de XP — Ana com 700 XP/nível 5/2 cartas,
                  Bruno com 920 XP/nível 5/3 cartas (1 foil)
Certificação .... presença medida de 240 min (Bruno) + 1 trabalho aceito (Ana)
                  e 2 certificados emitidos, com código e PDF válidos.
                  E 1 MODELO VISUAL de certificado para o minicurso, criado a partir
                  do "Clássico institucional" (o certificado do Bruno nasce com ele;
                  a arte de fundo é da instituição e o editor está em
                  /t/ufba-demo/administracao/certificados/modelos)
Página pública .. 6 blocos publicados no congresso (texto, trilhas, perguntas
                  frequentes, chamada de inscrição, chamadas de propostas e
                  patrocinadores), tema próprio e 2 cotas (Ouro e Prata) com 3
                  patrocinadores — cores e tamanhos diferentes (FASE 41)
Conteúdo ........ 11 versões no histórico da página do congresso (restauráveis no
                  editor) e a página do simpósio com JANELA completa — entra no ar
                  em 7 dias e sai sozinha em 21 (datas no fuso America/Bahia)
Mídia ........... acervo da instituição com as imagens de capa, logotipos e galeria
                  registradas (autor, tamanho, checksum e uso por imagem)
Palestrantes .... Bruno como palestrante do minicurso de Rust (perfil, vínculo com a
                  atividade, conta vinculada e 1 material público de apoio)
Patrocinador .... 1 QR de estande no patrocinador Ouro (80 XP por visita, autorização de
                  90 dias) — o endereço público sai no fim do seed (FASE 42)
```

Os **códigos de validação** dos certificados são aleatórios a cada execução e são
impressos no fim do seed:

```text
Certificação (FASE 6):
  Bruno (minicurso): CERT-XXXXXXXX (emitido) · http://localhost:3000/validar/CERT-XXXXXXXX
  Ana (autoria):     CERT-YYYYYYYY (emitido) · http://localhost:3000/validar/CERT-YYYYYYYY
```

Abra a URL em uma **janela anônima**: a validação pública funciona sem login.

### Percursos de demonstração

```text
Painel público ..... /t/ufba-demo/eventos
Landing do evento .. /t/ufba-demo/eventos/congresso-2026
Inscrição no evento  /t/ufba-demo/eventos/congresso-2026/inscricao   (inclui as atividades abertas)
Inscrição .......... /t/ufba-demo/eventos/congresso-2026/atividades/minicurso-rust
Submissões ......... /t/ufba-demo/submissoes        (autor)
Revisões ........... /t/ufba-demo/revisoes          (revisor)
Comitê ............. /t/ufba-demo/comite            (presidente do comitê)
Conquistas ......... /t/ufba-demo/conquistas        (XP, missões, ranking)
Cartas ............. /t/ufba-demo/cartas            (álbum)
Certificados ....... /t/ufba-demo/certificados
Credenciamento ..... /t/ufba-demo/credenciamento    (equipe: busca e leitor de QR)
Painel admin ....... /t/ufba-demo/administracao     (gestão, quotas de uso + trilha de auditoria)
Equipe ............. /t/ufba-demo/administracao/equipe       (convidar, trocar papéis, remover)
Comunicação ........ /t/ufba-demo/administracao/comunicacao  (caixa de saída do e-mail)
Convite de equipe .. /t/ufba-demo/convite?codigo=<TOKEN>     (aceite; público, autenticado)
Confirmação de e-mail /verificacao                            (resultado do link)
Sorteios ........... /t/ufba-demo/administracao/eventos/<id>/sorteios
Editor da página ... /t/ufba-demo/administracao/eventos/<id>/pagina
Pré-visualização ... /t/ufba-demo/administracao/eventos/<id>/pagina/previa
Patrocínio ......... /t/ufba-demo/administracao/eventos/<id>/patrocinadores
Chamadas de propostas /t/ufba-demo/administracao/eventos/<id>/chamadas   (criar, publicar, rubrica)
Chamada pública .... /t/ufba-demo/eventos/congresso-2026/chamada/chamada-palestrantes
Validação pública .. /validar/<código>              (sem login)
Diretório público .. /organizacoes                  (sem login: todas as instituições)
Área do patrocinador /t/ufba-demo/patrocinador      (só leitura; por vínculo com o patrocinador)
Leitura do QR ...... /t/ufba-demo/patrocinio/<código>   (sem login; o código sai no seed)
Meus compartilhamentos /t/ufba-demo/meus-compartilhamentos  (participante revoga o contato)
Governança ......... /superadmin                    (só SuperAdmin; 404 para os demais)
Instituição suspensa /instituicao-bloqueada?slug=<slug>
```

---

## 7. Usuários padrão do seed

> ### ✅ Quer entrar e testar agora? Use as **contas de teste**
>
> ```bash
> npm run db:seed:dev     # uma conta por perfil, todas com senha Koveno@2026
> ```
>
> Tabela completa (perfil → o que testar → onde clicar) em
> [`docs/contas-de-teste.md`](docs/contas-de-teste.md). O script **se recusa a rodar
> em produção**.
>
> As contas abaixo são as do seed principal, que servem para exercitar RBAC no banco —
> e que **não têm senha**, de propósito.

| Conta | Papéis | Vínculo |
|---|---|---|
| `ana@example.test` | ADMIN em `ufba-demo` · CHAIR + PARTICIPANT em `fiocruz-demo` | dois tenants ativos |
| `bruno@example.test` | ORGANIZER + REVIEWER + STAFF (escopo de evento) em `ufba-demo` | ativo |
| `carla@example.test` | PARTICIPANT em `ufba-demo` | **convite PENDENTE** |
| `diego@example.test` | REVIEWER em `ufba-demo` | ativo |

> ### ⚠️ Essas contas **não têm senha**
>
> Elas existem para exercitar **RBAC, multi-tenancy e gamificação**, não para login
> por senha: uma conta só consegue autenticar se tiver uma linha em `account`
> (`providerId = 'credential'`), e o seed não cria nenhuma para elas. Tentar entrar com
> qualquer senha falha, e isso é intencional.
>
> **Para usar a interface com um usuário real:** crie uma conta em `/signup` e
> vincule-a à instituição de demonstração:
>
> ```bash
> # 1. crie a conta pela interface: http://localhost:3000/signup
> # 2. descubra o id do usuário e vincule + conceda papel (exemplo com psql via container)
> docker exec -it eventflow-postgres psql -U eventflow_admin -d eventflow -c \
>   "SELECT id, email FROM \"user\" WHERE email = 'seu.email@exemplo.test';"
> ```
>
> Com o `id` em mãos, use o Prisma Studio (`npm run db:studio`) para inserir a linha
> em `user_tenant_profiles` (`status = ACTIVE`) **com `tenantId` preenchido** e a
> linha correspondente em `role_assignments` (`role = 'ADMIN'`, `scope = 'TENANT'`).
> Também é possível reaproveitar `tests/e2e/helpers.ts`, que faz exatamente isso
> (`linkUser` + `grantRole`).
>
> **Observação sobre `carla@example.test`:** o vínculo com status `INVITED` **não
> concede contexto** — a plataforma é *fail-closed*: sem vínculo ativo, a
> instituição não aparece no seletor e o acesso é negado.

### Primeiro SuperAdmin (governança da plataforma)

O seed **não** cria um SuperAdmin, e isso é deliberado: a primeira concessão não pode
depender de alguém que já a tenha. Crie a conta em `/signup` e conceda o papel pela
conexão administrativa (a única que enxerga concessões de plataforma, que têm
`tenantId = NULL`):

```bash
docker exec -it eventflow-postgres psql -U eventflow_admin -d eventflow -c "
INSERT INTO role_assignments (id, \"tenantId\", \"userId\", role, scope, \"grantedAt\", \"updatedAt\", reason)
SELECT gen_random_uuid(), NULL, id, 'SUPERADMIN', 'PLATFORM', now(), now(), 'Concessão inicial'
FROM \"user\" WHERE email = 'seu.email@exemplo.test';"
```

A partir daí o painel `/superadmin/governanca` concede e revoga os demais — e
`/superadmin` responde **404** para quem não tem o papel.

---

## 8. Variáveis de ambiente

O `.env.example` é a fonte da verdade; abaixo estão as que realmente importam para
entender o comportamento do sistema.

### Banco de dados — **três papéis, de propósito**

| Variável | Papel |
|---|---|
| `MIGRATE_DATABASE_URL` | role **admin/dona do schema** (`eventflow_admin`): usada por CLI, seed e testes. **Não entra** nos containers web/worker, que recusam subir com ela em produção |
| `PLATFORM_DATABASE_URL` / `PLATFORM_DB_PASSWORD` | role de **plataforma** (`eventflow_platform`): login e governança. Atravessa a RLS, sem superusuário nem DDL, só na lista de `PLATFORM_ROLE_GRANTS`. Sem ela, fora do container, vale a da CLI |
| `APP_DB_PASSWORD` | senha da role de runtime; `npm run db:rls` aplica esta e a de plataforma no banco |
| `APP_DATABASE_URL` | role de **runtime** (`eventflow_app`, `NOSUPERUSER`, `NOBYPASSRLS`): é a conexão que sofre RLS |

Usar a mesma conexão para tudo faria a RLS perder sentido: o dono da tabela a ignora
sem `FORCE ROW LEVEL SECURITY`, e o runtime **nunca** pode ter esse privilégio.

### Segredos

| Variável | Observação |
|---|---|
| `BETTER_AUTH_SECRET` | obrigatória em qualquer ambiente real; o build falha com o valor padrão |
| `CERTIFICATE_SIGNING_KEY_ID` | identificador da chave de assinatura (permite rotação auditável) |
| `CERTIFICATE_HMAC_SECRET` | segredo HMAC dos certificados — **o web e o worker precisam do MESMO valor**, senão todo certificado parece adulterado |
| `RATE_LIMIT_ENABLED` | nos E2E precisa ser `false` (o contador agora vive no Redis, mas a suíte dispara dezenas de cadastros do mesmo IP) |
| `TRUSTED_PROXY_HOPS` | quantos proxies confiáveis há na frente do web. **Vazio ou 0: o IP do cliente é ignorado** na auditoria e nos limites |
| `REDIS_PASSWORD` | senha do Redis; vazia só em desenvolvimento |
| `REDIS_CACHE_URL` | Redis do cache de leitura; vazia, usa o das filas |
| `WEB_PROCESSES` | processos do web no contêiner (1 por padrão; 4 em produção). `DB_POOL_MAX` e `ADMIN_DB_POOL_MAX` são do contêiner e se dividem |
| `BACKUP_*` / `BACKUP_DB_PASSWORD` | destino, chave pública e intervalo do backup; role que só lê (perfil `backup`) |
| `ERROR_TRACKING_DSN` | coletor de erros (Sentry ou GlitchTip). **Vazia: nada sai do processo** |
| `CSP_REPORT_ONLY` / `CSP_REPORT_URI` | política de conteúdo só em relatório, e o endereço que recebe as violações |
| `METRICS_TOKEN` | token do `/api/metrics`; **sem ele, em produção, o endpoint responde 404** (a rota não existe para quem sonda) |
| `DATABASE_URL_POOLED` / `PGBOUNCER_PORT` | endereço do pooler (`6432`) usado pela prova de pooling |
| `PARTITION_MONTHS_AHEAD` | quantos meses à frente o `db:partitions` mantém criados (padrão `2`) |
| `RESEND_API_KEY` | chave da API do Resend. **Não é usada enquanto o driver for `log`** |
| `EMAIL_DRIVER` | `resend` (envia de verdade) ou `log` (**grava e NÃO envia** — padrão em dev e nos testes). Sem a variável, só vira `resend` em produção com chave presente |
| `EMAIL_FROM` | remetente. **Sem domínio verificado no Resend**, precisa ser `onboarding@resend.dev` — e a entrega só alcança o endereço dono da conta |
| `EMAIL_REPLY_TO` | opcional; vazio = o destinatário responde ao próprio remetente |
| `REVIEW_REMINDER_HOURS` | antecedência do aviso "seu parecer está vencendo" (padrão `48`) |

### Serviços e portas

| Variável | Padrão |
|---|---|
| `APP_PORT` / `APP_URL` | `3000` / `http://localhost:3000` |
| `POSTGRES_PORT` | `5432` |
| `PGBOUNCER_PORT` | `6432` (perfil `pooler`, opcional) |
| `REDIS_URL` | `redis://localhost:6379` |
| `MINIO_API_PORT` / `MINIO_CONSOLE_PORT` | `9000` / `9001` |
| `S3_ENDPOINT` / `S3_PUBLIC_ENDPOINT` | `http://localhost:9000` |
| `S3_BUCKET_SUBMISSIONS` / `_CERTIFICATES` / `_ASSETS` / `_AVATARS` | buckets privados |
| `ROOT_DOMAIN` / `NEXT_PUBLIC_ROOT_DOMAIN` | `lvh.me` (subdomínios por instituição) |
| `E2E_BASE_URL` | base usada pelos testes Playwright |

---

## 9. Scripts disponíveis

| Script | O que faz |
|---|---|
| `npm run dev` | servidor de desenvolvimento |
| `npm run build` | build de produção (**usa `cross-env NODE_ENV=production`** — não rode `next build` direto, veja a seção 14) |
| `npm run start` | serve o build de produção |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run db:setup` | `migrate` + `rls` + `verify` + `verify:isolation` + `seed` |
| `npm run db:setup:dev` | o de cima + contas de teste com senha (ver `docs/contas-de-teste.md`) |
| `npm run db:migrate` | migrações + regeneração do cliente Prisma |
| `npm run db:rls` | reaplica as policies de RLS (idempotente) |
| `npm run db:verify` | verifica o contrato de isolamento (tabelas, policies, roles) |
| `npm run db:verify:isolation` | 9 ataques de isolamento entre tenants |
| `npm run db:verify:pooling` | prova, contra o PgBouncer, que o contexto de tenant não vaza entre transações (exige `--profile pooler`) |
| `npm run db:partitions` | cria as partições mensais futuras de `audit_logs` e resgata linhas da partição `DEFAULT` |
| `npm run db:seed` | dados de demonstração |
| `npm run db:seed:dev` | **só em desenvolvimento**: uma conta por perfil, com senha padrão (recusa-se a rodar em produção) |
| `npm run db:studio` | Prisma Studio |
| `npm test` | Vitest (unit + integração) |
| `npm run test:e2e` | Playwright (contra o container em `http://localhost:3000`) |
| `npm run test:e2e:ui` / `:report` | modo interativo / relatório |
| `npm run infra:up` / `down` / `reset` / `logs` / `ps` | atalhos do Docker Compose |
| `npm run backup:keygen` / `:now` / `:list` / `:restore` / `:verify` | backup cifrado e restauração comprovada (docs/fase-170-operacao.md) |
| `npm run perf` | bancada de carga contra o container local (docs/fase-171-desempenho.md) |
| `npm run storage:reconcile` [`-- --confirmar`] | arquivos sem dono no storage: simula por padrão; só apaga o que tem dono conhecido e não tem mais referência (docs/fase-174-antes-do-piloto.md) |
| `npm run db:indexes` [`-- --zerar`] | uso dos índices desde o último reset: redundantes e sem leitura; não altera nada |
| `npm run build:worker` | empacota o worker em `dist/worker` (a imagem do worker usa isso) |
| `npm run infra:buckets` | reprovisiona os buckets do MinIO |

---

## 10. Testes

```bash
npm test                  # 5568 testes (380 arquivos) — unit + integração com banco real
npm run test:e2e          # 616 testes E2E (+1 skip) contra o container de produção
npm run typecheck         # 0 erros
npm run lint              # 0 erros / 0 warnings
npm run db:verify         # contrato de RLS íntegro (tabelas, partições e tabelas de plataforma
                          # sem acesso para a role de runtime)
npm run db:verify:isolation   # 9/9 ataques de isolamento barrados
npm run db:verify:pooling     # contexto por transação preservado sob PgBouncer
npm run db:partitions         # partições mensais de audit_logs em dia
```

- **Integração** roda contra o PostgreSQL e o MinIO **reais** (a RLS é a fronteira de
  segurança; testá-la com mock testaria o mock). Os testes de observabilidade usam o
  **Redis real** (TTL e expiração do rate limit) e leem o catálogo do PostgreSQL para
  provar onde cada linha de auditoria foi gravada.
- **E2E** exige a stack no ar (`docker compose --profile app up -d --build`) e cobre,
  entre outros: isolamento entre instituições, jornada de inscrição, avaliação por
  pares, gamificação, certificação, convite de equipe com aceite, comunicação (caixa de
  saída e verificação de e-mail), a jornada administrativa completa e o **fechamento
  do endpoint de métricas em produção** (404 sem token).
- `tests/unit/**` não toca banco; `tests/integration/**` exige a infraestrutura.

---

## 11. Documentação centralizada

> **Trabalhando com um agente de código?** Leia primeiro o [`AGENTS.md`](AGENTS.md):
> ele traz o protocolo de fases, a bateria de verificação, as convenções e as
> armadilhas conhecidas do projeto.

Toda a documentação técnica vive em `docs/`, uma fase por arquivo. Cada documento
traz **ADRs** (decisões com contexto e consequências), **lições aprendidas** (defeitos
reais encontrados por testes), **evidências de verificação** e **comandos**.

> **O nome do produto é Koveno.** O rebrand foi feito em novembro de 2026: wordmark, casca,
> metadados, e-mails e este README dizem **Koveno**. Os documentos de fase
> (`docs/fase-NN-*.md`) continuam dizendo **EventFlow** porque são **registro do que foi
> entregue** e não se reescrevem — e o mesmo vale para os **identificadores internos** que
> nasceram com o nome antigo (roles `eventflow_app`/`eventflow_admin`, buckets
> `eventflow-*`, cookies `ef_*`): renomeá-los custa sessão, migração e dado, e o ganho é
> zero. A divergência é intencional e a régua está em
> [`docs/fase-87-rebrand-koveno.md`](docs/fase-87-rebrand-koveno.md) (ADR-389/390).

| Documento | Conteúdo | ADRs |
|---|---|---|
| [`docs/fase-127-cockpit-do-palestrante.md`](docs/fase-127-cockpit-do-palestrante.md) | **Cockpit do Palestrante por Intenção, Ergonomia de Materiais & Agenda e Otimização SSR:** faixa executiva (`SpeakerPortalKpiCards` / `computeSpeakerPortalKpis`), abas reais `?aba=visao-geral\|atividades\|perfil\|certificados` (`ADR-508`), leitura única de `materials` + `fallbackEventId` dentro de `loadSpeakerPortal` (`ADR-509`), agenda/sala/link público nas atividades e reset automático pós-envio de link externo + realce de visibilidade pendente (`ADR-510`) | ADR-508 … 510 |
| [`docs/fase-126-panorama-executivo-do-evento.md`](docs/fase-126-panorama-executivo-do-evento.md) | **Panorama Executivo e Painel Gráfico na Raiz do Evento:** projeção pura `computeEventOverviewSummary` com semântica `null !== 0` e teto efetivo da atividade/sala, consolidação na transação única de `getEventAreaCounts` (`ADR-505`), painel Server Component puro `<EventOverviewPanel>` sem `<section>`/`<details>` com guarda RBAC `SPONSOR_MANAGE` (`ADR-506`), 4 KPIs executivos e 3 gráficos vetoriais SVG (`Funil de participação`, `Ocupação da programação` e `Termômetro financeiro & pulso`, `ADR-507`) | ADR-505 … 507 |
| [`docs/fase-125-cockpit-patrocinadores-abas-e-rotas.md`](docs/fase-125-cockpit-patrocinadores-abas-e-rotas.md) | **Cockpit de Patrocinadores por Intenção, Rotas Dedicadas de Cotas/Edição e Ergonomia de Estandes & Leads:** 3 abas por URL (`?aba=patrocinadores\|cotas\|estandes` com promoção automática de parâmetros No-JS em `resolveSponsorTab`) e faixa executiva fixa (`SponsorKpiCards`) com ponte para `/financeiro` (`ADR-501`), leituras unitárias `getSponsorTierForEdit`/`getSponsorForEdit`, contagem agregada única `getEventSponsorExperienceCounts` e `revalidatePath(..., 'layout')` (`ADR-502`), 3 rotas `/cotas/nova`, `/cotas/[tierId]/editar` e `/[sponsorId]/editar` + filtro `?patrocinador=` e pré-preenchimento de `contactEmail` (`ADR-503`), e catracas + suítes F125 (`ADR-504`) | ADR-501 … 504 |
| [`docs/fase-124-abas-edicao-e-conformidade-financeira.md`](docs/fase-124-abas-edicao-e-conformidade-financeira.md) | **Abas por Intenção, Rotas Dedicadas de Edição e Checklist de Conformidade Financeira:** 3 abas por URL (`?aba=resumo\|lancamentos\|fontes`), filtros de pendência (`GLOSA`, `MISSING_DOCUMENT`, `UNASSIGNED_SOURCE`) e paginação (`20`/página, `ADR-497`), edição de fontes e lançamentos (`ADR-498`), 4 rotas dedicadas `/novo` e `/editar`, checklist documental clicável, exportação colada ao filtro e menu `Mais` (`ADR-499`), e catracas + testes F124 (`ADR-500`) | ADR-497 … 500 |
| [`docs/fase-123-ux-financeiro-glosa-e-ciclo-execucao.md`](docs/fase-123-ux-financeiro-glosa-e-ciclo-execucao.md) | **Refinamento de UX Operacional, Prevenção Proativa de Glosa e Ciclo Completo de Execução Financeira:** prevenção prévia de glosa e teto (`evaluateEntryCompliance`), datas PT-BR (`formatIsoDatePtBr`) e subtotais do filtro (`computeFilteredLedgerTotals`, `ADR-493`), ciclo completo no livro-razão (`Empenhar`, `Liquidar com Nº NF`, `Cancelar`) e badge de glosa na linha (`ADR-494`), reset automático de formulários em lote e campos adaptativos `INCOME` × `EXPENSE` (`ADR-495`), e onboarding inicial, escopo de exportação e *drill-down* clicável nos gráficos (`ADR-496`) | ADR-493 … 496 |
| [`docs/fase-122-gestao-financeira-fomento-e-prestacao-de-contas.md`](docs/fase-122-gestao-financeira-fomento-e-prestacao-de-contas.md) | **Gestão Financeira, Fomento e Prestação de Contas do Evento:** domínio puro em centavos inteiros com 3 estágios (`PLANNED`/`COMMITTED`/`SETTLED`) e carimbo de rubricas por edital (`ADR-489`), tabelas `event_funding_sources` e `event_financial_entries` sob RLS + FORCE (`65` tabelas) com importação de patrocínios em 1 clique (`ADR-490`), cartão `"Finanças e fomento"` em `EVENT_AREAS`, 6 Server Actions e exportação auditada em `/api/t/[tenantSlug]/financeiro/exportar` (`ADR-491`), e cockpit `/administracao/eventos/[eventId]/financeiro` com 3 gráficos SVG vetoriais SSR (`ADR-492`) | ADR-489 … 492 |
| [`docs/fase-121-modularizacao-srp-client-e-server-pages.md`](docs/fase-121-modularizacao-srp-client-e-server-pages.md) | **Modularização SRP das Frentes 2 (Client) e 3 (Server Pages & God Modules):** decomposição de `RaffleHistory` (`1094 → 182`), `SelfCheckinManager` (`843 → 154`) e `BlockContentFields` (`513 → 66`) (`ADR-485`), fatiamento de `BlockRenderer` (`1439 → 109`) e da página da atividade (`755 → 211`) sob `events/` (`ADR-486`), extração dos painéis de `comunicacao/page.tsx` (`1364 → 129`) e `demandas/page.tsx` (`907 → 331`) (`ADR-487`), e catraca AST + testes SSR em `f121-*.test.ts` (`ADR-488`) | ADR-485 … 488 |
| [`docs/fase-120-modularizacao-srp-client-components.md`](docs/fase-120-modularizacao-srp-client-components.md) | **Modularização SRP de Client Components Críticos e Redução de Profundidade JSX:** fatiamento de `CertificateTemplateEditor` (`1381 → 250` linhas, `jsxDepth 13 → 7`, `ADR-481`), extração dos hooks `useRaffleLiveStream`/`useRaffleRoulette` e views em `RaffleStage` (`722 → 181`, `ADR-482`), isolamento de câmera em `useQrCameraScanner` (`qr-camera-reader.tsx` `511 → 120`) e painéis em `MonitorConsole` (`602 → 341`, `ADR-483`), e catraca AST da FASE 120 (`ADR-484`) | ADR-481 … 484 |
| [`docs/fase-119-performance-previa-paginacao-modularizacao-e-dividas.md`](docs/fase-119-performance-previa-paginacao-modularizacao-e-dividas.md) | **Performance da Prévia da API (`B11`), Paginação do Acervo de Mídia, Modularização de Serviços e Quitação de `I8` + `E95`:** leitura única compartilhada na prévia de `/administracao/eventos/[id]/api` (`5× → 1×`, `ADR-477`); paginação real `?pagina=N` sem JS em `/pagina/midia` (`ADR-478`); extração de `registration-types.ts`, `registration-participant-link.ts` e `certificate-read-service.ts` preservando contratos e catracas F75/F85 (`ADR-479`); e senha `Koveno@2026`/`Koveno#2026` no seed/doc/specs (**E95**) + catraca de sincronia `AGENTS.md × README.md` (**I8**, `ADR-480`, 42 → 39 dívidas) | ADR-477 … 480 |
| [`docs/fase-01-infra-e-modelagem.md`](docs/fase-01-infra-e-modelagem.md) | Docker Compose, PostgreSQL 18, roles `admin`/`app`, RLS com `FORCE`, modelagem completa (34+ modelos), contrato de isolamento | ADR-001 … 008 |
| [`docs/fase-02-auth-rbac.md`](docs/fase-02-auth-rbac.md) | Better Auth, 11 papéis (66 permissões hoje, incluindo as de plataforma), escopos, acúmulo de papéis, troca de contexto por cookie assinado | ADR-009 … 013 |
| [`docs/fase-03-eventos-inscricoes.md`](docs/fase-03-eventos-inscricoes.md) | Ciclo de vida do evento, lotação sob concorrência, lista de espera FIFO, landing page modular com tema validado. A **revisão pós-entrega** (§19) entrega a **inscrição no evento** que materializa as atividades abertas (`EVENT_AUTO`), `requiresRegistration` como coluna com padrão derivado do tipo, **edição e exclusão** de atividade na programação e rótulos de tipo/situação em português. A **segunda revisão** (§20) entrega o ciclo de vida da **sala** (editar e excluir, com a exclusão recusada quando há atividade usando), a **capacidade opcional** (vazio = sem limite) e a sala como **teto das vagas** — inclusive na reserva de vaga, com o limite efetivo anunciado na página pública | ADR-014 … 018 · 124 a 126 · 134 a 136 |
| [`docs/fase-04-submissoes-peer-review.md`](docs/fase-04-submissoes-peer-review.md) | Chamada de trabalhos, upload direto ao storage, rubrica ponderada, conflito de interesse, revisão cega, decisão. A **revisão pós-entrega** (§18) faz a criação do rascunho cair direto na página da submissão e entrega a **exclusão de rascunho** (nunca do que já foi enviado) | ADR-019 … 024 · 121 e 122 |
| [`docs/fase-05-gamificacao.md`](docs/fase-05-gamificacao.md) | Motor de recompensas, XP idempotente, curva de níveis, prestígio, cartas, foil, missões, credenciamento | ADR-025 … 031 |
| [`docs/fase-06-certificacao.md`](docs/fase-06-certificacao.md) | Elegibilidade, carga horária real, conteúdo canônico, assinatura HMAC, PDF/SVG, QR, fila BullMQ, validação pública | ADR-032 … 038 |
| [`docs/fase-07-painel-admin-e2e.md`](docs/fase-07-painel-admin-e2e.md) | Painel administrativo, trilha de auditoria, validações de agenda ligadas, E2E completo e estado final do projeto | ADR-039 … 043 |
| [`docs/fase-08-motor-de-sorteios.md`](docs/fase-08-motor-de-sorteios.md) | Sorteios por evento/dia/atividade, elegibilidade por presença real, amostragem criptográfica, trava pessimista na apuração, hash auditável e RLS por introspecção | ADR-044 … 049 |
| [`docs/fase-09-diretorio-e-superadmin.md`](docs/fase-09-diretorio-e-superadmin.md) | Escopo `PLATFORM`, SuperAdmin, provisionamento atômico, suspensão com corte imediato de tráfego, métricas consolidadas e diretório público de instituições | ADR-050 … 059 |
| [`docs/fase-10-inscricao-publica.md`](docs/fase-10-inscricao-publica.md) | Inscrição aberta em evento público, vínculo automático de participante na mesma transação, bloqueio da instituição com precedência e aviso ao participante | ADR-060 … 063 |
| [`docs/contas-de-teste.md`](docs/contas-de-teste.md) | **Guia operacional:** uma conta por perfil com senha padrão, o que testar em cada uma, comportamento das contas de borda e como o script cria as credenciais | — |
| [`docs/fase-15-comunicacao.md`](docs/fase-15-comunicacao.md) | **Comunicação:** e-mail transacional pelo Resend atrás de um driver com o padrão em NÃO enviar, fila `emails` com 5 tentativas, **outbox** que guarda o que saiu, 23 templates em funções puras, **convite de equipe** com token hasheado e vínculo no aceite, avisos de avaliação/prazo/carta/certificado e verificação de e-mail sem bloquear o login | ADR-127 … 130 |
| [`docs/fase-21-ciclo-de-vida-do-membro-e-storage.md`](docs/fase-21-ciclo-de-vida-do-membro-e-storage.md) | **Ciclo de vida do membro e armazenamento:** trocar papéis e remover membro pela tela de equipe (remoção lógica, concessões revogadas, guardas de posse própria e de último proprietário) e a **quota de armazenamento aplicada** em todo envio — submissão, mídia e material de palestrante — medida sobre **tudo** o que a instituição guarda, bloqueando só o upload novo e **nunca** a emissão de certificado | ADR-131 … 133 |
| [`docs/design-system.md`](docs/design-system.md) | **Sistema de design:** tokens, tipografia, catálogo de primitivos, regras de navegação, receita de módulo novo e o que a trava reprova | — |
| [`docs/dividas-tecnicas.md`](docs/dividas-tecnicas.md) | **Levantamento consolidado:** 35 dívidas abertas (o levantamento original mais o que cada fase declarou; B6 e B9 quitadas na F110; B11, E95 e I8 quitadas na F119), verificadas no código, por tema, com esforço e fases candidatas numeradas como as fases que serão entregues | — |
| [`docs/analise-competitiva-e-roadmap.md`](docs/analise-competitiva-e-roadmap.md) | **Análise competitiva & roadmap (setembro de 2026, anterior à FASE 40):** benchmarking com Even3 e Sympla, gaps de monetização/DOI/B2B e plano de evolução em 4 horizontes — os números e um dos gaps já mudaram; a leitura atualizada é a linha seguinte | — |
| [`docs/roadmap-de-produto.md`](docs/roadmap-de-produto.md) | **Roadmap de produto (depois da FASE 40):** onde a Koveno está, o modelo de receita do mercado (Even3, Sympla, Eventbrite, Cvent/Whova, Fourwaves), matriz de capacidades, as 8 lacunas em ordem de valor e a sequência proposta de F41 em diante, com o anti-roadmap | — |
| [`docs/fase-25-portal-do-palestrante.md`](docs/fase-25-portal-do-palestrante.md) | Portal do palestrante: o palestrante passa a ser **pessoa da instituição** (`speaker_profiles`) com perfil e vínculo de conta por **convite hasheado**, **portal** com posse verificada no banco, **materiais** com visibilidade por visitante (401/403/404), **vitrine** com foto e bio, ficha individual e **certificado de palestrante** que exige evento encerrado e credenciamento. A **revisão pós-entrega** (§10) abriu as portas que faltavam: o menu voltou a mostrar os itens pessoais e o convite pendente virou entrada do portal | ADR-113 … 120 |
| [`docs/fase-24-midia-e-agendamento.md`](docs/fase-24-midia-e-agendamento.md) | Mídia e agendamento: **biblioteca de mídia** (tabela `media_assets` com RLS, reaproveitamento por checksum e exclusão que **confere o uso**), **sincronia** do patrocinador copiado a partir da origem, **janela de exibição** (`unpublishAt` decidido na leitura) e a data agendada interpretada no **fuso do evento** | ADR-107 … 112 |
| [`docs/fase-23-conteudo-e-midia.md`](docs/fase-23-conteudo-e-midia.md) | Operação do editor de página: **pré-visualização** do rascunho pelo mesmo componente da página pública, **upload de imagem na galeria**, **cópia de patrocinador** entre eventos (cota pela categoria, cadastro oculto), **histórico de versões** com restauração e **publicação agendada** decidida na leitura — sem agendador | ADR-100 … 106 |
| [`docs/fase-41-vitrine-do-patrocinio.md`](docs/fase-41-vitrine-do-patrocinio.md) | **Vitrine do patrocínio:** a cota passa a definir **cor** e **tamanho da logo** na página pública, com prévia do cartão no cadastro; a coluna de cor existia desde a FASE 17 e **não tinha leitor** — o defeito que abriu a fase; inclui a trilha que não mente sobre o que mudou e o E2E que **mede** a diferença de tamanho | ADR-227 … 229 |
| [`docs/fase-17-pagina-publica-e-patrocinio.md`](docs/fase-17-pagina-publica-e-patrocinio.md) | Página pública montada pelo organizador: editor de blocos validados por tipo, tema visual, capa e logotipo por upload direto ao storage, cadastro de cotas e patrocinadores com limite de vagas e documento fiscal mascarado, e edição de coautores com ordem de crédito — tudo sem uma única migração | ADR-092 … 099 |
| [`docs/fase-22-operacao-de-palco.md`](docs/fase-22-operacao-de-palco.md) | **Operação de palco:** desfazer a entrega do prêmio **com motivo na trilha**, filtro do histórico por situação e período no fuso da instituição, premiação de **N revisores**, **endereço próprio** do resultado publicado com a prova da semente, chave do cofre **versionada** (`RAFFLE_SEED_KEYS`, girar não invalida compromisso) e prévia ao vivo por **SSE** com polling de volta. Inclui a correção de privacidade do consentimento de nome público | ADR-137 … 139 |
| [docs/fase-29-palco-e-auditoria.md](docs/fase-29-palco-e-auditoria.md) | **Palco e auditoria do sorteio:** o **telão** público (compromisso da semente ANTES da apuração, contagem ao vivo por SSE e revelação automática com confetes próprios), **link + QR** do telão na tela de sorteios, a **lista publicada** (ordem, código opaco e minutos) gravada na apuração e assinada no resultado (payload v3) e a **auditoria** que refaz as contas no navegador de quem lê — com a receita para conferir fora do site | ADR-140 … 143 |
| [docs/fase-32-central-do-participante.md](docs/fase-32-central-do-participante.md) | **Central do participante e inteligência da instituição:** o **diretório** de todos os participantes (união de vínculo e inscrição, com busca, filtros e paginação), a **ficha 360** (eventos, frequência e minutos, certificados, cartas, XP e comunicação), o **recado** por e-mail **e** mensagem na caixa de entrada do participante, o **panorama** da instituição por período e por evento e a **exportação em CSV** — com abertura de ficha auditada (`READ`), e-mail mascarado na lista e a correção de uma recusa silenciosa na guarda das Server Actions | ADR-153 … 157 |
| [docs/fase-33-chamadas-de-propostas.md](docs/fase-33-chamadas-de-propostas.md) | **Chamadas de propostas:** a chamada virou entidade com TIPO próprio (artigo, palestrante, minicurso, oficina, mesa-redonda, pôster e outra atividade), janela, cegueira, **rubrica própria** (precedência CHAMADA → TRILHA → PADRÃO) e limite por autor por chamada; a proposta **é uma submissão** com campos por tipo, o **formulário é público** (conta criada no caminho e vínculo de participante nascendo da proposta) e o bloco **"Chamadas de propostas"** aparece onde o organizador o colocar; o **protocolo de aceite** registra a decisão pelo motor do comitê e deixa **criar a atividade** (com a carga declarada) e **convidar o palestrante** como escolhas do organizador — o convite por e-mail quita a dívida **E25** | ADR-158 … 169 |
| [docs/fase-31-credenciamento-e-frequencia.md](docs/fase-31-credenciamento-e-frequencia.md) | **Credenciamento e frequência por crachá:** o **crachá** passou a existir (um código opaco `CR-XXXX-XXXX` por pessoa no evento), com **área de emissão individual e em massa**, **folha A4 em PDF** com QR + código + nome e **crachá online** do participante; o **modo monitor** lê o QR pela **câmera** (API nativa + decodificador local), pelo leitor USB ou por digitação, escolhendo o CONTEXTO (portaria × atividade) — e **credenciamento ≠ frequência**: a chegada é um fato, a sessão na atividade é outro, com entrada, saída e minutos com teto no fim da atividade | ADR-148 … 152 |
| [docs/fase-30-sorteio-ao-vivo-em-rodadas.md](docs/fase-30-sorteio-ao-vivo-em-rodadas.md) | **Sorteio ao vivo, em rodadas:** cada apuração é um MOMENTO com o próprio compromisso de semente, prêmio, patrocinador e resultado assinado (payload v4); **"Criar para o palco"** faz o telão existir ANTES da apuração; a **roleta** passa os nomes reais da lista publicada e para no ganhador; quem ganhou uma rodada não concorre nas seguintes; auditoria e resultado público **por rodada** | ADR-144 … 147 |
| [docs/fase-34-confirmacao-de-vaga.md](docs/fase-34-confirmacao-de-vaga.md) | **Confirmação de vaga com prazo:** o organizador escolhe no cadastro da atividade se a vaga é **automática** ou **exige confirmação**, com prazo em dias, **o que é preciso** (pagamento, doação, item, outro) e **onde confirmar**; a inscrição nasce **RETENDO a vaga** e a pessoa é avisada por **e-mail e na plataforma**; quem confirma é a **equipe**, na fila de confirmações; vencido o prazo, a vaga é **liberada automaticamente**, o primeiro da lista de espera é promovido e **os dois** são avisados | ADR-170 … 178 |
| [`docs/fase-35-resiliencia-balcao-e-palco.md`](docs/fase-35-resiliencia-balcao-e-palco.md) | **Resiliência de balcão e palco:** credenciamento **offline-first em IndexedDB** com sincronização idempotente cronológica via `idempotencyKey` e `Attendance.qrNonce` (quita E40), **seletor estrito de sentidos** (`IN`, `TOGGLE`, `OUT`) no console do monitor imune a bipes duplos e rajada (quita E43), **edição desacoplada de anúncios** de rodada sem alterar o hash assinado com reatividade SSE no telão (quita E38) e **controles interativos de roleta no palco** com pausa/retomada, replay e atalhos de teclado (quita E39) | ADR-179 … 182 |
| [`docs/fase-36-operacao-e-seguranca.md`](docs/fase-36-operacao-e-seguranca.md) | **Operação das rotinas e segurança dos arquivos:** as cinco rotinas automáticas passaram a ter **histórico, saúde e "executar agora"** em `/superadmin/rotinas` (a linha em `job_runs` é o registro E a exclusão mútua, decidida por índice único parcial — o PgBouncer em modo transação não preserva lock de sessão), a manutenção das **partições da auditoria** saiu do cron do host e virou rotina do worker (quita B7), a **inspeção antivírus** dos arquivos enviados entrou com driver cujo padrão é NÃO inspecionar, portão nos dois caminhos que servem bytes de terceiro e trilha da ameaça (quita A3), o **lote de certificados em ZIP** é montado em fluxo por evento (com trilha `EXPORT`) e o **proponente passou a ser avisado da decisão** da chamada, nos dois canais e com o parecer do comitê (quita E47) | ADR-183 … 191 |
| [`docs/fase-37-crachas-e-checklist.md`](docs/fase-37-crachas-e-checklist.md) | **Crachá em etiqueta e impressora térmica · confirmação por item:** a área de crachás ganhou a **folha de etiqueta adesiva** em PDF (grade configurável em milímetros, padrão 3 × 8 de 63,5 × 33,9 mm centralizados em A4) e o arquivo **ZPL II** para impressora térmica (dpi, medida do rolo e ampliação do QR configuráveis, padrão 203 dpi · 100 × 50 mm), sem marca nem modelo no código e com recusa do que não cabe antes de gastar a folha (quita E41); e a **confirmação de vaga passou a ser por ITEM** — cada exigência vira uma linha da inscrição (`registration_confirmation_items`, snapshot criado na inscrição retida **e** na promoção da lista de espera), marcada uma a uma no balcão, com a vaga confirmada sozinha quando todas as obrigatórias acabam e pelo mesmo caminho da confirmação manual (quita E48) | ADR-192 … 199 |
| [`docs/fase-38-quadro-de-demandas.md`](docs/fase-38-quadro-de-demandas.md) | **Quadro de demandas internas do evento:** um Kanban por evento, com **colunas configuráveis** (nascendo com o padrão) e a **coluna** — e não o nome dela — decidindo a conclusão (`isDone` grava `completedAt`); **equipes do evento** com nome, **um líder** (índice único parcial) e membros; responsáveis, **início, prazo e concluído em** com o atraso contado no **fuso do evento** ("vence hoje" não é atrasado); **comentários com menção** (a menção é LINHA, não texto procurado) avisando por e-mail e caixa de entrada; e o cartão movido por **arrastar e soltar ou por formulário** — o quadro é operável **sem JavaScript**, o que quita a metade da E50 que dá para quitar sem reescrever uma dúzia de telas | ADR-200 … 212 |
| [`docs/fase-39-rubrica-livre.md`](docs/fase-39-rubrica-livre.md) | **Rubrica com número livre de critérios:** a avaliação aceita de 1 a **12** critérios (o teto é do serviço, não da tela), a **chave** de cada critério nasce do rótulo (e é preservada nas linhas que já existem), e a **FORMA** da rubrica — chaves, pesos e notas máximas — **congela a partir do primeiro parecer**, porque acrescentar critério deixa todo parecer existente sem nota e remover renormaliza os pesos em silêncio. Rótulo, descrição e ordem continuam livres; a trilha passou a ser **editável**; e sem JavaScript o editor oferece as linhas do teto (nenhum botão morto) — com o envio provado pelo E2E | ADR-213 … 218 |
| [`docs/fase-40-editor-visual-do-certificado.md`](docs/fase-40-editor-visual-do-certificado.md) | **Editor visual do certificado:** o desenho deixou de ser código — arte de fundo da instituição (JPEG RGB, embutido no PDF **como está**, com a orientação EXIF virada matriz de desenho) e elementos posicionados **em milímetros**, arrastando no palco **ou** digitando as medidas (funciona sem JavaScript). Texto por **variáveis** (nome, evento, atividade, carga horária, período, código de validação, QR), **cinco modelos prontos** para personalizar, **prévia** pelo mesmo renderizador do PDF e o bloco probatório **obrigatório**. O desenho é **congelado em cada certificado** na emissão (conteúdo canônico **versão 2**, com a versão 1 seguindo verificável); sem modelo configurado, vale o desenho fixo da FASE 6 | ADR-219 … 226 |
| [`docs/fase-42-experiencia-do-patrocinador.md`](docs/fase-42-experiencia-do-patrocinador.md) | **Experiência do patrocinador:** área de **só leitura** do patrocinador, aberta por **vínculo** (convite com token hasheado **ou** vínculo direto pela equipe) e não pelo papel; **QR do estande** por evento com **imagem pronta para imprimir** (e download em PNG/SVG) e XP e/ou carta creditados **uma vez por pessoa por QR**; leitura pública com a escolha entre **autorizar** ou **registrar sem compartilhar** — com o **mesmo crédito** nos dois caminhos, porque consentimento não é pedágio (LGPD art. 8º §3º); lead de **nome e e-mail**, com texto lido, versão, **prazo** e **revogação** decididos na leitura; painel da organização com QR, equipe do patrocinador e **exportação em CSV** dos contatos vigentes; e a **armadilha 97** descoberta no caminho (erro engolido dentro da transação faz o `COMMIT` virar `ROLLBACK` silencioso) | ADR-230 … 232 |
| [`docs/fase-43-catalogo-de-gamificacao.md`](docs/fase-43-catalogo-de-gamificacao.md) | **Catálogo de gamificação:** auditoria dos gatilhos (o que faltava e o que era promessa falsa), **editar** e **excluir** carta e missão — exclusão lógica, com guarda de uso na carta (prêmio de missão/QR recusa) e o **álbum de quem ganhou preservado** — e os fatos que não moviam nada: **inscrição confirmada** (30 XP nas três portas, com a chave de idempotência no ALVO para matar o farm), **certificado emitido** (50 XP na geração, por onde passam a tela e o worker), **sorteio ganho** (0 XP + carta, só o ganhador) e a **proposta de chamada** (enviar e aceitar, com a mesma chave do comitê); inclui o defeito que deixava **criar missão pela tela impossível** com minutos em branco | ADR-233 … 235 |
| [`docs/fase-45-equipe-na-pagina-publica.md`](docs/fase-45-equipe-na-pagina-publica.md) | **Equipe do evento na página pública:** bloco novo que o organizador adiciona **ou não**, com o corpo lido das **equipes reais do evento** (F38) — a etiqueta é o nome da equipe, o líder vem primeiro e quem está em duas equipes aparece uma vez com as duas. **Nome e equipe são do evento; foto e contato são da pessoa**: e-mail, LinkedIn, Instagram, GitHub e YouTube saem só com o campo **"E-mail e redes sociais"** autorizado (nasce desligado), e o mesmo interruptor acende o contato no perfil e no cartão. Equipe desativada não aparece, **quem perdeu o vínculo sai da vitrine**, e o leitor de contatos é tolerante rede a rede | ADR-244 … 247 |
| [`docs/fase-46-webp-e-foto-do-palestrante.md`](docs/fase-46-webp-e-foto-do-palestrante.md) | **Imagens em WebP e a foto do palestrante sem conta:** toda imagem enviada é **reconvertida no servidor** para WebP na confirmação do upload — com o **original apagado**, política por finalidade (foto com perda calibrada e teto de pixels; logotipo **sem perda**), metadados da câmera descartados e a orientação do EXIF assentada — e a decodificação virou a **validação de conteúdo** (HTML disfarçado de PNG deixou de ser aceito e servido). Imagem animada é **recusada**, não achatada, e a bomba de pixels é recusada pelo cabeçalho; a arte do certificado fica de fora (PDF não embute WebP). Do outro lado, a **organização publica a foto do palestrante que não tem conta**, com declaração de autorização exigida pelo serviço e registrada na trilha, origem da foto em coluna e o portal avisando quando não foi a pessoa quem enviou — com **trocar** e **remover** nos dois lados, e a ficha do palestrante finalmente editável | ADR-248 … 253 |
| [`docs/fase-47-area-de-conta.md`](docs/fase-47-area-de-conta.md) | **Área de conta:** `/conta` como área **global** da identidade — **dados** (nome; e-mail com **confirmação no endereço novo** e a senha atual como prova; a **foto** que faltava, agora com escritor e convertida em WebP), **senha** (trocar encerrando as outras sessões, ou **criar** para quem entrou por convite e nunca teve uma), **segundo fator** TOTP com QR gerado no servidor, **10 códigos de recuperação** de uso único e desligamento exigindo a senha, e **dispositivos conectados** com encerramento seletivo; **esqueci minha senha** com link no login, página de pedido e página de nova senha — o envio existia desde a FASE 15 e o link do e-mail caía em **404**; **desafio de dois fatores no login**, com o contexto da instituição preservado para depois do código; e o segredo do TOTP numa tabela que a role de runtime **não alcança** (privilégio revogado, como `job_runs`). Três defeitos reais: o beco sem saída da redefinição, o **código de recuperação correto recusado** pela normalização que eu inventei, e o template novo fora da lista de testes (`tests/**` não passa pelo `typecheck`) | ADR-254 … 259 |
| [`docs/fase-48-cartas-premium-e-compartilhamento.md`](docs/fase-48-cartas-premium-e-compartilhamento.md) | **Carta colecionável premium e compartilhamento:** palco **3D** com brilho holográfico, partículas, **Virar** (verso com a ficha da conquista) e **Luz e brilho**, com a geometria no **domínio** e tilt leve no álbum; a apresentação é **dado** (`holo`, `sheen`, `tilt`, `backUrl`), então carta antiga não muda; **link público POR CARTA** com token **selado** (o dono reexibe, o banco sozinho não abre), revogável e idempotente, mostrando **só aquela carta** e o nome pela régua da F44; **imagem de prévia** vetorial no servidor; e a correção de um **defeito real do balcão** (a corrida da segunda visita criava duas sessões) — ADR-260…266 |
| [`docs/fase-49-exportacao-e-trilha-de-identidade.md`](docs/fase-49-exportacao-e-trilha-de-identidade.md) | **Exportação com marca d'água e prazo · Trilha de identidade:** o CSV de dado pessoal virou **PEDIDO** com prazo de **24 h** e o arquivo é regerado no download, com **autor em cada linha**; o download exige sessão; e a **trilha de identidade** (sem `tenantId`, sem privilégio para a role de runtime) registra senha, 2FA, códigos, e-mail, sessões e redefinição, lida pelo SuperAdmin e pela própria pessoa. Quitou **E44/E67**, declarou **E72/E73** — ADR-267…273 || [`docs/fase-44-perfil-publico-do-participante.md`](docs/fase-44-perfil-publico-do-participante.md) | **Perfil público do participante:** endereço próprio (`/u/<handle>`) com **quinze campos**, cada um com o próprio nível de visibilidade (internet · quem participa desta instituição · só eu), pacote montado **campo a campo** com allowlist testada, **404 para perfil todo privado** e página que **só existe onde a pessoa participa** (o `user` é global e a RLS não o protege); `@handle` global único sem caixa com reservadas e espera de 30 dias; **publicar não dá XP**; trilha guarda a decisão, não a bio; e a **E35** quitada (o nome no resultado público do sorteio virou escolha). Quatro defeitos reais encontrados: a **posição relativa invertida**, a página em casa alheia, os identificadores acadêmicos sem gravador e o rótulo duplicado na tela | ADR-236 … 243 |
| [`docs/fase-50-mutirao-de-dividas-ii.md`](docs/fase-50-mutirao-de-dividas-ii.md) | **Mutirão de dívidas II:** onze dívidas em dois blocos — **correção e confiabilidade** (sair da equipe sem perder o acesso de participante, estorno do XP no cancelamento, prazo de confirmação com teto na atividade, checksum do storage no upload, congelamento da rubrica pela rubrica efetiva, suíte de credenciamento sem dependência de ordem) e **acessibilidade e operação sem JavaScript** (portão WCAG AA com axe, teclado no quadro e no editor de certificado, janela de cartões por coluna, ação em linha sem JS) — ADR-274…279 || [`docs/armadilhas.md`](docs/armadilhas.md) | **Armadilhas conhecidas do projeto:** as 107 que custaram depuração real, com sintoma, causa raiz e correção — a tabela completa que o `AGENTS.md` referencia por número | — |
| [`docs/fase-51-mutirao-de-dividas-iii.md`](docs/fase-51-mutirao-de-dividas-iii.md) | **Mutirão de dívidas III:** onze dívidas em dois blocos — **alcance rápido** (trilha do rascunho editável por regra de dependências, filtros do acervo no banco, arquivados com restauração, ordem das equipes, lote de certificados, prazo e contagem do link da carta, quem baixou cada exportação) e **fechamento da FASE 49** (interruptor do telão, aviso de QR repetido, categoria do crachá com cor do tema, declaração da foto guardada) — **+ defeito real de integridade** no veredito público — ADR-280…288 || [`docs/fase-16-sorteios-de-ponta-a-ponta.md`](docs/fase-16-sorteios-de-ponta-a-ponta.md) | Sorteios de ponta a ponta: suplentes, entrega do prêmio, chance por minutos, commit-reveal com semente selada, resultado público com nome mascarado, paginação do histórico, prévia ao vivo e os gatilhos de carta de presença total e revisor destaque | ADR-085 … 091 |
| [`docs/fase-52-fechar-o-que-abrimos.md`](docs/fase-52-fechar-o-que-abrimos.md) | **"Fechar o que abrimos"**: o **token de aviso** separado em claro × escuro com contraste **medido** e preso por catraca (o portão de acessibilidade ficou **sem isenções**), **um único `<main>` por tela**, **8 dos 13 cenários E2E** de volta ao verde (achando um **defeito real**: a emissão à mão do crachá recusava quem a tela oferecia), **E8 riscada** (o ZIP de certificados existe desde a F36) e **B6 corrigida** para 206 `console.*` |
| [`docs/fase-53-painel-e-areas-do-evento.md`](docs/fase-53-painel-e-areas-do-evento.md) | **Painel de prontidão e áreas de gestão**: a raiz do evento passou a dizer **o que falta para o evento ficar pronto** (pendências com o efeito e o caminho, e a certeza de que "está tudo certo" também é resposta) e a faixa de links virou **grade de cartões nos quatro grupos do trabalho** — no mesmo desenho da tela de administração. Sem navegação lateral, sem casco, **só a raiz do evento** |
| [`docs/fase-54-selo-de-contagem-nos-cartoes.md`](docs/fase-54-selo-de-contagem-nos-cartoes.md) | **Selo de contagem nos cartões**: cada área da raiz do evento passou a dizer **quanto há lá dentro** ("3 chamadas", "nenhuma vaga retida", "publicada"), contado **por evento** e só sobre o que está valendo, em **uma leitura** na transação de tenant. A frase é regra de domínio: zero aparece ("nenhuma chamada"), `null` significa **sem selo** (nunca zero inventado) e singular/plural são corretos. As vagas retidas continuam vindo do número que a tela já calcula — uma verdade por fato |
| [`docs/fase-55-secoes-viram-paginas.md`](docs/fase-55-secoes-viram-paginas.md) | **As seções da raiz viram páginas com cartão**: as quatro sanfonas que sobravam na raiz do evento viraram **páginas próprias com cartão** (Reconhecimento do comitê, Dados do evento, Salas e Programação), e a raiz ficou sendo **prontidão + mapa** — 341 linhas (eram 955) e **zero sanfonas**, preso no E2E. Entregue em 4 fatias verificadas, com os `data-testid` das seções preservados, os sete specs da Programação reapontados, as pendências do painel **linkando para o cartão** e os selos "N salas"/"N atividades" pelo caminho da FASE 54 |
| [`docs/fase-70-formulario-do-organizador.md`](docs/fase-70-formulario-do-organizador.md) | **A inscrição que não deixa buraco · o formulário que o organizador monta**: inscrever-se numa **ATIVIDADE** passa a **materializar** a inscrição no **EVENTO** — e o conserto é a **reserva de vaga MOVIDA** (a linha do evento nasce `EVENT_AUTO`, idempotente por `(eventId, userId)`, e o invariante é **uma reserva por pessoa por evento**; evento lotado **enfileira** e a oficina segue), com `registrationRequiresMembership` conferido **no SERVIDOR**. O organizador monta um **formulário por evento** (`Event.settings`, sem migração): **allowlist de seis tipos** com os **sensíveis proibidos por construção**, identificador **derivado do rótulo** (preservando a chave gravada), aviso declarado sobre texto livre, trilha por operação e **selo de contagem** na área nova (`null` = configuração inválida = **sem selo**). O participante vê e responde os campos **sem JavaScript** (mensagem do domínio, digitado de volta) e **apaga as próprias respostas** sem cancelar a inscrição; as respostas **não** saem no CSV nem no perfil público. O **fecho**: a porta **"Completar meus dados"** — a única de quem veio pela atividade — passou a pedir **também** os campos declarados, com **um componente**, o **mesmo validador** e **mescla** (as chaves do sistema por último), e a **corrida** da segunda inscrição simultânea (`DUPLICATE` indevido, **3 de 9** execuções isoladas) foi consertada; a **página de inscrição entrou no portão WCAG AA** (28 → **29 casos**, `ISENCOES = []`, **mutação provada**) e a varredura achou **3 violações antigas** que as telas irmãs já tinham corrigido — corrigidas **sem isenção**; a **linha de base visual** foi **medida antes de decidida** (0 pixel entre execuções; 1.662 px ao deslocar a janela em um dia): visual 22 → **23**. Declarou **A7** e **B10** | ADR-347 … 349 |
| [`docs/fase-173-linguagem-contraste-cookies.md`](docs/fase-173-linguagem-contraste-cookies.md) | **Linguagem, contraste do tema e aviso de cookies:** concordância com o número e rótulos de papel/plano (`ADR-608`), tema que não produz página ilegível (`ADR-609`) e aviso de cookies numa faixa (`ADR-610`); 35 dívidas | ADR-608 … 610 |
| [`docs/fase-174-antes-do-piloto.md`](docs/fase-174-antes-do-piloto.md) | **Antes do piloto:** `storage:reconcile` classifica pelo dono e nunca apaga o desconhecido (`ADR-611`), worker empacotado com esbuild — imagem de 1,58 GB para 303 MB (`ADR-612`), `npm run db:indexes` e 3 índices redundantes removidos (`ADR-613`); limpezas simuladas, à espera de confirmação; 35 dívidas | ADR-611 … 613 |
| [`docs/fase-172-painel-e-navegacao.md`](docs/fase-172-painel-e-navegacao.md) | **Painel do evento e navegação:** contagem única (`ADR-604`), período coerente (`ADR-605`), momento do evento (`ADR-606`) e modos do menu (`ADR-607`); 35 dívidas | ADR-604 … 607 |
| [`docs/fase-171-desempenho.md`](docs/fase-171-desempenho.md) | **Desempenho sob acesso simultâneo:** processos (`ADR-599`), transações (`ADR-600`), CPU (`ADR-601`), ao vivo (`ADR-602`) e imagens (`ADR-603`), com antes e depois; 35 dívidas | ADR-599 … 603 |
| [`docs/fase-170-operacao.md`](docs/fase-170-operacao.md) | **Operação:** backup cifrado (`ADR-595`), restauração comprovada e passo a passo de desastre (`ADR-596`), rastreamento de erros (`ADR-597`), Redis de fila e de cache separados (`ADR-598`) e ensaio do compose de produção; 35 dívidas | ADR-595 … 598 |
| [`docs/fase-169-endurecimento-de-producao.md`](docs/fase-169-endurecimento-de-producao.md) | **Endurecimento de Produção:** IP do cliente (`ADR-588`), cabeçalhos internos (`ADR-589`), limite nos formulários públicos (`ADR-590`), sessão revogada (`ADR-591`), infraestrutura e `docker-compose.prod.yml` (`ADR-592`), CSP com nonce e HSTS (`ADR-593`) e role de plataforma (`ADR-594`); 35 dívidas | ADR-588 … 594 |
| [`docs/fase-168-portao-verde-e-bloqueadores.md`](docs/fase-168-portao-verde-e-bloqueadores.md) | **Portão Verde e Bloqueadores de Produção:** CI no GitHub Actions (`ADR-587`), limite por conta e IP nos formulários de identidade (`ADR-582`), convite de palestrante com código ou e-mail confirmado (`ADR-583`, quita **E30**), `resolveOperationalTenant` em todas as portas (`ADR-584`), recusa de subida com segredo publicado (`ADR-585`) e tinta da marca no modo escuro (`ADR-586`); 35 dívidas | ADR-582 … 587 |
| [`docs/fase-167-api-mobile-openapi-e-contrato.md`](docs/fase-167-api-mobile-openapi-e-contrato.md) | **API Mobile v1 (Flutter) — Etapa 4 (OpenAPI 3.1.0 e Suíte de Contrato & Segurança):** `mobile-openapi-spec.ts` com as 13 operações mobile, `GET /api/mobile/v1/openapi.json` (`ADR-580`) e catraca bidirecional Spec × Disco + invariantes de segurança (`ADR-581`); 36 dívidas mantidas | ADR-580 … 581 |
| [`docs/fase-166-api-mobile-credenciamento-e-sync.md`](docs/fase-166-api-mobile-credenciamento-e-sync.md) | **API Mobile v1 (Flutter) — Etapa 3 (Credenciamento & Sync Offline):** `mobile-checkin-rules.ts` (lote até `200` leituras ordenado por `readAt`, `mapCheckinServiceErrorToMobileCode`) + 4 rotas REST (`contexto`, `ler`, `sync` idempotente, `fechar-sessoes`) com escopo `TENANT` + `EVENT` (`STAFF`, `ADR-578` … `579`); 36 dívidas mantidas | ADR-578 … 579 |
| [`docs/fase-165-api-mobile-participante.md`](docs/fase-165-api-mobile-participante.md) | **API Mobile v1 (Flutter) — Etapa 2 (Endpoints REST do Participante):** `mobile-participant-rules.ts` + 8 rotas REST (`eventos`, `minhas-inscricoes`, `minha-agenda`, `meu-cracha` com `badgeBack`, `certificados`, `minhas-mensagens` + `ler`, `gamificacao`) delegando a `src/lib/**` via `guardMobileTenantRoute` (`ADR-576`) e omitindo URLs brutas de sala online em `/minha-agenda` (`ADR-577`); 36 dívidas mantidas | ADR-576 … 577 |
| [`docs/fase-164-api-mobile-fundacao-bearer-e-me.md`](docs/fase-164-api-mobile-fundacao-bearer-e-me.md) | **API Mobile v1 (Flutter) — Etapa 1 (Auth Bearer, Guard e `/me`):** plugin `bearer()` no Better Auth, `mobile-api-rules.ts` (envelope `v1`, status HTTP, `resolveMobileTenantCapabilities`, `ADR-574`), `guardMobileTenantRoute` (`401 → 404 → 403`) e `GET /api/mobile/v1/me` com capacidades por papel (`ADR-575`); 36 dívidas mantidas | ADR-574 … 575 |
| [`docs/fase-163-verso-cracha-virtual-3d.md`](docs/fase-163-verso-cracha-virtual-3d.md) | **Crachá Virtual com Verso Personalizável e Giro 3D:** `badge-back-rules.ts` em `Event.settings.badgeBack` (fail-open, 3 estilos, arte, foil, Wi-Fi com cópia 1-clique e patrocinador, `ADR-572`), giro 3D acessível com `prefers-reduced-motion` em `/meu-cracha` e prévia ao vivo em `/dados#cracha-verso` (`ADR-573`); 36 dívidas mantidas | ADR-572 … 573 |
| [`docs/fase-162-srp-media-image-e-web-vitals.md`](docs/fase-162-srp-media-image-e-web-vitals.md) | **Onda 3 — Fatiamento SRP, `<MediaImage />` Responsivo e Web Vitals E2E:** `platform-forms.tsx` (`898 → 9`L) e `account-forms.tsx` (`928 → 151`L) em 11 submódulos `<= 300`L (`ADR-569`), `<MediaImage />` server-safe com sanitização e anti-CLS no `AppShell` (`ADR-570`) e regressão automatizada de LCP/CLS/TTFB em `/`, `/para-instituicoes` e `/eventos` (`ADR-571`); 36 dívidas mantidas | ADR-569 … 571 |
| [`docs/fase-161-command-palette-dynamic-e-optimistic.md`](docs/fase-161-command-palette-dynamic-e-optimistic.md) | **Command Palette (`Ctrl+K`), Code-Splitting (`next/dynamic`) e UI Otimista:** `<CommandPalette />` no `AppShell` derivado dos `navGroups` RBAC + 12 atalhos contextuais do evento ativo (`ADR-567`), `next/dynamic` com `<PageSkeleton />` em `midiakit`/`pesquisa` e `useOptimistic` + `toast` no `EventModulesPanel` (`ADR-568`); 36 dívidas mantidas | ADR-567 … 568 |
| [`docs/fase-160-streaming-skeletons-e-toast-global.md`](docs/fase-160-streaming-skeletons-e-toast-global.md) | **Streaming Skeletons em Rotas-Folha (`loading.tsx`) e Toast Global Acessível (`<Toaster />`):** `<PageSkeleton />` Server Component puro em 5 `loading.tsx` de rotas-folha (`/eventos`, `/dashboard`, `/panorama`, `/minhas-inscricoes`, `/minha-agenda`) preservando `ADR-410`, + `toast-rules.ts` (dedupe `1.5s`, FIFO `4`) e `<Toaster />` (`aria-live="polite"`) no `RootLayout` integrado ao `<CopyButton />` (`ADR-566`); 36 dívidas mantidas | ADR-566 |
| [`docs/fase-159-resiliencia-pico-inscricoes.md`](docs/fase-159-resiliencia-pico-inscricoes.md) | **Resiliência Sob Pico de Abertura de Inscrições (`P2028` Zerado + Duplo Clique na Fila):** `resolveRuntimeTxOptions` (`DB_TX_MAX_WAIT_MS`) + `DB_POOL_MAX=25` no `web` (`k6` 4.000/4.000 HTTP 200 sob 100 VUs, 0,00% erro) e mapeamento `already-in-event` → `DUPLICATE` em `enqueueEventRegistration` (`ADR-565`); 36 dívidas mantidas | ADR-565 |
| [`docs/fase-158-modulos-ativaveis-evento.md`](docs/fase-158-modulos-ativaveis-evento.md) | **Módulos Ativáveis por Evento (Perfis de Complexidade):** `event-modules-rules.ts` (8 módulos opcionais, 3 perfis prontos e *fail-open*, `ADR-564`), `saveEventModules` em `Event.settings.modules` sem migração, `<EventModulesPanel />` em `/dados#modulos` e filtragem da raiz do evento com banner discreto de ocultos; 36 dívidas mantidas | ADR-564 |
| [`docs/fase-157-higiene-e-midiakit-srp.md`](docs/fase-157-higiene-e-midiakit-srp.md) | **Rodada de Higiene Global (`npm test` 100% Verde) e Fatiamento SRP do `MediaKitEditor`:** 17 falhas em 11 catracas zeradas (`f61`, `f72`, `f76`, `f77`, `f78`, `f97`, `f107`, `f109`, `f119/I8`, `f121`, `f131`), extração de `SegmentConfirmationCard`, remoção de `withTenant` da página pública do evento e fatiamento de `media-kit-editor.tsx` (`1419 → ~340`L) em 8 subcomponentes `<= 300`L (`ADR-563`); 36 dívidas mantidas | ADR-563 |
| [`docs/fase-156-midiakit-ux-salvamento.md`](docs/fase-156-midiakit-ux-salvamento.md) | **Ergonomia de Salvamento, Status Real e Rodapé Fixo no Editor de Mídia Kit:** `evaluateMediaKitSaveState` (`ADR-562`) separando estado salvo no servidor do rascunho local (selo fiel ao banco + badge de pendência + CTA contextual), topo limpo para compartilhar/exportar e rodapé fixo (`sticky bottom-3`) no editor com `Publicar link público`, `Descartar`, `Ctrl+S` e guarda `beforeunload`; 36 dívidas mantidas | ADR-562 |
| [`docs/fase-155-vitrines-publicas.md`](docs/fase-155-vitrines-publicas.md) | **Atualização das Vitrines Públicas (`/` e `/para-instituicoes`):** catálogo declarativo puro `public-showcase-content.ts` (`ADR-561`), 4 pilares e banner institucional com 6 ganhos orientados a valor LGPD em `/` preservando `featured-events-section`, e `/para-instituicoes` com grade 3×3 (9 diferenciais cobrindo Mídia Kit, Finanças/Fomento, Anais, Credenciamento Offline, Estúdio de Certificados e NPS), faixa *Antes · Durante · Depois* e planos revisados; 36 dívidas mantidas | ADR-561 |
| [`docs/fase-154-pesquisa-analise-e-relatorio.md`](docs/fase-154-pesquisa-analise-e-relatorio.md) | **Pesquisa de Satisfação (Parte 2) — Painel Analítico, Gráficos, Temas, CSV Anônimo e Relatório PDF:** `survey-analytics-rules.ts` (`ADR-558`/`ADR-559`), `survey-report-pdf.ts` + rotas `/api/t/[slug]/pesquisa/exportar` e `/relatorio-pdf` (`ADR-560`) e `<SurveyAnalyticsPanel />` em `?aba=resultados` com filtros por perfil de NPS; 36 dívidas mantidas | ADR-558 … 560 |
| [`docs/fase-153-pesquisa-satisfacao.md`](docs/fase-153-pesquisa-satisfacao.md) | **Pesquisa de Satisfação Pós-Evento (Parte 1):** tabelas `event_surveys` e `event_survey_responses` sob RLS + FORCE (`ADR-555`), domínio puro `survey-rules.ts` (template pós-evento, NPS, zonas e `evaluateCertificateSurveyGate`, `ADR-556`), crédito idempotente de XP em falha-aberta (`ADR-557`), cartão em `RESULTADO`, `SurveyBuilder`, `SurveyResponseForm` e integração em `/certificados`; 36 dívidas mantidas | ADR-555 … 557 |
| [`docs/fase-152-midiakit-pdf-e-propostas.md`](docs/fase-152-midiakit-pdf-e-propostas.md) | **Mídia Kit (Parte 2) — PDF Vetorial (A4 & 16:9 com QR), Assistente de Bio e Propostas:** `renderMediaKitPdf` + `GET /api/t/[slug]/midiakit/pdf` (`ADR-552`), assistente `improveMediaKitBioLocal` em 3 tons com fallback opcional via `OPENAI_API_KEY` (`ADR-553`) e aba `7. Propostas` com conversão atômica 1-clique para `Sponsor` (`ADR-554`); 36 dívidas mantidas | ADR-552 … 554 |
| [`docs/fase-151-midiakit-patrocinio.md`](docs/fase-151-midiakit-patrocinio.md) | **Mídia Kit de Patrocínio (Split-Screen, 3 Layouts, Link Público e Propostas):** tabelas `event_media_kits` e `media_kit_inquiries` sob RLS + FORCE (`ADR-550`), domínio puro `media-kit-rules.ts`, serviço com importação 1-clique de cotas/parceiros e `viewCount` atômico, renderizador único `<MediaKitPreview />` entre editor Split-Screen e vitrine pública + formulário de proposta com IP mascarado (`ADR-551`); 36 dívidas mantidas | ADR-550 … 551 |
| [`docs/fase-150-emissao-lote-equipe-e-papeis.md`](docs/fase-150-emissao-lote-equipe-e-papeis.md) | **Emissão em Lote para Equipe e Papéis Acadêmicos sem Check-in:** `role-certificate-rules.ts` + `role-certificate-service.ts` + `issueEventRoleCertificatesAction` + `<RoleCertificatesBatchPanel />` para `ORGANIZER`, `SPEAKER`, `REVIEWER` e `AUTHOR` com carga horária configurável por papel sem exigir check-in (`ADR-549`); 36 dívidas mantidas | ADR-549 |
| [`docs/fase-149-politica-flexivel-certificados.md`](docs/fase-149-politica-flexivel-certificados.md) | **Política Flexível de Presença e Gráfico "Prévia de Contemplados":** evolução de `CertificatePolicy` (`mode: FREQUENCY\|ALL_REGISTERED`, `requireCheckOut`, `aggregateBy: ACTIVITY\|EVENT`, `defaultWorkloadMinutes`), revelação progressiva no `CertificatePolicyPanel` e gráfico SSR de 3 barras (`Total de inscritos · Com presença · Pela regra ativa`, `ADR-548`); 36 dívidas mantidas | ADR-548 |
| [`docs/fase-148-estudio-certificados-rotas-etapas.md`](docs/fase-148-estudio-certificados-rotas-etapas.md) | **Estúdio de Certificados em Rotas Dedicadas e Fluxo em 2 Etapas:** galeria reordenada (`Herdados da instituição` por último), rotas `/novo` (Etapa 1 com 3 campos) e `/[templateId]/editar` (Etapa 2 com Arte de fundo destravada logo após `Adicionar bloco` e `Atualizar prévia` no cabeçalho do Palco ao vivo, `ADR-547`); 36 dívidas mantidas | ADR-547 |
| [`docs/fase-147-loop-visivel-gamificacao.md`](docs/fase-147-loop-visivel-gamificacao.md) | **Loop Visível de Gamificação (Progresso & Missões no `/dashboard` + Marcador de Recompensas):** `dashboard-loop-rules.ts` + `<DashboardGamificationStrip />` no `/dashboard` (`ADR-546`) e `readClaimableTasksCount` exibindo badge de recompensas pendentes no menu lateral (`NavLink`), gaveta mobile e barra inferior (`MobileBottomNav`); 36 dívidas mantidas | ADR-546 |
| [`docs/fase-146-navegacao-mobile.md`](docs/fase-146-navegacao-mobile.md) | **Navegação Mobile do Dia do Evento (Barra Inferior `lg:hidden` + Cartões Mobile em Inscritos):** `buildMobileBottomNavItems`/`isMobileBottomNavItemActive` + `<MobileBottomNav />` fixo em `< lg` colocando `Agenda` e `Crachá` a 1 toque (`ADR-545`), `CookieConsentBanner` em `bottom-20 lg:bottom-4` e cartões mobile (`md:hidden`) em `/programacao/[activityId]/inscritos`; 36 dívidas mantidas | ADR-545 |
| [`docs/fase-145-fechamento-jornadas.md`](docs/fase-145-fechamento-jornadas.md) | **Fechamento de Jornadas (Sucessos Acionáveis, CTA Consciente e Empty States):** `resolveEventHeroCta` adaptando o CTA público do evento para inscritos (`ADR-544`), links diretos pós-inscrição (crachá/inscrições/agenda), `nextStep` no `AdminForm` (`Configurar evento →`) e CTAs nos empty states do participante; 36 dívidas mantidas | ADR-544 |
| [`docs/fase-144-convite-direto-por-evento.md`](docs/fase-144-convite-direto-por-evento.md) | **Convite Direto por Evento (`scope = 'EVENT'`):** `TenantInvitation.eventId` nulável + índice único parcial com `COALESCE` (`ADR-543`), `invitableEventRoles`/`evaluateAcceptance` permitindo aceite por novo voluntário ou membro ativo, e-mail e `/convite` destacando o evento, e convite externo direto em `/eventos/[id]/equipes` + badge de escopo em `/administracao/equipe`; 36 dívidas mantidas | ADR-543 |
| [`docs/fase-143-auditoria-dedicada.md`](docs/fase-143-auditoria-dedicada.md) | **Página Dedicada de Auditoria (`/administracao/auditoria`), Tradução Humana e Exportação CSV:** `audit-presentation-rules.ts` (tradução de ações/módulos/campos + `Antes → Depois`, `ADR-542`), `queryTenantAuditLog` paginado com filtros e KPIs LGPD, rota CSV auditada e item `Auditoria` no menu `OPERAÇÃO` (`tenant:audit:read`); 36 dívidas mantidas | ADR-542 |
| [`docs/fase-142-papeis-por-evento-e-ux-equipe.md`](docs/fase-142-papeis-por-evento-e-ux-equipe.md) | **Papéis por Evento (RBAC `EVENT`) e UX de Equipe / Equipes do Evento:** `event-role-rules.ts`, `event-role-service.ts`, `updateEventMemberRolesAction` com auditoria `PERMISSION_CHANGE` (`ADR-541`), `EventMemberRolesPanel` + checkboxes nos grupos em `/eventos/[id]/equipes` e badges diferenciando escopo de evento em `/administracao/equipe`; 36 dívidas mantidas | ADR-541 |
| [`docs/fase-141-inscritos-atividade-e-ux-programacao.md`](docs/fase-141-inscritos-atividade-e-ux-programacao.md) | **UX de Programação, Inscritos por Atividade e Lista de Presença (PDF + CSV):** domínio `activity-roster-rules.ts` com dias restantes e classificação (`ADR-539`), folha de presença A4 em PDF determinístico com e-mail mascarado e auditoria (`ADR-540`), KPIs + pendências + `Inscritos (N)` em `/programacao` e rota `/programacao/[activityId]/inscritos` com confirmação rápida e CSV auditado (`ATTENDANCES_CSV`); 36 dívidas mantidas | ADR-539 … 540 |
| [`docs/fase-140-ux-avaliador-parecer-e-artefatos.md`](docs/fase-140-ux-avaliador-parecer-e-artefatos.md) | **UX do Avaliador — Feedback Imediato, Leitura do Parecer Enviado e Tradução de Artefatos:** `formatSubmissionFileKindLabel` eliminando `BLIND_PDF` cru e `revalidatePath` em `submitReviewAction` (`ADR-537`), `ReviewForm` tratando `state?.ok` com rolagem ao topo, `router.refresh()`, resumo completo do parecer enviado + link para `/revisoes` e destaque de critérios pendentes (`ADR-538`); 36 dívidas mantidas | ADR-537 … 538 |
| [`docs/fase-139-perfil-avaliador-e-elegibilidade-revisores.md`](docs/fase-139-perfil-avaliador-e-elegibilidade-revisores.md) | **Perfil do Avaliador, Elegibilidade Real de Revisores e Clareza da Distribuição no Comitê:** tradução integral de `ReviewStatus` (`INVITED`/`ACCEPTED`/`IN_PROGRESS`/`SUBMITTED`/`DECLINED`/`RECUSED`), `formatAffinitySummary`, remoção de duplicidade `Atribuídos`/`Elegíveis` e `revalidatePath` em `assignReviewerAction` (`ADR-535`), inclusão de membros ativos `REVIEWER` em `loadReviewerCandidates` + `getMyReviewerProfile`/`saveMyReviewerProfile`/`saveReviewerProfileAction` e card `ReviewerProfileCard` em `/revisoes` (`ADR-536`); 36 dívidas mantidas | ADR-535 … 536 |
| [`docs/fase-138-ux-upload-e-confirmacao-submissao.md`](docs/fase-138-ux-upload-e-confirmacao-submissao.md) | **UX de Upload, Substituição/Remoção de Arquivos e Confirmação de Envio da Submissão:** `canRemoveSubmissionFile`, `removeSubmissionFile` + `removeSubmissionFileAction`, `SubmissionUploader` com dropzone, botão `Anexar arquivo` primário após seleção, `Substituir PDF` e `Remover` (`ADR-533`), `revalidatePath` em `submitSubmissionAction`, rolagem ao topo, banner verde `submission-submitted` e supressão de avisos de rascunho fora de `DRAFT` (`ADR-534`); 36 dívidas mantidas | ADR-533 … 534 |
| [`docs/fase-137-ux-onda3-comite-chamadas-revisoes.md`](docs/fase-137-ux-onda3-comite-chamadas-revisoes.md) | **UX Onda 3 — Comitê Científico, Chamadas de Propostas, Formulário Público e Pareceres:** `review-ux-rules.ts` eliminando enums crus em inglês no comitê e `DecisionForm` + badge de status e orientação sobre Protocolo de aceite (`ADR-531`), `CallCreateFields` em `chamadas/nova` (Título primeiro, auto-slug, `<Textarea>`, sem Voltar duplicado), contadores ao vivo em `ProposalForm` e progresso/slider destravado em `ReviewForm` (`ADR-532`); 36 dívidas mantidas | ADR-531 … 532 |
| [`docs/fase-136-ux-onda2-formulario-e-inscricoes.md`](docs/fase-136-ux-onda2-formulario-e-inscricoes.md) | **UX Onda 2 — Formulário Progressivo, Presets de Perguntas, Minhas Inscrições e Confirmações:** `registration-ux-rules.ts` (5 presets seguros, `fieldControlsForType`, `summarizeMyRegistrations`, `registrationStatusTone`), `RegistrationFieldForm` progressivo por tipo com presets em 1 clique e fallback No-JS (`ADR-529`), botão `Ver página de inscrição` no cabeçalho do formulário, resumo + badges semânticos em `/minhas-inscricoes` e link vazio de `/confirmacoes` corrigido para `/programacao` (`ADR-530`); 36 dívidas mantidas | ADR-529 … 530 |
| [`docs/fase-135-ux-onda1-criacao-e-programacao.md`](docs/fase-135-ux-onda1-criacao-e-programacao.md) | **UX Onda 1 — Criação de Evento, Nova Atividade, Confirmação Progressiva e Grade por Dia:** `schedule-ux-rules.ts` (`slugifyTitle`, `computeDurationMinutes`, `formatWorkloadHuman`, `groupActivitiesByDay`, `summarizeSchedule`), `EventCreateFields`/`ActivityCreateFields` com Título primeiro, auto-slug, auto-carga horária e `onlineUrl` reativo (`ADR-527`), `ConfirmationFields` progressivo em 1 linha no `AUTO` com fallback No-JS (`ADR-528`), grade agrupada por dia e ponte `Salas → Programação`; 36 dívidas mantidas | ADR-527 … 528 |
| [`docs/fase-134-estudio-ux-canva-completo.md`](docs/fase-134-estudio-ux-canva-completo.md) | **Estúdio de Certificados (Fase D: Miniaturas SVG, Identidade no Topo, Edição Direta e Tabela Recolhível):** correção das miniaturas SVG dos 5 presets + âncora `#editor`, barra de identidade e salvamento no topo (`Rascunho não salvo`, público-alvo e CTA primário), botão 1-clique `Personalizar este texto` + chips de variáveis (`ADR-525`), palco no modo `Ajustar` sem scroll horizontal com `role="group"` WCAG AA e tabela de coordenadas recolhida em `<details>` mantendo No-JS aberto (`ADR-526`); 36 dívidas mantidas | ADR-525 … 526 |
| [`docs/fase-133-estudio-zoom-grade-pdf-real.md`](docs/fase-133-estudio-zoom-grade-pdf-real.md) | **Estúdio de Certificados (Fase C: Zoom, Grade Magnética 5 mm, Prévia PDF Real e Tipografia/Assinaturas):** zoom no palco (`75%`/`100%`/`125%`), grade visual e encaixe magnético de `5mm` com prioridade ao centro + gerador de bloco de assinatura (`ADR-523`), rota `POST /api/t/[slug]/certificados/previa-pdf` usando o mesmo `renderCertificateLayoutPdf` da emissão real e amostra visual de fonte + atalho de assinatura no inspetor (`ADR-524`); 36 dívidas mantidas | ADR-523 … 524 |
| [`docs/fase-132-galeria-visual-png-e-clonagem-certificados.md`](docs/fase-132-galeria-visual-png-e-clonagem-certificados.md) | **Estúdio de Certificados (Fase B: Galeria Visual SVG, PNG/WebP→JPEG, Clonagem Herdada e Streaming):** conversão automática PNG/WebP→JPEG sRGB via `sharp` sem quebrar validação CMYK nem integridade de JPEG RGB (`ADR-521`), miniaturas SVG reais nos 5 presets, botão 1-clique "Personalizar cópia neste evento" em modelos herdados (com cópia do fundo sob quota) e barra de jornada em 3 passos + `<Suspense>` em `/eventos/[id]/certificados` (`ADR-522`); 36 dívidas mantidas | ADR-521 … 522 |
| [`docs/fase-131-estudio-visual-certificados-canva.md`](docs/fase-131-estudio-visual-certificados-canva.md) | **Estúdio Visual de Certificados (Fase A: Experiência Estilo Canva):** palco WYSIWYG ao vivo (`ResizeObserver`, texto/fonte/cor reais e encaixe magnético ao centro com linhas-guia, `ADR-519`), barra de 6 blocos rápidos em 1 clique, inspetor contextual com paleta curada/alinhamento na folha e `Desfazer`/`Refazer` (`Ctrl+Z`/`Ctrl+Y`) preservando a tabela/No-JS e a catraca F120 (`ADR-520`); 36 dívidas mantidas | ADR-519 … 520 |
| [`docs/fase-130-operacao-banco-storage-cache-e-dx-testes.md`](docs/fase-130-operacao-banco-storage-cache-e-dx-testes.md) | **Operação de Banco, Cache & Storage (`B5`, `B8`, `C6`) e DX Vitest:** Vitest Projects (`test:unit` paralelo × `test:integration` sequencial, `ADR-516`), eliminação de `unstable_cache` em `directory-service.ts` via Redis versionado + catraca (**B5**, `ADR-517`), retenção fail-closed de partições `audit_logs` + CLI `db:partitions:prune` (**B8**) e reconciliação Banco × MinIO com carência de 24h + CLI `storage:reconcile` (**C6**, `ADR-518`); **36 dívidas abertas** (temas B e C zerados) | ADR-516 … 518 |
| [`docs/fase-129-alertas-operacionais-e-streaming-metricas.md`](docs/fase-129-alertas-operacionais-e-streaming-metricas.md) | **Painel Operacional de Alertas, Streaming e Ergonomia em `/superadmin/metricas`:** projeção pura com títulos em português, leituras observadas sem ambiguidade, ordenação `firing` primeiro, layout agrupado (`Filas & Workers` × `Aplicação & Segurança`), atalho `/superadmin/rotinas` e detalhes Prometheus em `<details>` (`ADR-514`); isolamento da leitura Redis sob `<Suspense>`, `RefreshMetricsButton` e datas `pt-BR` (`ADR-515`); 39 dívidas mantidas | ADR-514 … 515 |
| [`docs/fase-128-ciclo-de-vida-acervo-eventos.md`](docs/fase-128-ciclo-de-vida-acervo-eventos.md) | **Ciclo de Vida no Acervo de Eventos:** atalho rápido `Editar dados` na listagem, clonagem de dados básicos em `DRAFT` descartando `settings.api` com guarda de quota (`ADR-511`), arquivamento/restauração com abas SSR `?situacao=todos\|ativos\|arquivados` (`ADR-512`) e exclusão lógica segura exigindo palavra `EXCLUIR` + senha atual via `auth.api.verifyPassword` liberando o slug com trilha `DELETE` (`ADR-513`); 39 dívidas mantidas | ADR-511 … 513 |
| [`docs/fase-118-faxina-codigo-morto-e-superficie-actions.md`](docs/fase-118-faxina-codigo-morto-e-superficie-actions.md) | **Faxina de Código Morto e Redução de Superfície de Server Actions:** exclusão de `badge-checkin-form.tsx`, remoção de 6 Server Actions `'use server'` sem consumidor (`loadAccount`, `checkInByBadgeAction`, `requestCertificateDownloadAction`, `enterTenantAction`, `adjustXpAction`, `saveSponsorQrAction`), fechamento de `export` em `deleteCertificateTemplateAction` e 5 componentes internos + catraca AST travando ações e componentes órfãos (`ADR-475`); e remoção de 32 funções mortas + 18 imports/helpers em cascata com `tsc --noUnusedLocals` zerado (`ADR-476`); 42 dívidas mantidas | ADR-475 … 476 |
| [`docs/fase-117-consolidacao-dry-primitivos-hooks-e-utilitarios.md`](docs/fase-117-consolidacao-dry-primitivos-hooks-e-utilitarios.md) | **Consolidação DRY de Primitivos de UI, Hooks e Utilitários Compartilhados:** módulos puros em `src/domain/shared/` (`asRecord`/`asRecordOrNull`, `round2`, `stripDiacritics`, `date-format`), `parseImageMime`, `buildPublicAssetUrl` e `getRedisUrl` (`ADR-472`); `form-data.ts`, `request-meta.ts` (lazy `next/headers`), `file-crypto.ts` e unificação de `*ActionState` sobre `ActionGuardState` (`ADR-473`); hooks `useIsInteractive`/`useCopyToClipboard` e primitivos `<CopyButton>`, `<ActionFeedback>` e `<SubmitButton>` em `@/components/ui`, com catraca estrutural DRY e `0 px` de regressão visual em `f62` (`ADR-474`); 42 dívidas mantidas | ADR-472 … 474 |
| [`docs/fase-116-cache-leitura-publica-api-v1-e-balcao.md`](docs/fase-116-cache-leitura-publica-api-v1-e-balcao.md) | **Cache de Leitura Pública, API v1 no Redis e Otimização de Payload/Streaming no Balcão:** cache JSON distribuído em Redis com invalidação O(1) por versão e falha aberta + `React.cache`/`Promise.all` na página pública sem vazar sessão/`onlineUrl` + `Cache-Control` CDN em `/validar/:code` sem cachear `NOT_FOUND` (`ADR-469`, `2,6×–3,2×` vazão); cache de envelope + `ETag` pós-portas de segurança na API v1 (`ADR-470`, `6,1×` vazão); e streaming de `CheckinDeskSummarySection` em `<Suspense>` + janela inicial de `25` cards sem busca em `/credenciamento` (`ADR-471`, `-35%` HTML); 42 dívidas mantidas | ADR-469 … 471 |
| [`docs/fase-115-contexto-sincronizado-e-fila-escalavel.md`](docs/fase-115-contexto-sincronizado-e-fila-escalavel.md) | **Sincronização de Contexto (Portaria × Atividade), Registro Manual Contextual e Fila Escalável no Credenciamento:** consolidação de 1 card por participante em ordem alfabética (`deduplicateByUser: true`) com mapas `registrationIdByContext` e `openSessionsByContext` (`ADR-466`); sincronização instantânea entre `MonitorConsole` e `CheckinQueue` via `CHECKIN_CONTEXT_EVENT` (`queue-context-banner` + selos de vínculo) e suporte a `contextKind`/`targetActivityId` em `checkIn`/`checkOut` para Portaria e atividades abertas ou restritas (`ADR-467`); e contenção de scroll (`max-h-[520px] overflow-y-auto`) na fila lateral para eventos de grande porte (`ADR-468`); 42 dívidas mantidas | ADR-466 … 468 |
| [`docs/fase-114-credenciamento-ux-e-app-router.md`](docs/fase-114-credenciamento-ux-e-app-router.md) | **Ergonomia de Balcão, Abas por URL e Refinos de App Router no Credenciamento:** separação em abas reais por query (`Balcão ao vivo` e `Autocredenciamento & Cartazes`), grade desktop 2 colunas (`lg:grid-cols-12`) com `<CheckinQueueSection>` isolada em `<Suspense>` + filtro rápido (`Todos`, `Aguardando`, `Presentes`) + aviso de truncamento, consolidação em 1 transação `withTenant` sem 2º `getRequestContext()` nem query duplicada de atividades (`ADR-463`); `monitor-feedback` acima de `<ScanGate>`, saída pontual sem alterar modo no `localStorage` e `ConfirmSubmitButton` no fechamento em massa (`ADR-464`); política antifraude recolhível, filtro rápido de atividades, `Copiar link`, `Cartaz com PIN`, rastreamento da última ação no `PointRow` e fuso explícito em `SelfCheckinManager` (`ADR-465`); 42 dívidas mantidas | ADR-463 … 465 |
| [`docs/fase-113-autocredenciamento-e-antifraude.md`](docs/fase-113-autocredenciamento-e-antifraude.md) | **Autocredenciamento e Autocheck-in por QR Code com Segurança Antifraude:** tabela `self_checkin_points` sob RLS + FORCE e índices parciais (`ADR-460`); políticas no evento (`Event.latitude`/`longitude` e `Event.settings.selfCheckin`), pontos para portaria e atividades, cartazes A4 vetoriais (PDF/SVG/PNG) em `/api/t/[slug]/credenciamento/cartaz` e Telão rotativo em `/t/[slug]/credenciamento/telao/[pointId]` (`ADR-461`); portal móvel `/t/[slug]/presenca/[token]` com geofencing Haversine + `maxAccuracyMeters`, PIN estático ou TOTP HMAC-SHA256 60s, prevenção de ubiquidade (`CONCURRENT_ACTIVITY_OPEN`), cooldown de saída e extensão de `checkIn` para `AttendanceSource.SELF_DECLARED` (`ADR-462`); 42 dívidas mantidas | ADR-460 … 462 |
| [`docs/fase-112-bloco-do-comite-e-fluxo-chair.md`](docs/fase-112-bloco-do-comite-e-fluxo-chair.md) | **O Bloco do Comitê Científico (`CHAIR`) no Painel e Fechamento do Fluxo Editorial:** separação semântica no domínio do painel entre `'comite'` (`/comite`, para a coordenação científica `CHAIR` com contagem real via `listSubmissionsForChair`) e `'pareceres'` (`/revisoes`, para avaliadores `REVIEWER`), permitindo que `CHAIR + REVIEWER` veja ambos os cartões sem alterar os 5 blocos de `OWNER`/`ADMIN` (`ADR-457`); curadoria e publicação de Anais (`/administracao/eventos/[id]/anais`, `EVENT_AREAS` e `proceedings-actions.ts`) abertas para `PERMISSIONS.SUBMISSION_DECIDE`, com atalho contextual no topo de `/comite` (`chair-proceedings-links`) e trilha de retorno ao comitê (`ADR-458`); e eliminação de 2ª resolução de `getRequestContext()` após `requirePagePermission` em `/comite/[submissionId]` e `/reconhecimento` (`ADR-459`); 42 dívidas mantidas | ADR-457 … 459 |
| [`docs/fase-111-anais-citacoes-e-indexacao.md`](docs/fase-111-anais-citacoes-e-indexacao.md) | **Publicação de Anais, Citações e Indexação (Custo Zero):** modelos `proceedings_volumes` e `proceedings_entries` sob RLS + FORCE com snapshot editorial imutável (`snapshotAuthors`, `snapshotAbstract`, `snapshotKeywords`, `ADR-453`); fluxo pós-aceite em `submissoes/[submissionId]` para envio de `CAMERA_READY` (`canUploadSubmissionFile`) e termo versionado (`proceedingsPermissionAcceptedAt`/`Version`), com exclusão estrita de `BLIND_PDF` (`canUseFileKindInProceedings`, `ADR-454`); painel administrativo (`/administracao/eventos/[id]/anais`), vitrine pública (`/anais` e `/anais/[protocol]`), caixa e download de citações (ABNT, APA, BibTeX, RIS), streaming inline seguro de PDF (`/anais/[protocol]/arquivo` sob `canServeFile`, `ADR-455`), metatags Highwire Press (`citation_*`) + Dublin Core (`DC.*`) + JSON-LD `ScholarlyArticle`, `/sitemap.xml`, `/robots.txt` e OAI-PMH 2.0 (`/api/oai` via `systemClient` + `withTenant` e por evento, `ADR-456`); 42 dívidas mantidas | ADR-453 … 456 |
| [`docs/fase-110-privacidade-consentimento-conta-e-observabilidade.md`](docs/fase-110-privacidade-consentimento-conta-e-observabilidade.md) | **Privacidade, Consentimento Real, Autoatendimento de Conta e Observabilidade:** páginas públicas versionadas `/privacidade` (inventário `2026.11-v1`), `/termos` e `/acessibilidade` ligadas nos rodapés sob `<PageHeader>`; tabela de plataforma `cookie_consents` (sem RLS e revogada para `eventflow_app`) + banner `<aside>` não-modal funcional sem JavaScript com escolha real entre essenciais e preferências (`ESSENTIAL_ONLY` apaga e bloqueia `ef_tema`/`ef_nav`) (`ADR-449`); snapshot versionado do consentimento (`consentVersion`/`consentText`) em `registrations` visível em `/t/[slug]/minhas-inscricoes` + mascaramento de IP (`maskIpAddress` IPv4 `/24` e IPv6 `/48`) em trilhas, cookies e sessões (`ADR-450`); autoatendimento de exclusão/anonimização de conta em `/conta` (`deleteOwnAccount`) (`ADR-451`); alertas operacionais em `/api/metrics` e `/superadmin/metricas` (**B9 quitada**) + migração de 238 `console.*` de servidor para `logger` com catraca AST (**B6 quitada**, 44 → 42 dívidas) (`ADR-452`) | ADR-449 … 452 |
| [`docs/fase-109-fechamento-ux-react19-e-app-router.md`](docs/fase-109-fechamento-ux-react19-e-app-router.md) | **Fechamento Final de UX, React 19 & App Router:** `AdminForm` mantendo `useUnsavedChanges` após salvamento (`warnUnsaved` em `dados` e `meu-perfil-publico`), `CreateSubmissionForm` filtrando trilhas por evento e preservação pós-erro `{ ok: false }` via `values`/`defaultChecked` em `RequestResetForm`, `EventRegistrationDataForm`, `CertificatePolicyPanel`, `LeadStatusForm` e `ClaimInviteForm` (`ADR-446`); `<GetSearchForm>` preservando `submitter` em 9 rotas/componentes GET restantes, `<AppLink>` em 4 clientes (`AccountForms`, `SponsorQrCreateForm`, `RaffleHistory`, `RaffleStage`) e `startTransition` programático em `UnsavedChangesDialog`/`ClaimSpeakerInviteForm` (`ADR-447`); `<FormStatusButton>` com `useFormStatus()` em Server forms, rótulos `pending` alinhados, fuso explícito em `meu-cracha` e `suppressHydrationWarning` em 6 clientes `.toLocale*String('pt-BR')` (`ADR-448`); 44 dívidas mantidas | ADR-446 … 448 |
| [`docs/fase-108-polimento-ux-react19-e-app-router.md`](docs/fase-108-polimento-ux-react19-e-app-router.md) | **Polimento Final de UX, React 19 & App Router:** `TenantMenu` (`useFormStatus` no botão de troca de instituição, `<AppLink>`, `Escape`/clique externo/rota) e `useActionState` direto sem closure em `MemberRolesForm`/`InviteMemberForm` preservando `$ACTION_*` No-JS (ADR-442); preservação pós-erro `{ ok: false }` via `values` e `defaultChecked` seguro contra `form.reset()` em `InstitutionLeadForm`, `AccountProfileForm`, `AccountEmailForm`, `EventRegistrationForm` e `EventApiSectionsForm` (ADR-443); `useUnsavedChanges` em `AuthorEditor`, `EventApiSectionsForm` e `SubmissionUploader` (`disabled={isBusy}`), além de `MobileNav` acessível com `role="dialog"`, focus trap, `inert` no fundo, retorno de foco e fechamento na troca de rota (ADR-444); e `<GetSearchForm>` progressivo nas 7 rotas GET, `pending`/`startNavigationProgress()` padronizados e preservação explícita de `RouteProgress`/`RouteLoadingSkeleton` sem `loading.tsx` em layouts pais (Armadilha 107 / ADR-410) (ADR-445); 44 dívidas mantidas | ADR-442 … 445 |
| [`docs/fase-107-fechamento-estado-formularios-pending-applink-e-popstate.md`](docs/fase-107-fechamento-estado-formularios-pending-applink-e-popstate.md) | **Fechamento de Preservação de Estado, `pending` em Diálogos, `AppLink` Canônico, `popstate` e Alinhamento de Filtros:** preservação pós-erro `{ ok: false }` em `AdminForm` (`useActionState(action, null)` direto mantendo `$ACTION_*` SSR sem JS + sync em render), `MessageComposer`, `SpeakerProfileForm`, `SpeakerNotesForm`, `ProposalAcceptancePanel`, `RegistrationForm`, `ShareCardPanel` e `AuthForm` (ADR-439); interceptador global de `popstate` (`ensurePopstateInterceptor()`) na carga do módulo `use-unsaved-changes.ts` antes dos efeitos do `AppRouter` acionando `<UnsavedChangesDialog />` em `history-back` (ADR-440); bloqueio `pending` em diálogos e botões críticos, migração final de `<AppLink>` em `ProposalForm` e `AreaError` com catraca no Vitest impedindo import direto de `next/link`, e paridade de `ParticipantFilterBar` (`aria-live` silencioso inicial, `isContentEditable` no `/`, `(×)` e `Escape`); 44 dívidas mantidas | ADR-439 … 441 |
| [`docs/fase-106-fechamento-ux-formularios-e-filtros.md`](docs/fase-106-fechamento-ux-formularios-e-filtros.md) | **Fechamento de UX em Formulários Acadêmicos e Filtros Operacionais:** estado controlado e guardião de rascunhos (`useUnsavedChanges`) em `ReviewForm`, `DecisionForm` e `CreateSubmissionForm` (com `KeywordsInput` controlado), impedindo o reset automático do React 19 em retornos `{ ok: false }`, e substituição do último `window.confirm` pelo `<UnsavedChangesDialog />` (`ConfirmDialog` global no `RootLayout`, ADR-437); botão de limpeza rápida `(×)`, guarda `isContentEditable` no atalho `/`, cancelamento de debounce em `Escape`/unmount e CTA `"Limpar busca"` via `AppLink` no estado vazio de `CheckinQueue` (ADR-438); e silêncio inicial da região `aria-live="polite"` até a primeira interação em `ComiteFilterBar` com `aria-label="Aplicar filtros"`, botão `(×)` e limpeza de timer no unmount; 44 dívidas mantidas | ADR-437 … 438 |
| [`docs/fase-105-polimento-ux-acessibilidade.md`](docs/fase-105-polimento-ux-acessibilidade.md) | **Polimento de UX, Acessibilidade Assistiva e Guardião de Rascunhos:** guardas de navegação por teclado (`shouldIgnoreListKeyEvent` e `clampListIndex` em `src/hooks/keyboard-navigation.ts`) para evitar sequestro de `Enter`/`Espaço` em links, botões, `summary` e `contentEditable` no `ParticipantDirectory` e `CheckinQueue` (ADR-435); silêncio inicial da região `aria-live="polite"` no `FavoriteButton` até a primeira interação na sessão (ADR-436); rastreamento completo de `keywords` (`KeywordsInput` controlado opcional) no `isDirty` de `SubmissionDraftForm` com rótulo `"Salvando…"` durante `pending`; e prevenção de falsos positivos em `useUnsavedChanges` ao abrir links em nova aba ou clicar na mesma URL; 44 dívidas mantidas | ADR-435 … 436 |
| [`docs/fase-104-refinamento-ux-e-resiliencia.md`](docs/fase-104-refinamento-ux-e-resiliencia.md) | **Refinamento de UX: Feedback de Rollback Otimista, Auto-scroll Operacional por Teclado, Empty States Acionáveis, Limpeza Rápida de Filtros e Expansão de Proteção de Rascunhos:** tratamento explícito de falhas em mutações otimistas com rollback perceptível e anúncio acessível (`aria-live="polite"` e `role="alert"`) em `FavoriteButton` e `ConfirmationItemsChecklist`, com preservação de `NEXT_REDIRECT` para redirecionamento anônimo legítimo (ADR-432); auto-scroll suave (`scrollIntoView`) e região viva de acessibilidade na navegação por teclado (`ArrowDown`/`ArrowUp`) no credenciamento (`CheckinQueue`) e diretório (`ParticipantDirectory`) sem salto visual (ADR-433); empty states acionáveis com restauração rápida de filtros em 1 clique no diretório e confirmações (ADR-434); guardião de rascunhos (`useUnsavedChanges`) expandido para `ProposalForm` e `SubmissionDraftForm` contra perda acidental; e botão de limpeza instantânea `(×)` com cancelamento de debounce em `ParticipantFilterBar`; 44 dívidas mantidas | ADR-432 … 434 |
| [`docs/fase-103-ux-operacional-microinteracoes-streaming-e-resiliencia.md`](docs/fase-103-ux-operacional-microinteracoes-streaming-e-resiliencia.md) | **Excelência de UX operacional: micro-interações otimistas, streaming de dados, teclado power-user e proteção de rascunho:** `FavoriteButton` 100% otimista no React 19 (`useOptimistic` + `useTransition` em 0ms com progressive enhancement nativo do `<form action={toggleFavoriteAction}>` preservado para No-JS); streaming e Suspense granular em `/participantes` (`ParticipantResults` sob `<Suspense key={filterKey} fallback={<ParticipantSkeleton />}>`, mantendo `PageHeader` e `ParticipantFilterBar` reativos); fila de confirmação reativa e otimista (`ConfirmationItemsChecklist` com `useOptimistic` e `resolveConfirmationItemAction` instantâneo sem flash de página inteira); expansão canônica do `AppLink` (`Breadcrumbs` e link de volta do `PageHeader` preservando o contrato de Server Component com 0 hooks); navegação operacional por teclado (`ArrowDown`/`ArrowUp` + `Enter`) em `CheckinQueue` e `ParticipantDirectory`; proteção de rascunho em editores críticos (`useUnsavedChanges` no editor visual de certificados contra perda acidental); 44 dívidas mantidas | ADR-429 … 431 |
| [`docs/fase-102-progresso-unificado-checkin-idiomatico-e-filtros-operacionais.md`](docs/fase-102-progresso-unificado-checkin-idiomatico-e-filtros-operacionais.md) | **Consolidação de progresso global, check-in idiomático React 19 e filtros operacionais reativos:** guarda contra mesma URL em `AppLink` e `RouteProgress` semântico acessível (`sr-only`) ouvindo eventos globais sem duplicidade visual (ADR-426); `CheckinQueue` refatorado para uso idiomático de `useActionState` conectado a `<form action={formAction}>` com `setOptimisticInside` no payload de transição, bloqueio estrito por `pending || isPending` e rollback seguro (ADR-427); `/comite` com transição suave sem flash de esqueleto realocando `key={filterKey}` para `<ComiteResults>`, e filtros operacionais reativos no balcão e participantes com debounce de 300ms, atalhos `/` e `Escape` e preservação No-JS (ADR-428); 44 dívidas mantidas | ADR-426 … 428 |
| [`docs/fase-101-reatividade-empirica-e-testes-comportamentais.md`](docs/fase-101-reatividade-empirica-e-testes-comportamentais.md) | **Correção empírica da reatividade, interceptação real de links e useOptimistic estável:** restauração do listener na fase de captura (`capture: true`) com guardas granulares (`data-no-progress`, `role="button"`, URLs iguais descartadas) e componente `<AppLink>` com prop `onNavigate` nativa do Next.js 16 para a barra global (ADR-423); `CheckinQueue` adota transição assíncrona real (`startTransition(async () => ...)`), mantendo o feedback "Credenciando agora…" e desabilitando o botão contra duplo clique até resposta do servidor (ADR-424); e `ComiteFilterBar` verifica idempotência de URL antes de ativar a barra de progresso (ADR-425); 44 dívidas mantidas | ADR-423 … 425 |
| [`docs/fase-100-correcoes-reatividade-e-suspense.md`](docs/fase-100-correcoes-reatividade-e-suspense.md) | **Correções críticas de reatividade, suspense cirúrgico e comportamento operacional:** `/comite` desacopla a entrega do shell (PageHeader + ComiteFilterBar imediatos) e delega o carregamento a `ComiteResults` sob Suspense real com `SubmissionsListSkeleton` (ADR-420); `CheckinQueue` unifica `useActionState` com `useOptimistic` garantindo feedback de erro persistente (`role="alert"`) no balcão (ADR-421); `NavigationProgressBar` escuta no borbulhamento respeitando `defaultPrevented`, suporta navegação programática (`startNavigationProgress`) e `motion-reduce`; e `ComiteFilterBar` adota `latestFiltersRef` contra stale closures, limpeza real com `Escape`, trava de atalho em `contentEditable` e anúncio acessível via `aria-live`; 44 dívidas mantidas | ADR-420 … 422 |
| [`docs/fase-99-ux-reatividade-e-foco-operacional.md`](docs/fase-99-ux-reatividade-e-foco-operacional.md) | **Excelência de UX, reatividade e foco operacional (`NavigationProgressBar`, filtros `useTransition`, `useOptimistic`, suspense granular e atalhos):** `NavigationProgressBar` no layout raiz entrega feedback visual suave em navegações internas; `/comite` ganha `ComiteFilterBar` com debounce (300ms) e `useTransition` (scroll estável), além de `<Suspense>` local com `SubmissionsListSkeleton`; credenciamento em `/credenciamento` adota `useOptimistic` do React 19 para feedback instantâneo no balcão e autofocus no leitor de crachá; atalho `/` foca busca e `Esc` limpa; e empty states de `/revisoes` e `/certificados` passam a orientar os próximos passos com CTAs diretos; 44 dívidas mantidas | ADR-415 … 419 |
| [`docs/fase-98-submissoes-comite-e-concorrencia.md`](docs/fase-98-submissoes-comite-e-concorrencia.md) | **Destravar `/submissoes` (visão do autor), cockpit de avaliação do comitê científico (`/comite`) e concorrência de consultas (`/revisoes` e `/administracao/equipe`):** `/submissoes` unificada em **1 única transação `withTenant`** com catálogo direto e links clicáveis para chamadas de propostas ativas (`#chamadas-abertas`); `listSubmissionsForChair` enriquecida com `eventId`, `eventTitle`, `eventSlug`, `callTitle`, e suporte a filtros por evento, situação/quórum e busca textual; cockpit `/comite` em **1 única transação `withTenant`** com barra de filtros e cards de métricas agregadas; `listReviewerTasks` consolidada em **1 transação `withTenant`** com cards de métricas em `/revisoes`; e paralelização via `Promise.all` em `/administracao/equipe`; 44 dívidas mantidas | ADR-412 … 414 |
| [`docs/fase-97-unificacao-missoes-palestrantes-loading-e-pos-criacao.md`](docs/fase-97-unificacao-missoes-palestrantes-loading-e-pos-criacao.md) | **Unificação de Missões e Palestrantes em cockpit limpo + transação única, `loading.tsx` com `htmlLimitedBots` e confirmação pós-criação (`backHref` + Toast):** `/administracao/missoes` (com `/missoes/nova` e `/missoes/[missionId]/editar`, 404 uniforme e `eventId` preservado) e `/administracao/eventos/[eventId]/palestrantes` (com `/palestrantes/novo` e `getAdminEvent` componível com `tx`) rodam em **1 única transação `withTenant`**; `/t/[tenantSlug]/(app)/loading.tsx` e `/superadmin/loading.tsx` entregam skeletons instantâneos em transições `<Link>` com `htmlLimitedBots: /.*/` preservando HTTP 404 real em `page.goto`; e as **9** rotas dedicadas conectam `backHref`/`backLabel` com `scrollIntoView` + Toast flutuante; 44 dívidas mantidas | ADR-409 … 411 |
| [`docs/fase-96-pool-transacao-unica-edicao-de-carta-e-fronteira.md`](docs/fase-96-pool-transacao-unica-edicao-de-carta-e-fronteira.md) | **Pool explícito (`PrismaPg`), transação única por render, edição dedicada de carta (`/cartas/[cardId]/editar`), busca na concessão, hidratação determinística e fronteira cliente/servidor:** `resolveRuntimePoolConfig` e `resolveAdminPoolConfig` dimensionam explicitamente o `pg.Pool`; `deleteCardTemplate` serializa contagens na mesma conexão `tx`; `listCardTemplates`, `getCardTemplateForEdit` e `listAdminEvents` aceitam `tx?: TxClient` opcional e consolidam `/administracao/cartas` em **1 única transação `withTenant`** (eram 4); a edição de 26 campos saiu do `<details>` inline da galeria para a rota dedicada `/administracao/cartas/[cardId]/editar` (404 uniforme) e a concessão manual ganhou busca GET `?participante=` + aviso de truncamento; `ProposalAcceptancePanel` formata `decidedAt` no `eventTimeZone` e `ActiveSessionsList` usa `<time suppressHydrationWarning>`; `ambientTenantId` removido; catraca AST `'use client'` e `revalidateTenantArea` | ADR-403 … 408 |
| [`docs/fase-95-separacao-cadastro-de-cartas.md`](docs/fase-95-separacao-cadastro-de-cartas.md) | **Separação do cadastro de cartas colecionáveis (`/cartas/nova`) e cockpit limpo de cartas (`/cartas`):** o formulário de 26 campos de criação de carta saiu da listagem e virou Server Component dedicado (`/administracao/cartas/nova`), com os campos unificados no componente compartilhado `CardFormFields`, `PageHeader` semântico (breadcrumbs com link de retorno a `/cartas`, eyebrow `operacao`), volta nativa e validações declaradas; a listagem virou cockpit limpo com botão primário no slot `actions` (`data-testid="btn-nova-carta"`), cards de cartas colecionáveis elevados em branco (`rounded-xl border border-border bg-card p-5 shadow-sm transition-shadow hover:shadow-md`), container de concessão de cartas em card branco e empty state atualizado apontando para `/cartas/nova`; 44 dívidas mantidas | ADR-402 |
| [`docs/fase-94-separacao-cadastro-de-patrocinador.md`](docs/fase-94-separacao-cadastro-de-patrocinador.md) | **Separação do cadastro de patrocinador (`/patrocinadores/novo`) e cockpit limpo de patrocinadores (`/patrocinadores`):** o formulário de 12 campos e a cópia de edições anteriores saíram da listagem e viraram Server Component dedicado (`/administracao/eventos/[eventId]/patrocinadores/novo`), encapsulado no card padrão da plataforma (`rounded-xl border border-border bg-card p-6 shadow-sm`) com `PageHeader` semântico (breadcrumbs com retorno a `/patrocinadores`, eyebrow `operacao`), volta nativa e validações declaradas; o painel de patrocinadores virou cockpit limpo com botão primário no slot `actions` (`data-testid="btn-novo-patrocinador"`), cards de cotas e patrocinadores destacados em branco elevado e estado vazio atualizado apontando para `/patrocinadores/novo`; 44 dívidas mantidas | ADR-401 |
| [`docs/fase-93-separacao-cadastro-de-chamada.md`](docs/fase-93-separacao-cadastro-de-chamada.md) | **Separação do cadastro de chamada (`/chamadas/nova`) e cockpit limpo de chamadas (`/chamadas`):** o formulário de 11 campos e o editor de rubrica saíram da listagem e viraram Server Component dedicado (`/administracao/eventos/[eventId]/chamadas/nova`), encapsulado no card padrão da plataforma (`rounded-xl border border-border bg-card p-6 shadow-sm`) com `PageHeader` semântico (breadcrumbs com retorno a `/chamadas`, eyebrow `operacao`), volta nativa e validações declaradas; o painel de chamadas virou cockpit limpo com botão primário no slot `actions` (`data-testid="btn-nova-chamada"`), cards de chamadas destacados em branco e estado vazio atualizado apontando para `/chamadas/nova`; 44 dívidas mantidas | ADR-400 |
| [`docs/fase-92-padronizacao-cards-de-salas.md`](docs/fase-92-padronizacao-cards-de-salas.md) | **Padronização em cards brancos e cadastro in-page de salas:** a tela de `/salas` foi estruturada em dois cards brancos destacados (`bg-card rounded-xl border border-border shadow-sm`): Card 1 (listagem de salas com badges de capacidade, edição expansível e exclusão com diálogo; empty state com container card) e Card 2 (formulário `create-room` in-page para setup rápido em lote sem fricção de navegação); retrocompatibilidade contratual total preservada; 44 dívidas mantidas | ADR-399 |
| [`docs/fase-91-separacao-cadastro-de-atividade.md`](docs/fase-91-separacao-cadastro-de-atividade.md) | **Separação do cadastro de atividade (`/programacao/nova`) e cockpit limpo da programação (`/programacao`):** o formulário de criação de atividade saiu da listagem e virou Server Component dedicado (`/administracao/eventos/[eventId]/programacao/nova`), encapsulado no card padrão da plataforma (`rounded-xl border border-border bg-card p-6 shadow-sm`) com `h2` semântico, `PageHeader` (breadcrumbs com retorno a `/programacao`, eyebrow `operacao`), volta nativa e validações declaradas; a programação virou cockpit limpo com botão primário no slot `actions` (`data-testid="btn-nova-atividade"`), estado vazio atualizado apontando para `/programacao/nova`; 44 dívidas mantidas | ADR-398 |
| [`docs/fase-90-separacao-cadastro-de-evento.md`](docs/fase-90-separacao-cadastro-de-evento.md) | **Separação do cadastro de evento (`/eventos/novo`) e cockpit limpo do acervo (`/eventos`):** o formulário de 17 campos de criação de evento saiu da listagem e virou Server Component dedicado (`/administracao/eventos/novo`), com `PageHeader` semântico (breadcrumbs com link de retorno a `/eventos`, eyebrow `operacao`), volta nativa e validações declaradas; a listagem virou cockpit limpo com botão primário no slot `actions` (`data-testid="btn-novo-evento"`), estado vazio atualizado mantendo link de evento de exemplo; 44 dívidas mantidas | ADR-397 |
| [`docs/fase-89-contexto-cache-query-evento-e-tema.md`](docs/fase-89-contexto-cache-query-evento-e-tema.md) | **Performance RSC no shell e contexto (`React.cache` + `Promise.all`), `?evento=` descartado com aviso (`E89`) e fronteira estrita do `.ef-theme` (`E90`):** `readRequestContext = cache(...)` em `src/lib/auth/session.ts` deduplica sessão, vínculos e principal entre `TenantLayout`, `requirePagePermission` e as páginas filhas (**2 → 1** por render RSC, provado em `f75-contexto-uma-vez.test.ts`), e as **3 portas** do menu lateral rodam em `Promise.all`; `resolveEventQuerySelection` + `discardedEventSelectionNotice` (`src/domain/validation/query-filter-rules.ts`) anunciam com `<Alert tone="warning">` o descarte de `?evento=` malformado, repetido ou ausente de `events` nas **5 telas** (`/credenciamento`, `/credenciamento/crachas`, `/meu-cracha` e `/minha-agenda` com `fallback: 'first'`; `/participantes` com `fallback: 'all'`); e os **12 arquivos** fora do `.ef-theme` migraram de `.ef-*`/`event-theme.css` para tokens semânticos da plataforma, com `descadastro.png` regravada (23/23 a 0 px) e catraca de fonte. Quitou **E89** e **E90** (46 → **44**) | ADR-394 … 396 |
| [`docs/fase-88-leitura-unica-signout-e-catches.md`](docs/fase-88-leitura-unica-signout-e-catches.md) | **Leitura única no render (`I10`), `signOut` único na suíte (`I9`) e varredura dos `catch` silenciosos (`B10`):** `readSponsorAccess` com `React.cache` sobre dois primitivos `(tenantId, userId)` deduplica `listSponsorAccess` entre `TenantLayout`, `DashboardPage` e `SponsorAreaPage` (**2 → 1 consulta** por render, mantendo `listSponsorAccess` pura); os **5** blocos `catch` das contagens e leituras tolerantes (`certificateQueueStats`, `certificateDurationSample`, `emailQueueStats`, `resolveEntryDestinationForUser` e `isEmailChange`) ganharam log estruturado obrigatório preservando o retorno degradado (`null`/`false`); e o helper único `signOut(page, origin)` (`data: {}` + `headers: { origin }` + `expect(response.ok()).toBe(true)`) substituiu as **101 chamadas** em **81 arquivos `.spec.ts`** que recebiam `415 Unsupported Media Type` sem limpar o cookie de sessão. Quitou **I10**, **B10** e **I9** (49 → **46**) | ADR-391 … 393 |
| [`docs/fase-87-rebrand-koveno.md`](docs/fase-87-rebrand-koveno.md) | **O rebrand que fecha: a marca visível × o identificador de memória** — `EMAIL_FROM`, `appName`/`issuer` do 2FA, `/Creator`/`/Producer` dos 3 PDFs, o `PRODID` do `.ics` e a amostra do certificado passaram a **Koveno**; ficaram roles, buckets, cookies, rótulos `eventflow:*`, o `UID` do `.ics`, `@eventflow.test`, a senha de fixture e o namespace `--ef-*`, cada um com um custo concreto (sessão, migração, arquivo órfão, link já emitido); o remetente era o último ponto antigo e a prova exigiu **3 ângulos**; a nota de rebrand no README e no histórico, e os **96 documentos de fase intactos**. ![rebrand Koveno](docs/imagens/f87-rebrand-koveno.png) | ADR-389/390 |
| [`docs/fase-86-certificados-por-evento.md`](docs/fase-86-certificados-por-evento.md) | **O certificado é do evento: o corpo, o modelo e a régua** — a **E92** quitada (a presença soma por pessoa × atividade, com teto na janela; a Gabi deixou de ser descartada 2×, **2 → 4 certificados**, **10 → 8 descartes**); o **corpo** como elemento `BODY` com gabarito `{{chave}}`, **12 variáveis** e limite **2.000** medido, resolvido **uma vez** (`bodyText` + `corpo` assinados) e com o **hash dos 5 presets intacto**; o editor com `textarea`, legenda, contador, **duas prévias**, "não cabe" com "Aumentar a caixa" e o conflito `BODY` + `{{corpo}}` recusado; a rota de modelos **do evento** (`EVENT_MANAGE`, 404 antes da consulta), a **posse do `eventId`** e "Modelo deste evento" com o `INVALID` denunciado; a **política** em `Event.settings.certificatePolicy`, leitor tolerante, **três caminhos** e congelamento `{policy, entries}` **não assinado**. ![certificados por evento](docs/imagens/f86-certificados-por-evento.png) | ADR-386 … 388 |
| [`docs/fase-85-emissao-do-evento.md`](docs/fase-85-emissao-do-evento.md) | **A emissão é do evento, e a simulação é o mesmo serviço:** o cartão "Certificados" do grupo Resultado apontava para o **inventário** da instituição e passou a abrir a **página do evento** (com `certificate:issue`, 404 antes da consulta e topo único); o painel de lote virou componente de evento e a tela **simula antes de disparar** — quatro contadores, `previewEventCertificates` com a MESMA `evaluateEligibility` e os MESMOS fatos, **6 chamadas Prisma fixas** contra 7 por pessoa (2.100 em 300), o **motivo do descarte** preservado, estimativa por `Job.processedOn/finishedOn` com **amostra mínima 5** e a fila só com o que `certificateQueueStats` devolve. A igualdade foi provada com **6 pessoas / 1 elegível / 2 emitidos = 2 previstos / 10 descartes texto a texto / 0 escritos pelo preview**; a tela `/certificados` perdeu o lote e a dívida **E92** (soma por LINHA de attendance) ficou declarada. ![emissão do evento](docs/imagens/f85-emissao-do-evento.png) | ADR-384 … 385 |
| [`docs/fase-84-painel-e-acessos.md`](docs/fase-84-painel-e-acessos.md) | **O painel é do perfil, e a prova do RBAC é da identidade:** o painel deixou de ser a parede de permissões e passou a mostrar até 5 atalhos por perfil (regra pura com precedência, teto e anúncio do que ficou de fora, e colapso de destino repetido antes do teto); a prova do RBAC foi para `/conta`, com o papel pelo rótulo e o número de permissões efetivas; o contexto é resolvido uma vez (1 + 1), os contadores vêm de `getAdminOverview` (com `deletedAt`) e o painel lê 6 fontes no pior perfil; `FINANCE` fica no estado vazio, `CHAIR` no de `/revisoes` e o bloco `comite` fica proposto. ADR-382/383 |
| [`docs/fase-83-vinculo-e-residuo.md`](docs/fase-83-vinculo-e-residuo.md) | **O vínculo com significado e o resíduo que ninguém apagava:** o contexto implícito deixou de ser "o primeiro vínculo `ACTIVE` na ordem alfabética" (que levava uma pessoa real à **instituição-resíduo** de uma fixture) e passou a ter **desempate declarado** — `MEMBER` antes de `PARTICIPANT` → **`joinedAt` mais antigo** (`createdAt` de reserva) → `tenantId` —, em memória e **sem tocar no `orderBy` alfabético do seletor**. O cookie `ef_tenant` revalidado é a **escolha já dada** e vence a contagem; com **2+ vínculos e nenhuma escolha**, a entrada **PERGUNTA** (`/selecionar-instituicao`) em vez de adivinhar. A medição derrubou a premissa: os **dois** vínculos do caso são `PARTICIPANT` — o `kind` continua certo para equipe × público, mas quem resolve é a **antiguidade**; e o segundo vínculo nasceu de uma **inscrição pública em `WAITLISTED`**, que cria vínculo `ACTIVE` **de propósito** (é como a pessoa vê a fila) — ele **permanece**, e o dano foi resolvido pelo desempate + a pergunta. Na outra frente, **4 fixtures de 96** (114 chamadas) criavam instituição sem apagar: passaram a apagar (as duas, ou no `finally`), presas por **catraca de AST** de **6 casos**, sem allowlist e com prova sintética de que morde — o limite (forma, não efeito) está declarado. O **`joinedAt` deixou de ser reescrito** pelo `db:seed:dev` e pela inscrição pública (só o `create` o define), provado com o **seed real** e a data fixada em **2020-02-03** contra PostgreSQL real. E `docs/contas-de-teste.md:107`, a única fonte que afirmava **não existir contexto implícito**, foi corrigida. E2E: **481 = 480 + 1 skip**, com os casos 9 e 10 (sem cookie → seletor; com cookie → painel e a entrada seguinte direto). ![vínculo e resíduo](docs/imagens/f83-vinculo-e-residuo.png) | ADR-380 … 381 |
| [`docs/fase-82-porta-de-entrada.md`](docs/fase-82-porta-de-entrada.md) | **A porta de entrada:** o destino de quem entra deixou de ser uma constante (`redirect('/selecionar-instituicao')` para todo mundo) e virou **regra pura** (`resolveEntryDestination`) com a ordem declarada: **`redirectTo` válido é OVERRIDE** (vence plataforma, vínculo, convite e descoberta, preservando query e hash) → **operador de plataforma** → **vínculo `ACTIVE`** → **convite pendente** → **`/eventos`**; as **14 recusas de destino** viraram uma função só (`isSafeEntryRedirect`) — `//`, `/\`, esquema, brancos e as próprias telas de entrada —, usada nas **cinco portas** (cadastro, login, segundo fator, `/login` e `/signup`). O **`redirectTo` do login estava morto** (o branch que o aplicava dependia de `tenantSlug`, que nenhuma tela envia) e voltou a valer **sem a prop**; a página de dois fatores **aceitava `//evil.test`** e passou a recusar nas duas camadas. O rodapé do seletor deixou de mentir — **"Ir ao painel da instituição"** no lugar de "Página inicial" → `/` (a vitrine, que não redireciona desde a F75) —, e o **bloco de conta de `/superadmin`** passou a receber os vínculos: a **porta de volta** do operador, que só existia digitando a URL, custa **uma execução a mais do leitor canônico de vínculos por render de plataforma, só para operador** (não "consulta zero"). `/eventos` entrou no portão WCAG **porque virou a tela de entrada** — e o `axe` achou `select-name` nos **3 filtros**. Ficaram declarados: a **porta inversa** (link para a plataforma dentro da instituição) e o gap honesto de que **"pedir para entrar" não existe** — `/eventos` entrega descoberta + inscrição. Declarou **I9** (o `sign-out` sem corpo responde 415 em 99 chamadas de teste). ![porta de entrada](docs/imagens/f82-porta-de-entrada.png) | ADR-378 … 379 |
| [`docs/fase-81-rotulo-e-altura.md`](docs/fase-81-rotulo-e-altura.md) | **O rótulo que cabe no nome · a altura que não depende do dado:** os **3 `aria-label`** de exportação (`Baixar .ics`, `Adicionar a próxima ao Google Calendar`, `Baixar a minha agenda (.ics)`) passaram a **começar** pelo texto visível — a regra `label-content-name-mismatch` (WCAG 2.5.3) do `axe-core` 4.14 reprovava o nome que só *continha* o texto — e uma **catraca de fonte** de **6 casos** lê o componente e reprova o nome que não comece pelo visível. A seção de destaques da raiz deixou de crescer com o banco: o cartão passou a medir **237 px** (título em até 2 linhas, resumo em 1), a grade reserva **498 px** (duas fileiras + vão) e o resumo de duas linhas — o único bloco de altura variável — virou uma; a página mede **3334 px** com 0 a 6 eventos, provado com **um evento a mais** e o `f62` **duas vezes a 0 px**, sem re-basear. O intermitente de minuto do `f65` virou determinístico (a expectativa compara o instante **gravado** pela fixture, não um `Date.now()` recalculado). Portão WCAG AA **39/39 sem isenção**; `f62` **23/23**. ADR-377 | ADR-377 |
| [`docs/fase-80-eslint-10.md`](docs/fase-80-eslint-10.md) | **O ESLint 10, sem mudar uma linha de código:** a subida de `eslint` `^9.39.5` → **`^10.13.0`** com a bateria inteira medida — **920 arquivos lintados, 0/0** (o mesmo número), `tsc` 0, **4389 testes** em 246 arquivos, `build` e `npm ci` limpos com o lock novo — e os **3 avisos `ERESOLVE`** dos plugins do `eslint-config-next` (peer `^9`) registrados; o E2E mediu **6 vermelhos** (3 de a11y expostos pelo `axe-core` 4.14, 2 de imagem e 1 de minuto), nenhum do ESLint, e os **dois gatilhos** (`@types/node` 26 e `typescript` 7) ficaram escritos. ADR-376 | ADR-376 |
| [`docs/fase-79-o-agents-que-respira.md`](docs/fase-79-o-agents-que-respira.md) | **O `AGENTS.md` volta a respirar:** as fases **1 a 25** saíram da tabela da §9 e foram **movidas como estavam** para `docs/fases-historico.md` — **23 linhas**, byte a byte, com as reticências das condensações —, com um **ponteiro de 3 linhas** no lugar e a tabela corrente de **29 a 79** (a linha 79 entrou porque o movimento abriu espaço); a **catraca** (`tests/unit/f79-fases-no-arquivo-certo.test.ts`, **5 casos**) reprova fase histórica na tabela e fase corrente no histórico; o `AGENTS.md` ficou em **61.830 bytes** (−2.961), com folga de **2.970** até o teto e **3.414** até o corte do harness. ADR-375 | ADR-375 |
| [`docs/fase-78-topo-unico.md`](docs/fase-78-topo-unico.md) | **O topo único — a dívida H1 fechada:** o `PageHeader` virou o topo de todas as telas, e **Server Component** (o split de `navigation.tsx` veio antes da migração, para 96 páginas não virarem 96 ilhas de cliente). O `title` é o `<h1>` no token de página; o `eyebrow` é o **grupo de navegação** da fonte única do menu — **não** o nome da instituição, que a casca já mostra; a **volta é derivada da trilha** ("Voltar para Painel"), sem prop paralela, e os `data-testid` de título/descrição migraram como slots. **81 das 96 páginas** no componente e **15 exceções** motivadas (tema do evento, heróis, página da casa, redirects); o **`text-headline`** que não existia (4 telas em 16px) e as **6 telas sem `<h1>`** corrigidos. A regra é presa por **catraca de fonte** e por um **par de E2E de 12 telas**; a raiz do `f62` foi reconhecida **dinâmica desde a F71** (primeira banda na linha 988), com os dois blocos mascarados e uma re-base. ADR-372 … 374. ![topo único](docs/imagens/f78-topo-unico.png) | ADR-372 … 374 |
| [`docs/fase-77-organizador-novo.md`](docs/fase-77-organizador-novo.md) | **O organizador novo:** o **caminho de partida** na raiz (3 fatias com os fatos que o render já tem, dentro da prontidão, "pronto" proibido por varredura e o alvo resolvido **no catálogo** — o que consertou o link morto de `sem-programacao` e fez a whitelist do `f53` derivar de `EVENT_AREAS`); a **exportação do evento** na raiz, dentro de "Operar", com o gate por `participant:read` e o **recorte na PROJEÇÃO** (o `?evento=` filtrava quem aparece e entregava agregados da instituição: **3/3/210 → 2/2/90**), o **XP do livro-razão**, **três colunas fora** (Eventos, Eventos com presença, Rótulos) e o **`ATTENDANCES_CSV` em formato longo** (uma linha por sessão, `(sem atividade)`, `(em aberto)` e minutos vazios; migração do enum); e o **evento de exemplo** de LEITURA (`/t/<slug>/exemplo`, guarda por vínculo, fixtures de um evento e catraca de escrita provada por hash). Portão WCAG AA 37 → **39**; E2E novo da exportação. Deixou **pontos de atenção** declarados (§8 do doc: a faixa da exportação mora dentro de "Operar", a janela de 30 recentes, o `pagePublished: null` quando a contagem falha, os links do guia sem filtro de permissão, as datas fixas do demo e o demo fora do menu). ![caminho de partida](docs/imagens/f77-caminho-de-partida.png) ![exemplo](docs/imagens/f77-demo.png) | ADR-369 … 371 |
| [`docs/fase-76-500-que-deviam-ser-404.md`](docs/fase-76-500-que-deviam-ser-404.md) | **O mutirão dos 500 que deviam ser 404:** 25 das 42 URLs com id malformado davam 500 e o controle com uuid inexistente dava 404 — o 500 era **exclusivo do formato**. O conserto separou a **regra** (`isUuid`, pura) da **política** (`requireUuidParam`, `notFound()`) e a pôs **antes** da consulta em **23 páginas/24 params** e **9 rotas/11 params**; a query não é endereço (3 telas **ignoram e anunciam**), a API ganhou **um envelope** `{ok:false,code,message}` e a régua **400 = entrada × 404 = endereço**; a **catraca de fonte achou 2 buracos** (`zip?evento=`, `raffle-live?activityId=`) e a **tabela de 35 casos** reprovou a si mesma (esperava 404, recebeu 400); a página de erro ganhou fixture presa ao componente. Declarou **E89** (o `?evento=` inválido cai em outro evento, em silêncio). ![id malformado](docs/imagens/f76-id-malformado.png) | ADR-366 … 368 |
| [`docs/fase-75-refactor-que-mede-antes.md`](docs/fase-75-refactor-que-mede-antes.md) | **O refactor que mede antes:** a revisão externa propôs três movimentos e a fase **mediu antes de mover**. A rede de **66 casos** de caracterização veio primeiro e ficou verde sem uma linha mudar; as **16** guardas foram para `guardAction` com **4 exceções declaradas** (−760 linhas, não 1.500) e um catálogo que reprova a cópia nova com a instrução; a **leitura** saiu dos dois serviços (−2.324 linhas) e a **escrita ficou** porque divide **uma** transação, presa por catraca de AST; o **contexto** passou a ser resolvido uma vez por render (**2 + 2 → 1 + 1**, ≈8 ms) — com o veredito de que em **HTTP** a diferença é **ruído**; e entraram as **páginas de erro por área** (`error.tsx`/`not-found.tsx`, **0 → 6**), com a frase no domínio (404 uniforme, erro sem detalhe técnico), `reset` de verdade, um `<main>` por tela e o portão WCAG AA. ![não encontrado](docs/imagens/f75-pagina-de-erro.png) | ADR-363 … 365 |
| [`docs/fase-74-proposta-com-anexo.md`](docs/fase-74-proposta-com-anexo.md) | **A proposta que exige anexo e não pede:** a falha virou caminho — o upload confere a **posse do alvo** antes do `inspectObject` (o caminho de integridade apaga o objeto) e a página da submissão confere o autor; a recusa `NOT_READY` devolve o rascunho e o link, a tela e o serviço leem a **mesma** `evaluateSubmissionReadiness`; rascunho não é proposta recebida (lista/contagem/selo/limite de uma régua, "em andamento" à parte, **teto de 5** com arquivo) e a fila mostra recusada/retirada com o status; a cegueira **herda da trilha** (`null` = herdar, último degrau = padrão do tipo) e o `isBlind` da atribuição alinha; seed mantém minicursos `false` (sem backfill). **E46 re-escopada** (o anexo inline continua fora). — ![aviso](docs/imagens/f74-proposta-exige-anexo.png) ![herança](docs/imagens/f74-chamada-herda-da-trilha.png) | ADR-360 … 362 |
| [`docs/fase-73-resultado-da-chamada.md`](docs/fase-73-resultado-da-chamada.md) | **O resultado da chamada que o organizador publica:** publicar deixou de ser decidir — rascunho não vaza, parcial é editável e o **final trava** (reabrir é ato com trilha); a lista deriva das decisões do comitê com as aceitas pré-marcadas e é **escolhida** pelo organizador; coluna JSONB própria na chamada, `FOR UPDATE` + trilha na mesma transação, quatro gestos **sem JavaScript** e prévia pela projeção real; seção Resultado na página pública e selo na landing pelo **estado derivado**; a **exceção declarada** do nome completo (única superfície que ignora a ocultação, presa por catraca de fonte) e portão WCAG AA 30 → 32. — ![cartão](docs/imagens/f73-cartao-do-resultado.png) ![público](docs/imagens/f73-resultado-publico.png) | ADR-357 … 359 |
| [`docs/fase-72-api-do-evento.md`](docs/fase-72-api-do-evento.md) | **A API de leitura do evento:** API `/api/v1` por evento, com **projeção única** (a mesma `getPublicEventView` da página, presa por catraca de importação), **chave selada por evento** (AES-256-GCM no cofre único extraído da F48), cinco recursos, ETag/304 sem `generatedAt`, `Vary: Authorization`, CORS, 120/min, 401 uniforme, seções que nascem desligadas e a tela do organizador com prévia pela rota real e funcionamento sem JavaScript; inclui a correção dos quatro cartões que escondiam o que a tela recusava (catraca nova e mutação) e o diagnóstico/correção do upload presigned do MinIO novo. — ![tela](docs/imagens/f72-tela-da-api.png) ![prévia](docs/imagens/f72-resposta-da-api.png) | ADR-354 … 356 |
| [`docs/fase-71-vitrine-publica-e-instituicoes.md`](docs/fase-71-vitrine-publica-e-instituicoes.md) | **A vitrine viva da plataforma · Descoberta de eventos e expansão institucional**: unificação da busca e diretório em `/eventos` com abas e redirecionamento permanente 308 de `/organizacoes`; taxonomia padronizada com enum `EventCategory` (10 categorias temáticas) e ocultação estrita de `onlineUrl` na busca pública; Landing Page `/` renovada com vitrine de destaques, busca rápida, 4 pilares da jornada e métricas públicas agregadas; expansão institucional em `/para-instituicoes` com formulário `InstitutionLeadForm` e gestão de leads em `/superadmin/leads` sob tabela de plataforma `institution_leads` inalcançável pela role de runtime `eventflow_app`. | ADR-350 … 353 |
| [`docs/fase-69-mutirao-dos-pequenos.md`](docs/fase-69-mutirao-dos-pequenos.md) | **Mutirão dos pequenos**: cinco dívidas quitadas por inteiro e os quatro pontos que a FASE 68 deixou abertos. A **margem de deslocamento entre salas** virou **parâmetro da regra pura** (padrão `ROOM_TRAVEL_MARGIN_MINUTES = 15` declarado no domínio, e **margem zero ≡ régua da FASE 65**, presa em 9 pares) com o aviso dizendo que o motivo é o deslocamento — e **não há configuração por evento**. O **ranking de revisores** deixou de citar por inteiro quem a moderação ocultou (`leaderboardIdentity`, a mesma régua do ranking de XP), **mascarando depois de ordenar** e preservando posição, contagem e elegibilidade. O **claro/escuro do visitante** deixou de perder para a paleta do organizador na página do **evento**: o escopo do tema passou a republicar os papéis semânticos da plataforma no modo DELE — o par saiu de **2,10:1** / **1,86:1** para **11,59:1** / **10,28:1** (e de 1,62:1 / 1,35:1 para 8,93:1 / 7,45:1 no caso espelhado) —, e o portão WCAG AA ganhou **dois casos** (o evento de tema escuro e o visitante no escuro) com **mutação provada**; a causa raiz é uma regra do CSS que a fase explicou com caminho:linha (`var()` é substituído no elemento onde a **declaração** é feita). A **espera por gesto** passou a repetir o GESTO nos quatro cenários vizinhos (a régua do ADR-327) e o **descadastro passou a perguntar o motivo** — quatro opções mais "prefiro não dizer", nenhuma obrigatória, e a saída **nunca atrasa** (a frase É o valor gravado: renomear opção é migração de dado). Os **quatro pontos da FASE 68**: o seed cria o evento que publica chamadas com **`usesCall: true`** (e precisa ser rodado em bases antigas), os **rótulos de modalidade** passaram a ter **fonte única no domínio** com o fallback do desenho antigo preservado e provado pelo ternário antigo como oráculo, o **endereço da sala online apareceu na "minha agenda"** reusando a régua e o serviço da F68 sobre outra projeção (a lista de espera e o anônimo **não o recebem**: `page.content()` prova nos dois sentidos) e o **bloco de LOCAL** ganhou a **linha de base visual** que não existia porque `?aba=agora` não renderiza blocos. A linha de base do `descadastro` foi regerada **depois de medir** (38.174 px; 1440×1200 → 1440×1460; caixa x=0 y=873 **1440×561**) | ADR-344 … 346 |
| [docs/fase-68-o-evento-que-nao-era-de-tres-dias.md](docs/fase-68-o-evento-que-nao-era-de-tres-dias.md) | **O evento que não era de três dias**: a chamada de trabalhos vira **interruptor do evento** (`usesCall`, com o ausente **não** desligando) e as duas colunas da janela do evento são **REMOVIDAS** numa migração — a `CallForProposals` passa a ser a única fonte da verdade e o **`CFP_CLOSED`, que era declarado e nunca devolvido**, passa a ser devolvido pelo SERVIÇO (o prazo existia só no filtro da tela). O **endereço da sala online** ganha o **escritor** que a coluna não tinha (no evento **e** na atividade) e uma **regra pura de visibilidade resolvida no servidor** — inscrição confirmada, inscrição retendo vaga e a equipe veem, a **lista de espera não vê** —, aplicada à PROJEÇÃO: o endereço não é escondido, ele **não é entregue**, o que fecha o vazamento que mostrava o endereço a qualquer anônimo. O formulário nasce com **um dia (09:00 → 18:00)**, o rótulo da raiz do painel passa a usar o **fuso do evento** e a descrição/SEO deixa de formatar a data em **UTC** (um evento das 21:00 em Salvador era anunciado no dia seguinte). O campo do endereço só aparece em **Online/Híbrido** — ou quando já há endereço gravado, com a frase que explica, porque esconder o campo não pode esconder o DADO. Portão WCAG AA de 23 → **26 casos**, sem isenção e com **mutação provada**; a linha de base `evento-aba-agora.png` foi regerada **depois** de medir a caixa dos pixels (**70.333 px = 3,650401%**, caixa x 208..1231 · y 745..937 em 1440×1338) — ![aba "Acontecendo agora" com o link da sala online](docs/imagens/f68-agora-com-sala-online.png) | ADR-341 … 343 |
| [`docs/fase-67-mala-direta-por-fatos.md`](docs/fase-67-mala-direta-por-fatos.md) | **Mala direta por fatos reais**: comunicação segmentada por **fatos do banco**, não por lista de ids — o **catálogo de 15 condições** (rótulo, parâmetros declarados e **frase explicativa**) compõe a seleção com um "exceto quem…", e a composição **RECUSA** em vez de falhar aberto (lista vazia, parâmetro inválido ou exclusão inválida) porque o `E` vazio selecionaria a **instituição inteira**. A catraca catálogo↔construtor morde nos **dois sentidos** (o `tsc` e um teste de unidade). A aba **"Segmentos"** monta a seleção num formulário `GET` (endereço compartilhável), mostra a **contagem antes do envio**, as frases com o **nome no lugar do uuid**, a prévia **mascarada** pela ocultação da F60 e dispara em **lotes** pelo outbox da FASE 15 (`dedupeKey = campaign:<id>:<pessoa>`, com limite de ritmo e reserva com validade). E o **descadastro de ponta a ponta**: o token é **derivado** por HMAC-SHA256 de (instituição, pessoa) com rótulo próprio — a linha em `communication_unsubscribes` só nasce quando a pessoa sai, então o endereço do rodapé **não pode depender dela** —, a **página sem login** diz de que instituição é, o que **para** e o que **continua chegando** (vaga, prazo, material e certificado são obrigação da instituição), é **idempotente** e oferece o **caminho de volta**; o envio **pula** quem saiu pela MESMA derivação do rodapé. O corpo da mensagem é **personalizado por destinatário** (`{nome}`, `{instituicao}`, `{evento}`), com marcador desconhecido **literal** em vez de texto vazio. Portão WCAG AA de 20 → **23 casos** (sem isenção — e ele achou **3 nós de `color-contrast`** na página nova, por `opacity`) e regressão visual de 19 → **21 linhas de base** — ![segmentos](docs/imagens/f67-segmentos.png) ![descadastro](docs/imagens/f67-descadastro.png) | ADR-338 … 340 |
| [`docs/fase-66-o-rotulo-fora-do-portao.md`](docs/fase-66-o-rotulo-fora-do-portao.md) | **O rótulo que ficou fora do portão**: o `eyebrow` do `SectionHeading` media **4,44:1** sobre a `--ef-background` do organizador (`#72747c` sobre `#f9f9ff`) e sobreviveu à fase que corrigiu quatro nós da mesma família — porque a aba **"Programação"** não estava no portão WCAG AA. Ele passou a usar o papel do tema (`.ef-muted`, **5,08:1** no claro e **5,91:1** no escuro, com os valores do `getComputedStyle` presos na catraca) e a família da `opacity` foi **varrida**: **18 nós** de texto corrigidos, e o texto que vive DENTRO de cartão pediu um **segundo papel** (`.ef-muted-on-card`, 70% da tinta), porque o de 60% mede **4,24:1** sobre o cartão — a mesma classe da fase anterior teria **movido** o defeito. A aba entrou como o **20º caso** do portão (sem isenção, **mutação provada**: o `opacity-60` de volta reprova a unidade e o `axe` com o nó real) e os **20 artefatos do Playwright versionados** desde a F63 saíram do índice e da árvore, com `.tmp-e2e/` no `.gitignore`. A contagem das dívidas foi corrigida para **41** (I1 e I2, quitadas na F60, ganharam o risco) | ADR-337 |
| [`docs/fase-65-dia-do-evento.md`](docs/fase-65-dia-do-evento.md) | **O dia do evento na mão do participante**: **favoritar é INTENÇÃO e inscrever-se é LUGAR** — `activity_favorites` (RLS + FORCE) é independente da inscrição, então favoritar **não consome vaga**, não entra em loteria nem na lista de espera; a **"minha agenda"** é a união das duas marcas, com quatro contadores e o **aviso de choque que informa e NUNCA bloqueia** (encostar não é choque, conter é). A grade sai por **arquivo `.ics`** (RFC 5545 com a dobra de 75 octetos contada em BYTES e sem partir caractere UTF-8) e por **link do Google** — a assinatura `webcal` fica declarada (**E85**). E a página do evento ganhou a aba **"Acontecendo agora"**, decidida **no servidor, no fuso do evento**, agrupada por SALA, com **barra de progresso acessível** (`aria-valuetext` = o tempo em texto) e os dois caminhos do dia (crachá e balcão). O portão WCAG AA foi de 17 → **19 casos** — e no caminho achou que o texto da PLATAFORMA não serve sobre a superfície que o **organizador** escolheu (4,36:1 sobre o cartão claro; 2,46:1 do aviso sobre o escuro): dentro do tema, a cor passou a vir do tema, **medida** nos dois modos (5,08:1 / 5,91:1). A regressão visual foi de 16 → **19 linhas de base** — ![minha agenda](docs/imagens/f65-minha-agenda.png) ![acontecendo agora](docs/imagens/f65-acontecendo-agora.png) | ADR-334 … 336 |
| [`docs/fase-64-pagina-da-instituicao.md`](docs/fase-64-pagina-da-instituicao.md) | **A página pública da instituição**: `/t/<slug>` deixou de ser um `redirect` para o painel e virou a **vitrine da casa** — capa, identidade, os **três grupos de eventos por DATA** (em breve · acontecendo agora · edições anteriores, no fuso da instituição) e blocos montados no editor; **sem página publicada o endereço continua servindo a listagem de eventos** (sem redirect e sem 404). Rascunho × publicado é um **snapshot** na mesma linha (`tenant_public_pages`, RLS + FORCE), o editor traz **prévia pelo MESMO componente** da página e o visitante escolhe a aparência. A **E84 fica quitada para esta página** e segue aberta para a do evento. **A catraca visual nova achou um defeito real**: o cartão desenhava o ícone do calendário com o texto VAZIO (o domínio carimbava `periodLabel` só em `items`, e a tela desenha `events`). O portão WCAG AA foi de 15 → **17 casos** e a regressão visual de 14 → **16 snapshots** — ![claro](docs/imagens/f64-pagina-da-instituicao.png) ![escuro](docs/imagens/f64-pagina-da-instituicao-escuro.png) ![editor](docs/imagens/f64-editor-da-pagina.png) | ADR-331 … 333 |
| [`docs/fase-63-aparencia-do-visitante.md`](docs/fase-63-aparencia-do-visitante.md) | **A aparência do visitante (lacuna da F61)**: o visitante **anônimo** escolhe a aparência numa linha do **rodapé** das páginas públicas da plataforma — **um componente só** (variante `public` do controle que já existia), **sem JavaScript**, gravando no **mesmo cookie** `ef_tema`, de modo que a escolha **sobrevive ao login** (ADR-330). A página do evento ficou de fora (o tema é do organizador) e um teste prende isso. A fase **mediu** que a mudança chega na **mesma resposta** e fez a **ablação** que mostrou que quem a carrega é o cookie lido pelo layout raiz, não o `revalidatePath` — ![claro](docs/imagens/f63-rodape-claro.png) ![escuro](docs/imagens/f63-rodape-escuro.png) | |
| [`docs/fase-62-tela-medida-suites-e-fechamentos.md`](docs/fase-62-tela-medida-suites-e-fechamentos.md) | **A tela medida · a suíte honesta · dois fechamentos (H6, I3, E80, E81)**: regressão visual com `toHaveScreenshot` (**12 snapshots**, `maxDiffPixelRatio: 0` e `threshold` 0,04 **medido** — o padrão do Playwright era cego à troca de token do escuro), a espera do quadro passando a **repetir o gesto até o fato**, `workers: 1` mantido **com número** e `npm run e2e:clean` (dry run, com a demonstração e o seed provados preservados); o ranking mascara quem foi ocultado **sem tirar a posição** e o escuro ganhou elevação por **TOM**. **E a catraca nova achou um defeito grave**: a gaveta de navegação do celular estava presa dentro do cabeçalho (64 px) — corrigida e presa por geometria | |
| [`docs/fase-61-modo-noturno.md`](docs/fase-61-modo-noturno.md) | **Modo noturno (dívida H3)**: a escala escura troca **só a camada de tokens** (nenhum componente aprendeu o que é "modo"), com **três estados** — **Claro · Escuro · Sistema** —, a preferência do sistema valendo sem cookie e sem JavaScript, a escolha de Claro vencendo o sistema operacional escuro e o controle no menu de conta e em `/conta`. O contraste é **medido nos dois modos** (35 pares no claro, 42 no escuro) e o painel **em modo escuro entrou no portão WCAG AA** — no caminho, corrigiu **6 pares do modo claro que reprovavam o AA** e fez a página do organizador parar de herdar o modo da plataforma. Telão e impressos ficam de fora por desenho — ![claro](docs/imagens/f61-painel-claro.png) ![escuro](docs/imagens/f61-painel-escuro.png) |
| [`docs/fase-60-o-que-se-oculta-landmark-e-suite-e2e.md`](docs/fase-60-o-que-se-oculta-landmark-e-suite-e2e.md) | **O que se oculta fica oculto · landmark em toda tela · suíte E2E estável**: a ocultação de perfil pela moderação passou a valer em **toda** superfície que cita a pessoa (bloco "Equipe do evento", link selado da carta e o **sorteio público**, que publicava o nome inteiro de quem foi ocultado), as **14** telas sem `<main>` ganharam o seu (com catraca provada por mutação) e a suíte E2E deixou de falhar por interferência — 263 passed · 1 skipped, em 7 minutos |
| [`docs/fase-59-item-do-patrocinador-e-barra-recolhivel.md`](docs/fase-59-item-do-patrocinador-e-barra-recolhivel.md) | **Item do patrocinador por VÍNCULO e barra recolhível**: o menu mostra a área só para quem tem vínculo ativo (ou convite pendente), e a barra lateral passa a ter dois estados (`full` × `rail`), com o estado em cookie lido no servidor e a trilha de ícones com nome acessível |
| [docs/fase-58-telas-novas-no-portao-de-acessibilidade.md](docs/fase-58-telas-novas-no-portao-de-acessibilidade.md) | **Acessibilidade das telas novas**: /demandas (Kanban, Gantt e calendário) e /superadmin/denuncias entram no portão WCAG AA, com fixtures de conteúdo — e o contraste do calendário (2,9:1) foi corrigido |
| [docs/fase-57-gantt-e-calendario-das-demandas.md](docs/fase-57-gantt-e-calendario-das-demandas.md) | **Gantt e calendário das demandas**: duas vistas novas no quadro da F38 (`?vista=`), o eixo de dias no fuso do evento, a barra começando em `startAt` ou na criação (marcada como estimada), o mês com as demandas no dia do prazo — uma leitura, três vistas, sem consulta nova |
| [`docs/fase-56-mutirao-da-jornada-do-participante.md`](docs/fase-56-mutirao-da-jornada-do-participante.md) | **Mutirão da Jornada do participante** (em andamento, fatias 1 e 2 de 4): o evento **com lotação passou a enfileirar** em vez de recusar, com a fila visível para a instituição e o **aceite da vaga pela própria pessoa** (prazo de 48 h); as listas públicas de eventos e de submissões **paginam no banco**, e o **autor retira o próprio trabalho** sem depender da comissão; o acervo pede **miniatura** derivada na leitura e o acervo antigo vira WebP com `npm run media:reprocess`; o certificado ganha **CPF** (do formulário de inscrição) e **título da apresentação**; o recado vira **conversa de mão dupla** (a pessoa responde, a ficha mostra "respondeu"); e o que é público ganha **denúncia e moderação da plataforma** (`/superadmin/denuncias`, com ocultação do perfil) |
| [`docs/fase-14-quotas-e-planos.md`](docs/fase-14-quotas-e-planos.md) | Quotas de plano aplicadas (eventos e **membros da equipe** — a de **armazenamento** passou a ser aplicada na FASE 21), distinção entre membro e participante no modelo e nas listas, troca de plano e edição de quotas pela UI e tela de equipe na instituição | ADR-080 … 084 |
| [`docs/fase-13-operacao-e-seguranca.md`](docs/fase-13-operacao-e-seguranca.md) | Rate limit no Redis, métricas Prometheus com token, log estruturado com redação, RLS dentro da migração, `audit_logs` particionada por mês com partição `DEFAULT` e PgBouncer em modo transação | ADR-075 … 079 |
| [`docs/fase-12-mutirao-dividas.md`](docs/fase-12-mutirao-dividas.md) | Mutirão de dívidas rápidas: escopo de equipe no credenciamento, evento restrito à comunidade, índice único de concessão, quota de eventos, cache distribuído, diretório sem truncamento e faxina de layout | ADR-071 … 074 |
| [`docs/fase-11a-identidade-visual.md`](docs/fase-11a-identidade-visual.md) | Tokens da identidade, tipografia real, primitivos de UI, shell de navegação, guia de estilo vivo e trava mecânica com catraca de dívida | ADR-064 … 067 |
| [`docs/fases-historico.md`](docs/fases-historico.md) | **Registro das fases 1 a 25, 29 a 30, 31 a 35, 36 a 42, 43 a 49, 50 a 59 e 60 a 93**: o histórico que saiu da tabela da §9 do `AGENTS.md` — até as fases **92 e 93** movidas na FASE 110 —, movido **como estava** (inclusive as reticências das condensações) para o arquivo do estado corrente não bater no teto de ~64.800 bytes; o registro completo de cada fase continua em `docs/fase-NN-*.md` | — |

> A numeração de ADRs é **sequencial e global** ao projeto (não reinicia por fase):
> são **613 decisões** registradas até aqui.

### Convenções da documentação

- **Português** em código, comentários de decisão, documentação e mensagens de erro
  (o produto é para instituições brasileiras).
- Comentários explicam **por que**, nunca "o que" — o código já diz o que faz.
- Decisões não óbvias viram **ADR**; defeitos encontrados por testes viram **lição
  aprendida** com sintoma, causa raiz e correção.
- Números de teste nas evidências são os **reais** do momento da fase.

---

## 12. Arquitetura em uma página

```text
src/
├── domain/            regras puras, sem Prisma e sem Next (testáveis isoladamente)
│   ├── tenancy/       resolução de instituição, slugs e validação; papéis e ciclo de
│   │                  vida do membro (remoção lógica, guarda do último proprietário)
│   ├── rbac/          papéis, permissões e o `can()` (fail-closed)
│   ├── events/        ciclo de vida, inscrições, agenda, landing page
│   ├── review/        submissão, rubrica, afinidade, conflito de interesse e
│   │                  inspeção de arquivos (portão do download)
│   ├── platform/      catálogo das rotinas automáticas (cadência, estados e saúde)
│   ├── gamification/  XP, níveis, cartas, missões
│   └── certificates/  elegibilidade, carga horária, código e conteúdo canônico
├── lib/               aplicação e infraestrutura
│   ├── db/            cliente com contexto de tenant (RLS), cliente admin, erros do Prisma
│   ├── auth/          sessão, guarda de páginas
│   ├── events/        inscrições, credenciamento
│   ├── review/        submissões, avaliação por pares e varredura de arquivos
│   ├── gamification/  motor de recompensas, serviços, ganchos
│   ├── certificates/  assinatura, renderização (PDF/SVG), serviço, fila
│   ├── documents/     escritor de ZIP sem dependência (lote de certificados)
│   ├── admin/         trilha de auditoria e catálogo do painel
│   ├── platform/      governança global: repositório administrativo, serviços,
│   │                  diretório público, guarda de plataforma (404), registro das
│   │                  execuções (`job_runs`) e manutenção das partições
│   ├── storage/       cliente S3/MinIO (URLs pré-assinadas), quota e driver de inspeção
│   └── tenancy/       resolução e cache de instituição
├── app/               Next.js
│   ├── actions/       Server Actions (toda autorização é verificada aqui)
│   ├── api/           Route Handlers (auth, health, download, exportação e lote em ZIP)
│   ├── (public)/organizacoes     diretório público de instituições
│   ├── superadmin/               painel de governança da plataforma
│   ├── instituicao-bloqueada/    página de bloqueio (instituição suspensa)
│   ├── t/[tenantSlug]/(public)  landing pages sem autenticação
│   ├── t/[tenantSlug]/(app)     painel autenticado
│   └── validar/[code]           validação pública de certificado
├── components/        UI por domínio (review, gamification, certificates, admin…)
└── workers/           entrypoint do worker BullMQ (certificados, e-mails e as 5 rotinas)
prisma/
├── schema.prisma      modelo de dados
├── migrations/        migrações (índices parciais, policies e particionamento à mão)
├── scripts/           RLS, contrato de schema, isolamento, pooling e partições
└── seed.ts            dados de demonstração
tests/
├── unit/              regras puras e de formato (sem banco)
├── integration/       com banco, Redis e storage reais
└── e2e/               616 testes Playwright contra o container
```

**Cinco decisões que explicam o resto:**

1. **Domínio puro e sem ORM.** As regras (`src/domain`) não importam Prisma nem Next,
   então podem ser testadas isoladamente e reusadas no cliente (paleta de carta,
   tema de página).
2. **Todo acesso a dados passa por `withTenant()`.** O contexto da instituição é
   aplicado por transação (`SET LOCAL app.tenant_id`), propagado por
   `AsyncLocalStorage` — nunca por `SET` global, que vazaria entre requisições. É
   exatamente isso que torna o PgBouncer em modo transação seguro.
3. **A RLS é a última linha de defesa, não a única.** Autorização é verificada em
   layouts, páginas e Server Actions; a policy garante que um filtro esquecido não
   vire vazamento — e vale também para cada partição da auditoria.
4. **O banco decide o que é concorrência.** Vaga, posição na fila, tiragem de carta e
   crédito de XP usam índice único e `UPDATE` condicional — o retorno de 0 linhas é a
   resposta de negócio.
5. **Documento é dado, não tela.** Certificado tem snapshot imutável, hash e
   assinatura sobre conteúdo canônico; o renderizador (PDF/SVG) é apresentação.

---

## 13. Segurança e isolamento multi-tenant

```bash
npm run db:verify              # contrato: RLS + FORCE + policy em toda tabela de tenant
npm run db:verify:isolation    # 9 ataques reais entre instituições
npm run db:verify:pooling      # o mesmo isolamento, através do PgBouncer (perfil `pooler`)
```

Os 9 cenários provam, contra o banco real:

```text
[A1] sem contexto de tenant, nenhuma linha é visível (fail-closed)
[A2] tenant A enxerga apenas os próprios eventos
[A3] UPDATE em dado de outro tenant afeta 0 linhas
[A4] DELETE em dado de outro tenant afeta 0 linhas
[A5] INSERT com tenantId de outro tenant é rejeitado pelo WITH CHECK
[A6] vínculos de usuário isolados
[A7] COUNT(*) agregado conta apenas o próprio tenant
[A8] contexto não vaza para a conexão seguinte do pool (SET LOCAL)
[A9] a role de runtime não desliga a RLS nem escala privilégio
```

E a prova de pooling (FASE 13) mostra que a garantia sobrevive à reutilização de
conexão, que é o que o modo transação faz:

```text
✓ depois do COMMIT a mesma conexão não carrega contexto
✓ nenhuma das 8 transações concorrentes viu o contexto de outra
✓ 8 clientes simultâneos couberam em no máximo 5 conexões de servidor
```

Duas consequências práticas:

- **Criou tabela com `tenantId`?** Rode `npm run db:rls` e depois `npm run db:verify`.
  Uma tabela com RLS habilitada e sem policy é *fail-closed*: a aplicação não lê nada.
- **Nunca** conceda `BYPASSRLS` ou `SUPERUSER` à role de runtime: `db:verify` falha e
  o isolamento deixa de existir.
- **Criou tabela particionada?** A verificação das partições é automática: o contrato
  exige RLS + FORCE + policy em toda tabela com `relispartition`.

---

## 14. Solução de problemas

| Sintoma | Causa | Solução |
|---|---|---|
| Container `postgres` reinicia em loop | Volume montado em `/var/lib/postgresql/data`; o PostgreSQL 18 usa `/var/lib/postgresql` (diretório pai) | Corrija o volume em `docker-compose.yml` ou recrie com `npm run infra:reset` |
| Build falha em `/_global-error` com `useContext` nulo | `.env` define `NODE_ENV=development`, carregado pelo Next durante o build | Use `npm run build` (aplica `NODE_ENV=production`) — **não** rode `next build` direto |
| Build falha com "You are using the default secret" | `BETTER_AUTH_SECRET` ausente no momento do build | Defina a variável no `.env` (e nos `args` do Dockerfile em produção) |
| Rota nova responde **404** e o container parece saudável | O `--build` falhou e o Compose manteve o container anterior | Veja o log completo do build; confirme `docker images \| grep eventflow/web` e recrie |
| "Server Actions must be async functions" | Arquivo `'use server'` exporta função não-async | Torne a função `async` ou mova o utilitário para outro módulo |
| Tabela nova não retorna nada | RLS habilitada sem policy (fail-closed) | `npm run db:rls` → `npm run db:verify` |
| E2E derruba com HTTP 429 | Rate limiter do Better Auth | `RATE_LIMIT_ENABLED=false` no `.env` do container (desde a FASE 13 o contador é no Redis e vale entre instâncias) |
| `/api/metrics` responde **404** | Em produção, sem `METRICS_TOKEN`, o endpoint não existe de propósito | Defina `METRICS_TOKEN` no `.env` e consulte com `Authorization: Bearer <token>` |
| `npm run db:verify:pooling` falha com "connect ECONNREFUSED 6432" | O PgBouncer está no perfil `pooler` e não sobe por padrão | `docker compose --profile pooler up -d pooler` |
| Linhas de auditoria caem em `audit_logs_default` | Mês sem partição criada | Agende `npm run db:partitions` (host/cron); ele cria a partição e **move** as linhas da `DEFAULT` |
| `CREATE TABLE ... PARTITION OF ... FOR VALUES` falha com "bind message supplies 2 parameters" | O PostgreSQL não aceita parâmetro em DDL | Interpole o limite da partição como literal `'AAAA-MM-01'` |
| Certificado inválido na página pública | Chaves de assinatura diferentes entre web e worker | Use o mesmo `CERTIFICATE_HMAC_SECRET` (e `KEY_ID`) nos dois serviços |
| Seed falha com "nenhuma linha visível" | O seed precisa de contexto: ele usa `set_config` por tenant | Rode via `npm run db:seed` (nunca copie o SQL sem o contexto) |
| `docker compose up` sem MinIO | As imagens oficiais do MinIO foram removidas do Docker Hub/Quay (2025) | O projeto já usa a imagem da Chainguard + `docker/minio/Dockerfile.probe`; rode `docker compose build minio` |

---

## 15. Limitações conhecidas

Registradas nas dívidas técnicas de cada fase — nenhuma escondida:

1. **Assinatura de certificado é HMAC (simétrica).** Permite à instituição validar os
   próprios documentos; validação offline por terceiros que não confiam na instituição
   exigiria PKCS#7/CMS com X.509 (o campo `signatureAlg` já está preparado).
2. **Mídia: o acervo cresce sem miniatura nem busca (FASE 24).** A biblioteca de mídia
   resolveu o essencial — registro, reaproveitamento por checksum e exclusão que confere o
   uso — mas a lista carrega a **imagem inteira** para desenhar um quadrado pequeno (E18) e
   traz as 200 mais recentes **sem filtro** por tipo, evento ou uso (E19). A sincronia do
   patrocinador copiado é **por patrocinador** (E20): uma instituição com muitas edições
   sincroniza uma cópia por vez. `EventPage.theme` (tema por página) segue reservado e sem
   uso: o tema é do evento, para não existirem duas fontes de verdade para a mesma cor.
3. **O vínculo é único por (instituição, pessoa): remover a equipe tira o acesso de
   participante (FASE 21, dívida C7).** A remoção é lógica (`REMOVED` + todas as
   concessões revogadas) e o diálogo **avisa** quando a pessoa tem inscrições — mas não
   existe "rebaixar para participante" (nem separar as duas relações em duas linhas):
   quem era equipe e público perde a porta de entrada da própria área de participante,
   com as inscrições e os certificados preservados no banco.
4. **A quota de armazenamento mede o BANCO, não o bucket (FASE 21, dívida C6).** Ela é
   conferida **antes de assinar a URL de upload** nos três caminhos (submissão, mídia e
   material de palestrante), desconta o arquivo substituído no rascunho e recusa com
   `QUOTA_EXCEEDED`; o **certificado é medido e nunca bloqueado** (o documento do
   participante não depende da decisão de armazenamento da instituição). O que ela não
   faz: reconciliar objeto que ficou no bucket sem registro (envio interrompido no meio)
   nem apagar o arquivo quando o registro sai — a limpeza é manual, e a diferença só
   aparece na conta do provedor.
5. **Paginação** nas listagens administrativas é por limite de consulta.
6. **Auditoria de leitura**: a trilha registra mutações; visualização de dado pessoal
   não é registrada (exceto o contador de validação pública).
7. ~~**Antivírus nos arquivos de submissão** (`scanStatus = SKIPPED`, marcado
   honestamente em vez de afirmar "limpo").~~ **Entregue na FASE 36 (quita A3):** driver de
   inspeção cujo **padrão é NÃO inspecionar** (`SKIPPED`, servido e declarado como não
   inspecionado), rotina `file-scan` no worker, portão de download nos dois caminhos que servem
   bytes de terceiro (submissão e material de palestrante) e trilha da ameaça. Para ligar:
   `docker compose --profile av up -d clamav` + `SCAN_DRIVER=clamav`.
8. **Notificações por e-mail** (atribuição de parecer, certificado emitido) dependem
   do worker; a fila existe, o envio não.
9. **Adoção do log estruturado é parcial (FASE 13).** Os pontos de operação (fila,
   worker, rate limit) usam o `logger` com redação; os serviços ainda têm ~66
   `console.*` (dívida B6).
10. **Retenção da auditoria** é decisão de negócio, não código: ~~o agendamento das partições~~
    **foi entregue na FASE 36 (quita B7)** — a rotina `audit-partitions` do worker cria o mês
    atual e os seguintes todo dia às 3h, com a CLI mantida para quem opera sem worker — mas
    **nada é descartado** (dívida B8): a manutenção cria e nunca apaga.
11. **Não há coletor de métricas.** `/api/metrics` é o contrato; Prometheus/Grafana e
    alertas ficam com quem opera (dívida B9).
12. **Sorteios: a operação de palco chegou na FASE 22, e a antiga limitação caiu.** Desfazer
    uma entrega registrada por engano (com motivo obrigatório na trilha), filtrar o histórico,
    premiar N revisores pela tela, endereço próprio do resultado publicado e prévia ao vivo
    por SSE com polling de volta — as seis dívidas do tema (G8–G13) foram quitadas. O que
    **fica declarado**: o consentimento para publicar o nome completo no resultado ainda
    depende de SQL (dívida E35) — o padrão é NÃO publicar, e quem quer se identificar não tem
    tela para pedir (ADR-139).
13. **A política de privacidade do resultado público foi corrigida na FASE 22.** O campo que
    autoriza o nome completo nasceu ligado por padrão, então o nome dos ganhadores saía
    inteiro contra a regra documentada; o padrão passou a ser mascarar, e as contas
    existentes foram normalizadas.
14. **Imagens do evento: allowlist fechada (FASE 17) e formato de armazenamento único (FASE 46).**
    Capa e logotipos aceitam apenas PNG, JPEG, WebP e AVIF — SVG é recusado de propósito,
    porque um SVG pode conter script e seria executado no navegador do visitante. GIF e
    TIFF ficam de fora por decisão, não por esquecimento. Desde a FASE 46 o que se **guarda**
    é sempre WebP (o original é apagado depois da conversão), e a imagem **animada** é
    recusada em vez de achatada num quadro — a exceção é a arte de fundo do certificado,
    que continua JPEG porque o PDF a embute como `/DCTDecode` e **PDF não embute WebP**.
15. **O documento fiscal do patrocinador (CNPJ/CPF) é gravado, exibido mascarado e nunca
    entra na trilha de auditoria** — e não há como removê-lo pela tela (exige SQL): apagar
    dado fiscal é ato deliberado, não efeito colateral de salvar um formulário.
16. **Restaurar uma versão da página não devolve o estado de publicação (FASE 23).** O
    conteúdo volta; `isPublished`, `publishAt` e `unpublishAt` ficam como estão — um
    "desfazer" que publicasse ou tirasse a página do ar seria uma surpresa cara. O histórico
    guarda as 20 versões mais recentes por página (dívida E12, resolvida, com teto declarado).
17. **A exclusão de mídia procura o uso por URL, não por chave estrangeira (FASE 24).** O
    conteúdo do bloco aceita imagem externa, então a referência é a URL: o serviço varre
    capa, logotipos e blocos antes de apagar e **recusa** quando encontra — mais caro que um
    `ON DELETE`, e é o que responde a pergunta do organizador. URIs que não sejam `http(s)`
    escritas à mão em campo livre não entram na varredura. A deduplicação é por **checksum
    exato**: reencodar a mesma foto gera um segundo objeto.
18. **A página sai do ar pela data, mas o visitante que já está na tela não é avisado
    (FASE 24).** A decisão é tomada na leitura (sem agendador): quem recarregar depois do
    término recebe 404, e quem já carregou continua lendo o que estava lá. A rota pública é
    `force-dynamic` (sem cache), então não existe janela de conteúdo obsoleto servido.
19. **O convite de palestrante é entregue à mão (FASE 25, dívida E25).** A plataforma ainda
    não envia e-mail (F15 pendente), então a organização copia o **código** da tela e o
    entrega ao convidado. O código aparece **uma única vez** (o banco guarda só o SHA-256):
    se for perdido, gera-se outro — e o anterior deixa de funcionar.
20. **A integridade do material confere o tamanho, e o checksum quando o storage o reporta
    (FASE 25, dívida E26).** O upload é assinado sem o metadado `x-amz-meta-sha256`, então o
    MinIO não devolve o hash e a conferência fica no tamanho — o mesmo caminho desde a
    FASE 4. Um objeto trocado por outro de **mesmo tamanho** passaria.
21. **A foto do palestrante entra por upload, não por URL (FASE 25, dívida E27).** É a
    mesma esteira da capa (allowlist de tipo + assinatura real do arquivo + biblioteca de
    mídia); quem hospeda a foto fora precisa baixá-la e enviá-la.
22. **Desvincular um palestrante de uma atividade despublica os materiais dele ali (FASE 25).**
    Material é do par (palestrante × atividade): sem o vínculo, ele perderia o dono e
    continuaria na página. A exclusão é lógica (a trilha guarda quem enviou), e a tela diz
    isso antes de confirmar.
23. **O convite de palestrante também abre pelo e-mail da conta — se ele estiver confirmado
    (FASE 168, quita a E30).** Sem o código do convite, assumir o perfil exige e-mail
    verificado; a tela diz isso e oferece o reenvio da confirmação. Entrar na plataforma
    continua sem exigir confirmação.
24. **O autor exclui rascunhos, mas não RETIRA uma submissão enviada (FASE 4, revisão —
    dívida E31).** Excluir só alcança `DRAFT`: depois do envio existem atribuições, pareceres
    e o snapshot de autoria apontando para a submissão, e apagá-la seria reescrever a história
    da avaliação. O estado `WITHDRAWN` existe no domínio (e o limite da trilha já o ignora),
    mas ainda não há serviço nem tela que o produza — por isso a tela de exclusão manda falar
    com a comissão em vez de prometer um caminho que não existe.
25. **A trilha do rascunho não muda pela interface (FASE 4, revisão — dívida E32).** Título,
    resumo, palavras-chave e idioma são editáveis enquanto a submissão não foi enviada; trocar
    a TRILHA mudaria a rubrica de avaliação, o requisito de versão cega e a fila de revisores —
    é decisão do comitê. Quem escolheu a trilha errada exclui o rascunho e cria outro.
26. **O evento lotado não tem lista de espera (FASE 3, revisão — dívida E33).** A fila FIFO
    existe por ATIVIDADE (com vaga e promoção automática). A inscrição **no evento** — criada
    na revisão — consome a lotação do evento e, quando ela acaba, **recusa** com "a lotação
    total do evento foi atingida": não há fila de espera no nível do evento nem promoção
    quando uma vaga abre. Quem não coube simplesmente não entra, e a organização não vê a
    demanda represada.
27. **O envio de e-mail real depende de um domínio verificado (FASE 15, dívida D7).** A conta
    do Resend usada hoje é de **teste**: o remetente precisa ser `onboarding@resend.dev` e o
    provedor **só entrega para o endereço dono da conta** — qualquer outro destinatário volta
    `403` (que a plataforma registra como falha definitiva, com o motivo do provedor, em
    "Falhas"). Enquanto isso, o driver `log` é o modo de operação de desenvolvimento e de
    teste: a mensagem é registrada no outbox e **não sai**. E `SENT` significa "aceito pelo
    provedor", não "entregue na caixa": não há webhook de entrega (dívida D8) nem preferências
    de notificação (D9).
28. **A verificação de e-mail não bloqueia o login (FASE 15).** É decisão consciente: ligar o
    bloqueio trancaria fora toda conta já existente, inclusive as de teste. A plataforma envia
    a confirmação, avisa no shell e permite reenviar — mas quem não confirmar continua entrando.
29. **A sala de uma atividade ABERTA não limita o público do evento (revisão da FASE 3, dívida
    E34).** O teto da sala vale para as atividades com inscrição própria — minicursos e oficinas,
    justamente as que acontecem em sala —, aplicado na reserva da vaga. Atividade aberta recebe
    automaticamente quem se inscreveu no evento e não tem fila: barrar ali significaria negar
    acesso em silêncio a quem já está inscrito, por causa de uma sala escolhida depois. O painel
    **avisa** quando o público do evento excede a capacidade da sala, com os dois números, e a
    decisão (sala maior, atividade com vagas ou limite no evento) fica com quem organiza.

30. **A lista auditável do sorteio não pode ser comprometida antes da apuração (FASE 29, dívida
    E36).** O compromisso assina a **semente**, publicada na criação; a lista de elegíveis só
    existe no momento da apuração, porque o credenciamento continua aberto até lá. A auditoria
    prova que a semente foi fixada antes, que a lista publicada gerou o resultado gravado e que
    nada mudou depois — e **declara na própria página** que não prova a autenticidade da lista
    contra quem tem acesso ao banco. Fechar isso exigiria notarização externa do compromisso ou
    congelar o credenciamento antes do sorteio, o que descaracterizaria o sorteio por presença
    real.
31. **O telão fica no ar desde a criação do sorteio (FASE 29, dívida E37).** O endereço do palco
    (`.../sorteios/<id>/palco`) responde desde a criação e mostra o título do prêmio, para que o
    organizador teste o telão antes do evento e projete o **mesmo link** no dia. Não há
    interruptor para manter o palco desligado até a hora do anúncio: quem tem o link (um UUID
    não enumerável, com `noindex`) vê o título antes da apuração.
32. ~~**O prêmio anunciado de uma rodada não pode ser corrigido pela tela (FASE 30, dívida E38).**~~
    **Quitada na FASE 35:** a edição do anúncio (prêmio e patrocinador) está desacoplada do
    documento assinado, com o telão reagindo por SSE sem invalidar o hash do resultado.
33. ~~**O credenciamento não funciona sem rede (FASE 31, dívida E40).**~~ **Quitada na FASE 35:**
    o balcão é **offline-first em IndexedDB**, com sincronização idempotente e cronológica
    (`idempotencyKey` + `Attendance.qrNonce`) quando a rede volta. ~~E41~~ (impressão em etiqueta
    adesiva e impressora térmica) foi **quitada na FASE 37**; continua aberta a **E42**
    (identidade visual do crachá e escolha da lente da câmera); ~~E43~~ foi quitada na FASE 35 com
    o **seletor de sentidos** (`IN`, `TOGGLE`, `OUT`) imune a bipes duplos e rajada.
34. ~~**A roleta do telão tem duração fixa e não pode ser repetida nem desligada (FASE 30, dívida
    E39).**~~ **Quitada na FASE 35:** o palco tem **pausa/retomada, replay e atalhos de teclado**.
35. **O arquivo exportado não tem prazo nem controle de destino (FASE 32, dívida E44).** O CSV da
    central do participante sai com o e-mail completo (é o insumo da ação, não uma vitrine) e
    passa a viver em pasta compartilhada, e-mail e pen drive. A trilha registra quem exportou e
    quantas linhas, mas não impede que o arquivo circule anos depois. Falta marca d'água com autor
    e data, prazo declarado na tela e uma política de retenção combinada com a instituição.
36. **O recado ao participante é mão única (FASE 32, dívida E45).** A instituição fala, a pessoa
    lê (e a ficha mostra "não lido"), mas não há resposta pela plataforma nem thread — e "não
    lido" não é o mesmo que "não recebido". Falta a resposta na própria caixa de entrada e o
    indicador de resposta na ficha.
37. **A impressão do crachá é configurável, e a responsabilidade pela medida é de quem imprime
    (FASE 37).** A folha adesiva e a etiqueta térmica saem com o padrão mais comum (3 × 8 de
    63,5 × 33,9 mm em A4; 203 dpi · 100 × 50 mm) e a tela deixa ajustar os números — o que o
    sistema faz é **recusar** o que não cabe ou o que ele não entende, antes de gastar material.
    Ficam declarados: a **identidade visual do crachá** (logo, cor do tema, faixa por categoria) e
    a **escolha da lente da câmera** continuam abertas (dívida E42), e o arquivo baixado não tem
    prazo nem marca d'água (mesma família da E44).
38. **Quem é promovido da lista de espera recebe o checklist com a vaga JÁ confirmada (FASE 37).**
    É a decisão da promoção desde a FASE 34 (cobrar uma segunda confirmação de quem acabou de ser
    chamado seria criar outra forma de perder a vaga): o balcão pode registrar o que a pessoa
    trouxe, e o item não segura nada. Cobrar a entrega de quem foi promovido seria decisão de
    negócio, não defeito.
39. **A ação em linha só existe depois de hidratada (FASE 37, dívida E50 — metade quitada na
    FASE 38).** O formulário chega no HTML do servidor, mas quem o envia é o cliente: um clique
    antes de o bundle carregar é absorvido pelo React e **não vira requisição** (provado pela
    trilha de rede no E2E). O **quadro de demandas** (FASE 38) já não depende disso — o
    formulário do cartão usa `action` nativa e o E2E move um cartão com o JavaScript DESLIGADO —,
    mas o componente compartilhado `InlineActionForm` continua na mesma situação: o
    `<form action={...}>` do React só aceita `(formData) => void`, e a ação com `useActionState`
    recebe `(prev, formData)`. Quitar a raiz é converter as ações de linha de uma dúzia de telas.
40. **O quadro de demandas carrega todos os cartões do evento (FASE 38, dívida E52).** A leitura
    traz as demandas do quadro inteiro numa consulta. Num evento com centenas de demandas abertas
    — ou num histórico de anos — a tela de operação abre com tudo. Falta paginar por coluna,
    deixando as concluídas fora do primeiro carregamento.
41. **O quadro de demandas não reordena por teclado (FASE 38, dívida E51).** O arrastar reordena
    e move entre colunas, e o formulário do cartão move de coluna — mas reordenar **dentro** da
    coluna só existe pelo gesto do mouse. A ordem é informação de prioridade: falta o caminho por
    teclado ("mover para cima/baixo"), que o serviço já suporta (`toIndex`).
42. **A demanda não se liga à programação (FASE 38).** O cartão é texto livre: não aponta para uma
    atividade nem para uma sala. Ficou fora de escopo de propósito — a ligação convida a
    automações (concluir a demanda quando a atividade termina, bloquear a publicação sem
    checklist) que esta fase não teria como testar.
43. **A rubrica congela depois do primeiro parecer (FASE 39).** O organizador escolhe de 1 a 12
    critérios enquanto ninguém avaliou; a partir do primeiro parecer, o número de critérios, as
    chaves, os pesos e as notas máximas não mudam mais (rótulo, descrição e ordem continuam
    livres). A razão é aritmética: acrescentar critério deixa todo parecer existente sem nota em
    um deles, e remover renormaliza os pesos — as notas já dadas passariam a significar outra
    coisa. Quem precisa de outra régua cria outra trilha ou outra chamada.
44. **A contagem que congela a rubrica da trilha é conservadora (FASE 39, dívida E53).** Ela conta
    pareceres de submissões da trilha sem checar se aquela submissão usa mesmo a rubrica dela
    (uma chamada com rubrica própria vence a da trilha). Erra para o lado de congelar, e a
    mensagem diz o que contou.
45. **O editor visual do certificado é opt-in, e a arte é da instituição (FASE 40).** Sem modelo
    configurado, o certificado continua saindo no desenho fixo da FASE 6 e o conteúdo assinado segue
    na versão 1 — ninguém ganha um documento visualmente diferente por causa de uma fase que não
    pediu. A arte de fundo **não** vem com os modelos prontos: identidade institucional não se
    sugere. E só as 14 fontes padrão do PDF são oferecidas — a fonte da instituição exigiria embutir
    o binário, e aí o hash do documento passaria a depender dele.
46. **CPF e "título da apresentação" ficaram fora do catálogo de variáveis (FASE 40, dívida E54).**
    Nenhuma das duas tem fonte no modelo de hoje: o participante não tem campo de documento e o
    certificado não se liga à submissão. Oferecer a variável assim mesmo faria o documento formal
    sair com um rótulo vazio — então ela não aparece, e a dívida registra as duas fontes que faltam
    (campo do participante, com decisão de privacidade, e o vínculo com a submissão).
47. **O `?evento=` inválido cai em outro evento, em silêncio (FASE 76, dívida E89).** Em
    `/credenciamento`, `/credenciamento/crachas`, `/meu-cracha` e `/minha-agenda`, o valor que não
    casa com um evento existente é tratado como **ausência** e a tela cai no primeiro evento; em
    `/participantes`, cai em "todos". É a mesma família do filtro que a F76 fez **ignorar e
    anunciar**, mas aqui não há aviso — e a operação de balcão pode credenciar no evento errado. O
    conserto é a mesma régua (descartar e anunciar, ou decidir que o evento pedido é endereço).
---

**Próximos passos sugeridos:** fechar as dívidas por prioridade de risco — verificar um
domínio no Resend para o e-mail chegar a qualquer destinatário (D7, que é operação de conta e
destrava o uso real), PKCS#7 para uso institucional (F18) — e depois a
reconciliação entre banco e bucket e o acesso de participante na remoção (C6 e C7, que a
FASE 21 declarou), o consentimento de perfil público (E35), a autenticidade da lista auditável
do sorteio (E36), o interruptor do telão (E37), a identidade visual do crachá e a lente da
câmera (E42), a retenção do arquivo exportado (E44), a resposta ao recado (E45), o prazo-limite
da atividade (E49), a ação em linha que funcione sem JavaScript (E50, já pela metade), a
paginação e a reordenação por teclado do quadro de demandas (E51 e E52), a contagem exata do
congelamento da rubrica (E53), o CPF e o título da apresentação como variável do certificado
(E54, que precisa das duas fontes) e o movimento por teclado no palco do editor (E55), o segundo
grau do acervo
de mídia (F26: miniaturas, busca e sincronia em lote), o material/convite do palestrante (F27,
que agora só precisa do template) e a entrega de e-mail de segunda ordem (F28: webhooks e
preferências).
O levantamento atualizado está em [`docs/dividas-tecnicas.md`](docs/dividas-tecnicas.md).





