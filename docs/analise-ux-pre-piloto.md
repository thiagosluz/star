# Análise de UI/UX antes do piloto — 05/12/2026 (revista em 06/12/2026; segunda passada no navegador em 07/12/2026, depois da F187; terceira passada em 07/12/2026, depois da F188)

> Percurso real no navegador: público (sem login), participante, organizador, dono, revisor,
> palestrante, equipe de credenciamento (escopo de evento) e superadmin. Cerca de 50 das 135
> telas abertas a olho; as demais **medidas por script** (largura no celular, 375 px) com o
> perfil dono e o participante. Contas `@eventflow.test`, imagem de produção no Docker.
>
> **06/12, segunda passada:** os fluxos que escrevem foram percorridos de ponta a ponta num evento
> criado do zero (criar → publicar → inscrever → submeter → avaliar → decidir → credenciar →
> emitir → validar), e as telas principais foram revistas no **tema claro**. Ver "Fluxos que
> escrevem" e "Tema claro".

## Veredito

**O produto é largo e sólido por baixo; por cima, ainda fala como quem o construiu.** As
regras são boas (o banco decide, as telas funcionam sem JavaScript, a acessibilidade é medida),
mas a experiência de quem chega pela primeira vez tem três problemas que um piloto vai expor
no primeiro dia:

1. **A página pública do evento se contradiz** — diz "inscrições encerradas" no topo e "garanta
   sua vaga" mais abaixo, com botões "Inscrever-se" em atividades que já passaram.
2. **O celular foi tratado como secundário** em exatamente as telas que se usam de pé: o
   credenciamento e os crachás estouram a largura.
3. **Excesso de painel**: a raiz do evento, os dados do evento e a comunicação são paredes. O
   organizador de um evento pequeno não encontra o caminho principal (programação → inscrição →
   portaria → certificado) no meio de finanças, mídia kit, API, sorteios e exportações.

Nada disso é difícil de corrigir. Mas **eu não colocaria em teste real antes dos itens P0.**

**O que a passada de ponta a ponta acrescentou (06/12):** o caminho completo funciona — o
certificado de autoria saiu, o PDF baixa e a validação pública confere a assinatura. Mas ela achou
o defeito mais grave desta análise: **os horários do evento e das atividades são gravados no fuso
do servidor, não no do evento** (P0-11). Em produção o servidor roda em UTC, e uma palestra
marcada para 09:00 aparece às 06:00 na página pública e às 09:00 no painel. Em desenvolvimento,
numa máquina em UTC−3, o defeito fica invisível — por isso nenhum teste o pegou. E o autor de uma
chamada científica criada sem trilha **não consegue enviar o trabalho**, sem que o organizador
seja avisado (P0-12).

## Situação depois da F185 (06/12/2026, noite)

> Cruzamento item a item desta análise com o que as fases **F181 a F185** entregaram, conferido nos
> documentos de fase e, onde nenhuma fase cita o item pelo nome, **no código**. Os itens abaixo
> ganharam a marca no próprio texto: ✅ feito (com a fase), ◐ parcial, ⏳ falta, ⚖️ decisão do humano.
> A conferência foi de código e de suíte (Vitest 5958/5958, E2E 626 + 1 skip), **não** uma nova
> passada no navegador — ela é o primeiro passo do plano.

| Bloco | Itens | Situação |
|---|---|---|
| P0 (14 itens) | P0-1 a P0-14 | ✅ **todos** — P0-1/2 na F181; P0-3 a P0-14 na F182. Restam duas pontas **fora do código**: a limpeza do banco do piloto (P0-9, lixo **listado** na F182 §8 e só apagado com o sim) e os horários gravados antes da F182 (P0-11, dívida **E98**, decisão por evento) |
| P1 · Organizador | 7 itens | ✅ todos na **F183** |
| P1 · Participante | 8 itens | ✅ todos na **F184** |
| P1 · Equipe de credenciamento | 2 itens | ✅ **F184** (modo "Equipe" pelo papel; balcão com "Configurar balcão") |
| P1 · Palestrante e revisor | prazo e "quanto falta" | ✅ **F185** |
| P1 · Público | 5 itens | ✅ **F185** (a página da instituição, na F183) |
| Perfis percorridos | palestrante, patrocinador, convidado, suspenso, multi-institucional | ✅ F184/F185, **menos**: dois "Meu perfil público" no menu do palestrante (⏳) e a inscrição do patrocinador (⚖️) |
| A página da instituição | 4 itens | ✅ **F183** |
| Fluxos que escrevem (11 passos) | atritos anotados na tabela | ◐ os grandes foram feitos (P0-11/12/13/14, decisão do comitê, inscrição, certificados do participante); sobram **atritos miúdos** de texto e de comportamento — lista no plano abaixo |
| Tema claro | larguras a 800/1024 px | ⏳ cor nada a fazer; as larguras ficaram para a fase de celular |
| P2 | 4 itens | ✅ "Meus pareceres" (F185); ⏳ larguras de Panorama, Financeiro e Página da instituição; ⏳ alerta de backup (operação); banner de cookies mantido (F173 o pôs no fluxo) |
| Texto do certificado | fase 7 do plano | ⏳ não começou (excluído de propósito da F185: mexe na versão do snapshot) |

## Segunda passada no navegador — 07/12/2026 (depois da F187)

> Imagem de produção de 07/12 08:11 (F181 a F187). Treze perfis percorridos (público sem login,
> dono, participante, revisor, presidente do comitê, palestrante, equipe do dia, patrocinador,
> convidado, suspenso, sem vínculo, multi-institucional e superadmin), lendo o texto das telas de
> cada um. **Larguras medidas por script** nas 46 telas do dono, nas 13 do participante, nas 13
> públicas e nas 7 do superadmin, a 375, 800 e 1024 px, com conferência a olho onde estourou. Um
> fluxo que escreve refeito pela tela: o dono cria um evento novo (template Workshop, Goiás +
> "goiania"). O tema claro **não** foi revisto a olho nesta passada.
>
> **Contexto do banco:** a limpeza do P0-9 aconteceu em parte. O diretório tem só as 2 instituições
> de demonstração, e o evento "Simpósio do Piloto 2026" da passada de 06/12 **não existe mais**: a
> linha foi apagada, e o certificado CERT-JT52E84R agora responde "Código não encontrado". Ficou
> lixo dentro do Congresso (abaixo).

### O que a passada confirmou

- **Os P0 seguram.** Página do evento coerente no topo ("O evento já começou. Inscrições
  encerradas."), frase única da inscrição, atividades passadas como "Encerrada" sem botão;
  credenciamento e crachás cabem em 375 px; nenhum `lvh.me`; "Quem organiza" com uma pessoa só.
- **Entradas por perfil (F184/F185) corretas:** convidado vê "Convite pendente" com "Reenviar o
  convite"; suspenso lê "Seu acesso a Universidade Federal da Bahia está suspenso"; sem vínculo
  recebe o caminho certo; equipe do dia nasce com o menu Painel + Credenciamento; a presidente vê
  "Comitê científico › Pareceres e decisões"; o portal do palestrante abre o menu; o patrocinador
  vê o Congresso sem precisar de QR; o revisor vê "Meus pareceres" e só ele.
- **Fluxo de criação (F186 + F187):** "Criar evento" leva ao painel do evento com uma mensagem
  só; o evento nasce **rascunho**, com o guia de 4 passos; Goiás + "goiania" gravou **Goiânia /
  GO / 5208707**, e 09:00 no fuso do evento. A cidade sugeriu os 246 municípios de Goiás.
- **Comunicação:** o aviso de e-mail desligado fala com o dono ("Avise o suporte"), e o detalhe
  técnico fica recolhido.

### O que a passada achou

| # | Prioridade | Onde | O que acontece | Sugestão |
|---|---|---|---|---|
| S1 | **P1** | Home, no celular | Os cartões de "Eventos em destaque" **saem pela direita** a 375 px (a página mede 412 px): título, modalidade, cidade e o botão "Participar" cortados. É a primeira tela do visitante | Cartão com `min-w-0` e título que quebra linha; entra na catraca de larguras |
| S2 | **P1** | Home | O título diz "Próximos eventos com inscrições abertas", mas o filtro `upcoming` inclui eventos **em andamento** e de inscrições encerradas — os dois cartões de hoje estão nessa situação, com "Participar" | Ou o título diz "Acontecendo e próximos", ou a lista mostra só o que recebe inscrição |
| S3 | **P1** | Cartão do evento (página da instituição, `/explorar`) | "**5 atividades**" no cartão e "4 atividades" na programação e no rodapé: a contagem (`_count.activities`) soma a atividade **excluída** ("testet") | Contar só `deletedAt: null` (e não canceladas), a mesma régua da programação |
| S4 | **P1** | Administração › Armazenamento | A dica mostra **"3935339 de 5368709120"** — bytes crus, porque `quotaUsageLabel` foi feita para contagem de eventos e membros; o valor sai "3.8 MB", com ponto | "3,8 MB de 5 GB (0,07 %)", formatado em pt-BR |
| S5 | **P1** | Menu do palestrante | "Meu perfil público" **leva ao Painel** (redireciona sem dizer por quê): a conta só tem `SPEAKER`. Era o ⏳ "dois Meu perfil público"; agora é beco sem saída | Esconder o item para quem não pode abrir a tela, ou abrir a página dizendo o que falta |
| S6 | **P1** | Participantes | Estoura em **375, 800 e 1024 px** (825 / 825 / 1129): a tabela empurra a página e a coluna "Conquistas" fica cortada no notebook. Não constava da análise anterior | Tabela dentro de contêiner com rolagem própria; em telas estreitas, lista |
| S7 | **P1** | Panorama | Também estoura em **1024 px** (1294), não só no celular (990) | Idem |
| S8 | **P1** | Página pública do Congresso | O título "**Chamadas abertas**" encabeça quatro chamadas **encerradas**; o bloco "Trilhas temáticas — Submeta seu trabalho" aparece **duas vezes** com nenhuma chamada aberta; atividades encerradas ainda oferecem "Adicionar ao Google Calendar" e ".ics"; o FAQ do conteúdo de demonstração diz "Preciso me inscrever em cada atividade? **Sim**" | Título pela situação ("Chamadas"/"Chamadas encerradas"); convite a submeter só com chamada aberta; calendário só para o que vem; corrigir o FAQ do seed |
| S9 | **P1** (ambiente) | Dados do Congresso | Restou lixo: chamada "**TESTE DE SUB**" publicada (descrição "TESSDAFJ SADKLF J"), propostas "sadfkj sda fjds" e "reowj fladsk", "**Dono da Instituição**" como palestrante do minicurso de Rust, 65 contas para 17 membros e 3 participantes | Completar a limpeza do P0-9 (com a lista e o sim, como na F182 §8) |
| S10 | P2 | Superadmin | Planos em enum cru (`FREE`, `STARTER`, `PROFESSIONAL`, `ENTERPRISE`) no formulário e na tabela; "Últimas ações de plataforma" promete provisionamentos e suspensões e lista "**CREATE event sistema**"; datas em ISO/UTC ("2026-12-02", "11:58 UTC") | Nome do plano pela régua da F173; o quadro só com ações de plataforma, em português |
| S11 | P2 | Administração › Auditoria (resumo) | "Leitura · **Event api key** · Campos: Motivo, Chave Hash" e "Secoes, Criada Em" — nome técnico da entidade e dos campos | Rótulos da entidade e dos campos em português |
| S12 | P2 | Chamadas › propostas | Proposta **retirada** pelo autor oferece "Analisar e aceitar" | Retirada sem botão de aceite |
| S13 | P2 | Comunicação | "Demanda atrasada há 63 dias", "há 64 dias"… — o lembrete da demanda vencida sai **todo dia, sem fim** | Teto (ex.: no dia, na semana e depois só no resumo) |
| S14 | P2 | Dados do evento | "Situação" segue **manual com 8 opções** (Em andamento, Encerrado…) depois que a F181 passou a andar a situação pelo relógio; "Cor principal — Hexadecimal ou **oklch()**" | Situação derivada (como a da atividade, F183), com só Rascunho/Publicado/Cancelado à mão; texto da cor sem nome técnico |
| S15 | P2 | Credenciamento | "Suporta operação **offline-first**…" (jargão); o botão "Buscar" fica cortado a 800 e 1024 px; "Fechar as presenças abertas deste contexto" aparece duas vezes | Texto ("funciona mesmo com a internet instável"); largura do botão; um rótulo só |
| S16 | P2 | `/eventos` | Com sessão aberta, o cabeçalho mostra "**Entrar**" (a home mostra "Minha área") | O cabeçalho da vitrine lê a sessão do mesmo jeito em todas as páginas públicas |
| S17 | P2 | Novo evento (F187) | Evento em Goiás nasce com o fuso "Salvador, Bahia" | Sugerir o fuso pelo estado escolhido (sem sobrescrever o que a pessoa já escolheu) |
| S18 | P2 | Portal do palestrante | A mesa-redonda de 07/11 aparece "Agendada · 0 concluídas"; a vitrine diz "Encerrada" | A mesma régua de situação calculada da programação |
| S19 | P2 | `/t/<slug>/explorar` sem sessão | Manda para o login com `redirectTo=/dashboard` e perde o destino | Voltar para a página pedida |
| S20 | P2 | Seletor do convidado | A UFBA aparece como "**Participante**", mas o convite pendente é de "Revisor(a)" | Mostrar o papel do convite |
| S21 | P2 | Multi-institucional | Um link direto para a outra instituição cai no seletor, sem trocar de contexto | Trocar sozinho quando a pessoa tem vínculo ativo lá |

**Larguras, consolidado** (página mais larga que a janela):

| Tela | 375 px | 800 px | 1024 px |
|---|---|---|---|
| Home | **412** (novo) | ok | ok |
| Participantes | **825** (novo) | **825** | **1129** |
| Panorama | **990** | **990** | **1294** |
| Financeiro | **395** | ok | ok |
| Página da instituição | **377** | ok | ok |
| Demais 74 telas medidas | ok | ok | ok |

**Operação (sem código):** backup **atrasado há 3 dias** no superadmin (contêiner fora do ar) e
e-mail ainda em modo de registro — continuam os itens da linha B do plano.

---

## Terceira passada — 07/12/2026 (depois da F188)

> Imagem de produção de 07/12 10:10 (F188). Percurso por script com sessão real de cada perfil
> (superadmin, dono, palestrante, convidado, patrocinador e público sem login), no **tema claro**,
> a 375, 1024 e 1280 px: largura do documento, contraste calculado em cada texto, o texto da tela
> e a captura inteira. Os S1 a S21 foram conferidos um a um.

**Resultado: os 21 itens da segunda passada estão resolvidos**, e a passada achou dois restos, já
corrigidos na própria F188:

| # | Onde | O que a passada achou | Correção |
|---|---|---|---|
| T1 | Página do Congresso (S8) | O sobretítulo dizia "Chamadas encerradas", mas o texto padrão ainda dizia "Escolha a chamada… e envie sua proposta" | O texto padrão segue a situação ("O prazo de envio terminou…"); o texto escrito pelo organizador continua valendo. Teste de componente |
| T2 | Portal do palestrante (S18) | A mesa-redonda aparecia "Concluída" na lista e "0 concluídas" no resumo do topo | O resumo conta pela mesma régua do relógio (`activityLiveStatus`). Teste unitário |

**O que a passada confirmou:**

- **Larguras:** nenhuma das telas abertas passa da janela, em nenhuma das larguras — home,
  `/eventos`, página da instituição e do evento, Participantes, Panorama, Administração, editor da
  página, portal do palestrante, seletor e superadmin. O E2E `f188-larguras` mede 26 telas em 375,
  800 e 1024 px a cada rodada.
- **Tema claro:** superadmin inteiro (Métricas, Instituições, Auditoria, Governança, Rotinas,
  Denúncias) e as telas longas (editor da página, modelos de certificado, comunicação, dados do
  evento, chamadas, auditoria, credenciamento, demandas) — **nenhuma falha real de contraste**. O
  script marcou pares em selos coloridos, mas eram falsos positivos (fundo em `oklab()`, que o
  script não converte); a auditoria axe do E2E, que converte, passa nos dois temas.
- **S-itens visíveis na tela:** "Acontecendo agora e próximos eventos" e "Ver evento" na home (S1/S2);
  FAQ certo e "Chamadas encerradas" no Congresso (S8); "Convite: Revisor(a)" no seletor do
  convidado (S20); o palestrante abre "Meu perfil público" (S5); o patrocinador tem "Minhas
  inscrições" e "Ver eventos disponíveis"; o superadmin lê planos e datas em português e "Backup ·
  em dia · pelo relógio" (S10).
- **Backup:** em dia no superadmin; a restauração foi conferida (`backup:verify`: 94 tabelas,
  883.279 linhas, 9.351 arquivos, contrato íntegro, isolamento 9/9, 4 certificados com assinatura
  válida, 100 s).

**Fluxos que escrevem:** lista de espera, confirmação de vaga com prazo, cancelamento e certificado
de participação seguem cobertos pela suíte automática (`event-waitlist.spec.ts`,
`event-registration.test.ts`, `certificate-batch.spec.ts`, `f86-corpo-do-certificado.spec.ts` e o
texto novo do certificado na integração de `certification.test.ts`), não refeitos à mão nesta
passada.

**Ainda de fora:** e-mail real entregue (domínio do Resend não verificado, por decisão). No
superadmin, a cadência das rotinas aparece como expressão cron (`0 */6 * * *`) ao lado do texto
("de 6 em 6 horas") — aceitável para quem opera a plataforma, sem ação. E "Últimas ações de plataforma" mostra
"Permissão · Papel de acesso · Sistema" das instituições que o E2E cria e apaga (a auditoria delas
perde a instituição, `ON DELETE SET NULL`); no banco do piloto, sem a suíte, isso não acontece —
mas o banco de desenvolvimento acumula, e a tela não distingue concessão de plataforma de concessão
de instituição apagada.

---

## P0 — corrigir antes do piloto

| # | Onde | O que acontece | Por que é grave | Sugestão |
|---|---|---|---|---|
| 1 | `/submissoes` e `/submissoes/nova` | Só listam eventos com situação `PUBLISHED`/`REGISTRATION_OPEN`. **Com a rotina da F181**, o evento cujas inscrições fecham vira `REGISTRATION_CLOSED` — e a chamada de trabalhos, ainda aberta, **some para os autores** | Regressão que a F181 tornou real (antes a situação nunca andava sozinha). A chamada tem janela própria; a situação do evento não deveria escondê-la | ✅ **Corrigido na F181**: a chamada aparece enquanto o evento é público e a janela DELA está aberta; a trilha sem chamada vale até o evento começar (`src/lib/review/submission-targets.ts`) |
| 2 | Administração, Painel, Panorama, Superadmin | "Eventos publicados: **0**" com um evento **em andamento**; superadmin "0 com inscrições abertas". O contador só soma `PUBLISHED` + `REGISTRATION_OPEN` | Também piora com a F181: todo evento que começa sai do número. O dono abre o painel e lê que não tem nada no ar | ✅ **Corrigido na F181** no painel da instituição e no Panorama (conta publicado, inscrições abertas ou encerradas e em andamento). Os números do superadmin e da vitrine contam "com inscrição aberta e por vir" de propósito e ficaram |
| 3 ✅ F182 | Página pública do evento | Topo: "O evento já começou. Inscrições encerradas." Meio: bloco "Garanta sua vaga — as inscrições estão abertas". Cada atividade (já passada) tem **Inscrever-se** | O visitante não sabe em qual acreditar; clica e é recusado | Os blocos de chamada à ação e os botões das atividades leem a situação real; atividade passada mostra "Encerrada" sem botão |
| 4 ✅ F182 | Página pública do evento | O FAQ diz "Preciso me inscrever em cada atividade? **Sim**"; a tela de inscrição diz "Uma inscrição só… **não precisa** se inscrever em cada palestra"; a atividade "incluída automaticamente" também mostra **Inscrever-se** | Dois modelos mentais (inscrição no evento × na atividade) aparecem misturados na mesma página | Uma frase única do sistema no topo ("1. Inscreva-se no evento · 2. Escolha minicursos com vaga"); atividade aberta a todos mostra "Incluída na inscrição" |
| 5 ✅ F182 | Credenciamento e Crachás no celular | Largura real **488 px** e **701 px** num telefone de 375 px: o botão "Registrar saída" e a aba "Balcão" ficam cortados | É a tela da portaria, operada de pé, no celular do voluntário | Quebrar a linha de botões; esconder os atalhos de teclado (↓ ↑ Enter) no toque; tabela de crachás vira lista |
| 6 ✅ F182 | Programação → Nova/Editar atividade | **Não existe campo de descrição.** O serviço aceita `description` e a página pública a exibe, mas o formulário não a envia | O organizador não consegue escrever o que é o minicurso | Acrescentar o campo (textarea) no formulário de criação e edição |
| 7 ✅ F182 | Revisão cega | O revisor vê o **nome do arquivo** enviado pelo autor (ex.: "Prompt ao App - Aula do dia 24-11-2026.pdf") | Nome de arquivo identifica autor com frequência; quebra a promessa de "duplamente cega" | Mostrar "Trabalho 2026-PHNK.pdf" ao revisor e servir o download com esse nome. **Reconfirmado em 06/12**: um arquivo chamado "Relato oficina Silva e Souza 2026.pdf" aparece logo abaixo de "A identificação dos autores não é exibida a você", com tamanho "0 KB" |
| 8 ✅ F182 | Página pública do evento | Bloco "Quem organiza" lista **15 pessoas da equipe interna** pelo nome, todas "Logística do congresso" | Exposição de nome de equipe sem escolha individual; visualmente ocupa 3 telas | Bloco opt-in por pessoa (ou só líderes), em grade compacta |
| 9 ◐ F182 (07/12: diretório limpo; lixo no Congresso, ver S9) | Dados de demonstração | "TESTE DE SUB / TESSDAFJ SADKLF J", "testes teste…", palestrante "TESTE", 22 instituições "Instituição da caixa XXXX" no diretório, "23+ instituições" na home | Qualquer demonstração ao piloto mostra lixo de teste | Limpar o banco que vai para o piloto; os E2E criam instituições públicas e não as apagam — marcar como `isPublic: false` ou apagar no fim |
| 10 ✅ F182 | Rodapé público e diretório | "Cada instituição acessa pelo próprio subdomínio (instituicao.lvh.me) ou por /t/<slug>" e cartões com `fiocruz-demo.lvh.me` | Texto de desenvolvedor na vitrine | Esconder fora de desenvolvimento; mostrar o domínio real ou nada |
| 11 ✅ F182 (dados antigos: ⚖️ E98) | **Fuso horário** — formulários de evento e de atividade | `saveEvent` e `saveActivity` fazem `new Date(parsed.data.startsAt)` ([admin-actions.ts:150](src/app/actions/admin-actions.ts:150) e [:459](src/app/actions/admin-actions.ts:459)): o texto do `datetime-local` é lido **no fuso do servidor**, e o contêiner web roda com `TZ: UTC` ([docker-compose.yml:74](docker-compose.yml:74)). O formulário de edição devolve o valor com `toDatetimeLocalInput(date)` **sem** fuso. Resultado medido: abertura marcada 09:00 aparece **06:00** na página pública e no crachá ("18/12/2026, 06:00"), e **09:00** em "Minhas inscrições"; o minicurso das 14:00 aparece 11:00 numa tela e 14:00 na outra; "enviada em 15:54" para um envio feito às 12:54 | Cada horário do evento fica 3 h errado em produção — programação, crachá, lembretes, janela de inscrição que a rotina da F181 lê, minutos de presença. Invisível em desenvolvimento (máquina em UTC−3), por isso nenhum teste pegou | As chamadas e as missões **já fazem certo** (`zonedWallTimeToInstant` com o fuso do evento): aplicar o mesmo caminho a evento, atividade e janela de inscrição, e `toDatetimeLocalInput(date, timeZone)` na edição. Catraca: teste de integração com `TZ=UTC` no processo. Corrigir **os dados já gravados** exige decisão (migração por evento) |
| 12 ✅ F182 | Chamada científica sem trilha | O template "Simpósio Acadêmico" promete "chamada de trabalhos… trilhas", mas cria **0 trilhas e nenhuma chamada**, mesmo com "Este evento recebe trabalhos" marcado. O organizador cria a chamada (tipo artigo) sem trilha e publica sem aviso. O autor vê "Selecione a trilha temática", **nenhum seletor**, e "Enviar para avaliação" desabilitado | O autor fica preso, e quem pode resolver (o organizador) não sabe. Depois de criada uma trilha, o seletor oferece "Sem trilha (a classificação fica com o comitê)" enquanto o aviso exige trilha | A regra da prontidão **já existe** (`chamada-sem-trilha` em [event-readiness.ts:220](src/domain/events/event-readiness.ts:220)), mas é só "Atenção", depende de o evento já ter atividade e diz que a submissão "fica sem classificação" — quando, na verdade, **o autor não consegue enviar**. Subir para bloqueio, com o texto verdadeiro e sem depender de atividade; publicar a chamada científica sem trilha é recusado com o motivo; o template cria ao menos uma trilha quando "recebe trabalhos" está marcado; tirar "Sem trilha" quando a trilha é obrigatória |
| 13 ✅ F182 | Credenciamento antecipado | A portaria aceitou o check-in **12 dias antes do evento**, sem aviso, e deu **+50 XP** | No piloto, o teste de balcão feito na véspera vira presença real e XP real; a frequência fica contaminada | Fora da janela do evento (com folga de algumas horas), a leitura **recusa** ou pede confirmação explícita ("o evento começa em 12 dias — registrar mesmo assim?"); presença de teste não pontua |
| 14 ✅ F182 | Certificados do evento (organizador) | No primeiro carregamento, as seções "Simular e emitir" e "Emissão em lote" **não aparecem**: ficam num bloco transmitido (`div#S:0`) que nunca é revelado, com erro de hidratação do React (#418) no console. Recarregar resolve | O organizador abre a tela da emissão e não encontra como emitir. Provável origem: texto de data formatado de um jeito no servidor (UTC) e de outro no navegador — a mesma raiz do P0-11 | Formatar datas sempre com o fuso do evento (nunca o do processo); conferir a tela com `TZ=UTC` no servidor e o navegador em UTC−3 |

---

## P1 — o que mais pesa na experiência

### Organizador

- ✅ F183 — **Raiz do evento (5.478 px no celular, ~25 cartões).** "Credenciamento" aparece três vezes; o
  funil repete os cartões de cima (2 presentes, 67%); o histórico de exportações com "baixado
  por… +7 downloads" mora no meio da visão geral. Sugestão: no topo, **o próximo passo** e 4
  números; o resto vira "Todas as áreas" recolhido. Exportações vão para Participantes.
- ✅ F183 — **Novo evento tem dois seletores para a mesma ideia**: "Comece por um template" (Em branco,
  Simpósio, Semana, Workshop) e, logo abaixo, "Perfis prontos em 1 clique" (Workshop, Simpósio,
  Congresso). Nomes parecidos, efeitos diferentes. E o template fica **depois** dos campos,
  quando deveria ser a primeira escolha. Sugestão: template primeiro, módulos como "ajustar".
- ✅ F183 — **Novo evento oferece as 8 situações** (Encerrado, Arquivado…) num evento que nem existe. Deve
  nascer rascunho; a publicação é o passo do guia.
- ✅ F183 — **Dados do evento**: "Identificador (URL)" vem antes do título; o fuso é texto livre
  (`America/Bahia`); o verso do crachá mora nesta tela. Sugestão: identificador recolhido em
  "Avançado", fuso por lista, crachá na área de Credenciamento.
- ✅ F183 — **Atividade** tem "Situação" manual (Rascunho, Programada, Lotada, Em andamento) — o mesmo
  problema que a F181 resolveu para o evento: "Lotada" e "Em andamento" deveriam ser derivados.
- ✅ F183 — **Carga horária em minutos** (60, 240). Quem organiza pensa em horas: "4h".
- ✅ F183 — **Comunicação**: 11.115 px de altura no celular; o aviso "Envio real desligado" com nomes de
  variável (`EMAIL_DRIVER=resend`) aparece ao dono da instituição. Em produção, o aviso deve
  falar com quem opera ("e-mails não estão saindo — fale com o suporte"), não com o dev.

### Participante

- ✅ F184 — **O painel não responde "o que eu faço agora?"**: mostra atalhos e o nível, mas não o próximo
  compromisso (minha próxima atividade, onde, que horas), nem "seu certificado está pronto".
- ✅ F184 — **"Eventos" no menu tira a pessoa do painel** e a leva para o site público, sem o menu lateral
  e com outro cabeçalho. Parece que saiu da conta.
- ✅ F184 — **Certificados**: a tela pede para **o participante emitir** (escolher evento e tipo e clicar
  "Emitir certificado"). Participante espera encontrar o certificado pronto. O formulário deveria
  ser o caminho de exceção.
- ✅ F184 — **A pesquisa "Como foi o evento?"** aparece para quem tem 0 inscrições.
- ✅ F184 — **Nível 4 · "Iniciante"** — o nome do nível não acompanha o número.
- ✅ F184 — **Conquistas estoura no celular** (447 px).
- ✅ F184 — **Atividade com 4 ações** (Inscrever-se, Adicionar à minha agenda, Google Calendar, .ics), com
  a nota "marcar não reserva vaga". Agenda e inscrição são dois conceitos onde o usuário vê um.
  Sugestão: um botão principal; calendário dentro de um menu "⋯".
- ✅ F184 — **Horários em "America/Bahia"** no rodapé da programação: "horário de Salvador (UTC−3)".

### Equipe de credenciamento (escopo de evento)

- ✅ F184 — Entra com o seletor **Organizador | Participante** em "Participante", e nesse modo o menu
  **não tem Credenciamento** — só o cartão no painel. Para quem só faz portaria, o modo deveria
  nascer na equipe, e a palavra "Organizador" não descreve um voluntário.
- ✅ F184 — O Modo monitor oferece três sentidos de leitura (Entrada, Alternado, Saída), contexto,
  fechamento de sessões e atalhos de teclado na mesma tela. Para a portaria do primeiro dia: uma
  tela só com o campo do código, a câmera e o resultado grande (verde/vermelho), e o resto em
  "Configurar balcão".

### Palestrante e revisor

- ~~A conta de teste `palestrante@` mostra "Nenhum perfil vinculado"~~ — **corrigido no
  `db:seed:dev` em 06/12** (ver a seção "Perfis percorridos em 06/12").
- ✅ F185 — A fila do revisor é boa (pendentes × concluídos, cegueira visível). Faltam prazo e
  "quanto falta" nos pendentes.

### Público

- ✅ F185 — A home mostra **"2+ eventos realizados · 3+ inscrições · 4+ certificados"**. Números pequenos
  com "+" depõem contra; esconder a faixa abaixo de um mínimo.
- ~~A página da instituição é só uma lista de eventos~~ — **revisto em 06/12**: a
  personalização existe e é ampla; o que falta é outra coisa. Ver "A página da instituição".
- ✅ F185 — Cartão de evento sem capa mostra um retângulo com a palavra "Geral".
- ✅ F185 — Título repetido: "Explorar Eventos e Instituições · Koveno · Koveno".
- ✅ F185 — O seletor de tema no rodapé tem frases explicativas longas ("— Sempre claro, mesmo que o seu
  sistema…").

---

## Perfis percorridos em 06/12 (depois da correção do `db:seed:dev`)

O `db:seed:dev` dava o PAPEL mas não o VÍNCULO que cada portal lê: o portal do palestrante
procura `speaker_profiles.userId`, o do patrocinador procura `sponsor_users`, e o convite real é
uma linha em `tenant_invitations` com código. O script passou a criar os três (perfil
"Palestrante de Teste" na mesa-redonda do Congresso; membro ativo do "Instituto de Tecnologia
Aberta"; convite pendente de revisor com código fixo de desenvolvimento, impresso no fim da
execução). Rodar de novo devolve tudo ao ponto de partida, inclusive depois de aceitar o convite.

### Palestrante — bom

- Portal completo e claro: completude do perfil (50%, "2/4 itens"), atividades com carga, materiais
  com visibilidade (público, inscritos, rascunho), certificado com a carga apurada. Cabe no celular.
- ✅ F185 — **Menu:** "Portal do palestrante" é o ÚLTIMO item de "Minha participação", depois de Cartas e
  Certificados. Para quem foi convidado para falar, é o primeiro.
- ⏳ (07/12: piorou, ver S5) — **Dois "Meu perfil público"** no mesmo menu e na mesma tela (o do participante e o do palestrante),
  com conteúdos diferentes.
- ✅ F185 — **Certificado:** o botão "Emitir meu certificado de palestrante" aparece desabilitado ao lado de
  "Emissão indisponível por enquanto" e "emitido após o término do evento". Basta a frase.

### Patrocinador — bom, com uma lacuna

- A área é honesta ("esta área é de leitura… fale com a organização") e mostra cota, benefícios e
  contrato. Cabe no celular.
- ✅ F185 — **"Eventos: Nenhum evento com QR cadastrado ainda"** — o patrocinador está ligado ao Congresso, mas
  o cartão de eventos só existe se houver QR. Ele não vê qual evento patrocina.
- ✅ F185 — O atalho do painel diz "Instituto de Tecnologia Aberta — QR do estande", e não há QR.
- ⚖️ — **Decisão de produto a confirmar:** `SPONSOR` não tem permissão de inscrição. Representante de
  patrocinador costuma assistir ao evento que patrocina; hoje ele precisaria de outra conta.

### Convidado — beco sem saída (P1)

- ✅ F184 — Entrando com o convite ainda não aceito, o seletor diz **"Você tem acesso a 1 instituição"** e
  mostra a UFBA com **"Entrar" desabilitado**, sem dizer por quê nem como aceitar. A documentação
  das contas dizia que a instituição nem aparecia; aparece.
  Sugestão: "Convite pendente — abra o link do e-mail para aceitar" e um "Reenviar o convite"
  (o serviço já sabe reenviar).
- ✅ F184 — A página do convite (`/convite?codigo=`) é boa: instituição, papel, validade, mensagem de quem
  convidou. Ajustes de texto: "você terá **avaliação dos trabalhos**" e "Convite conferido para
  **.**" (ponto solto antes do e-mail).
- ✅ F184 — Depois de aceitar, cai no painel **sem boas-vindas**: nada diz "agora você é revisor(a); quando o
  comitê atribuir um trabalho, ele aparece aqui".

### Suspenso — mensagem falsa (P1)

- ✅ F184 — Diz **"Sua conta ainda não está ligada a nenhuma instituição. Peça um convite ao organizador"**.
  É falso, e manda a pessoa pedir à instituição o que a instituição acabou de tirar. Sugestão:
  "Seu acesso a <instituição> está suspenso. Fale com a organização." Sem motivo, sem detalhe.

### Multi-institucional — bom

- Seletor claro, "Contexto atual" marcado, troca sem sair da conta, troca também pelo rodapé do menu.
- ✅ F184 — O mesmo defeito da equipe: a **presidente do comitê entra no modo "Participante"**, e o menu
  esconde o Comitê (só o cartão do painel leva a ele). Confirma que o modo inicial deve nascer do
  papel mais operacional, não de "Participante".
- ✅ F184 — "Painel **de** Fundação Oswaldo Cruz" — a concordância ("da") vale para todos os nomes.

### Achados de passagem

- ~~Atividade pública mostra o rótulo "Carga horária" sem valor~~ — **falso alarme**, conferido em
  06/12 pelo texto da página: o minicurso de Rust mostra "4h". Foi a leitura da árvore de
  acessibilidade que separou o rótulo do valor.
- ⏳ (limpeza do P0-9) — O palestrante "TESTE" (criado à mão com o e-mail do dono) aparece na página pública da atividade —
  mais um item da limpeza do P0-9.

---

## Fluxos que escrevem, de ponta a ponta (06/12)

Um evento novo, do zero, pelo caminho que um organizador de piloto faria, com quatro contas
(dono, participante, revisor, e o dono de novo no balcão e na emissão).

**Dados criados no banco de desenvolvimento** (ficaram, para a próxima passada): evento
"Simpósio do Piloto 2026" (`simposio-do-piloto-2026`, 18–19/12, 50 vagas, template Simpósio
Acadêmico, página publicada, inscrições abertas); atividades "Conferência de abertura" (aberta a
todos) e "Minicurso: Escrita científica" (20 vagas, 4 h); chamada "Chamada de resumos expandidos"
(artigo, 01–15/12) e trilha "Ensino e aprendizagem"; submissão 2026-DG8A, aceita; inscrição,
credenciamento na portaria e no minicurso do participante; certificado de autoria
**CERT-JT52E84R**.

| Passo | Resultado | O que atrapalhou |
|---|---|---|
| 1. Criar evento (template Simpósio) | ✅ | Depois de "Criar evento" a tela **fica no formulário**, com a mensagem de sucesso duas vezes (no formulário e no aviso flutuante), em vez de levar ao evento. O mesmo em "Criar atividade". Horários gravados 3 h errados (P0-11) |
| 2. Guia de 4 passos e publicação | ✅ | Ao chegar a 4/4 o guia **some**, sem o momento "seu evento está no ar — eis o link". O aviso de publicação termina em "(horário em America/Bahia.)". O editor da página do evento tem Fundo/Texto/Modo de cor; o da instituição diz que isso "acompanha o visitante" — dois comportamentos para a mesma ideia |
| 3. Chamada e trilha | ⚠️ | P0-12 (chamada sem trilha prende o autor). O formulário da trilha pede **"Identificador" primeiro**. O botão do formulário da chamada diz "Enviar proposta" e só salva rascunho. Texto de histórico do sistema: "A janela antiga de submissão do evento continua valendo" |
| 4. Inscrição do participante | ✅ | A confirmação diz que minicursos exigem inscrição própria **sem link para eles**; a atividade pede **de novo os mesmos consentimentos**. "Minhas inscrições" diz **"3 inscrições"** para 1 evento + 1 minicurso (conta a palestra incluída) e oferece **"Cancelar"** na palestra incluída. A página pública mostra "Inscrever-se" na atividade incluída (P0-4 reconfirmado) |
| 5. Submissão | ✅ depois da trilha | "Enviada em 15:54" para um envio às 12:54 (P0-11). Abas do navegador com título só "Koveno" na submissão, no parecer e no comitê |
| 6. Parecer (revisor) | ✅ | P0-7 reconfirmado. Nota "80.0" com ponto |
| 7. Decisão (comitê) | ✅ | "Faltam **1 parecer de 1** exigidos"; "Hackathon" num lugar e "Maratona" noutro; **dois formulários de decisão** na mesma tela; "Decisão registrada: **ACCEPTED**." (enum cru); o cabeçalho continua "Em avaliação" até recarregar; o "Protocolo de aceite" segue oferecido depois da decisão |
| 8. Credenciamento | ⚠️ | P0-13 (check-in 12 dias antes). "Inscrições elegíveis: 3" ao lado de "1 inscrição confirmada". A entrada dá "+50 XP" e a saída, logo depois, diz "Presença insuficiente para pontuar" — a pessoa lê que ganhou e perdeu. A 800 px de largura, o campo "Código do crachá" fica espremido ("Código / do / crachá") e o botão "Registrar" cobre o campo |
| 9. Emissão (organizador) | ✅ depois de recarregar | P0-14 (seções escondidas no primeiro carregamento). A simulação explica bem por que a participação não sai (0 min de 75 %). A emissão "Equipe e papéis" funcionou: "1 novo certificado emitido com carga de 6h". Depois de emitir, o botão vira "Revalidar Autores (1)" — não diz o que revalidar faz |
| 10. Certificado (participante) | ✅ | O certificado aparece pronto, e o PDF baixa (`CERT-JT52E84R-participante.pdf`, 15,9 KB). O formulário "Emitir um certificado" oferece **os 7 tipos** — palestrante, organização, avaliação — a quem só pode ter um; escolher "participação" responde "Nenhuma atividade com presença suficiente (mínimo de 75 % da carga)" |
| 11. Validação pública | ✅ | "Certificado autêntico", assinatura verificada, composição da carga. Texto do documento: "Certificamos que Participante **participou pela autoria de trabalho aprovado**" — sem o **título do trabalho** nem os coautores, e "realizado em **18 de dezembro de 2026 a 19 de dezembro**" (deveria ser "de 18 a 19 de dezembro de 2026"). O certificado foi emitido **antes** de o evento acontecer e fala dele no passado |

**O que está bom nos fluxos:** nenhuma etapa quebrou com erro; as recusas vêm com o motivo
(simulação de certificados, emissão do participante); a fila de pareceres e a decisão do comitê
gravam de primeira; o PDF e a validação pública são de nível profissional.

**Situação dos atritos desta tabela depois da F185** (conferida no código):

| Passo | Feito | Ainda acontece |
|---|---|---|
| 1 | Horários (F182) | Depois de "Criar evento" a tela **continua no formulário** — há o botão "Configurar evento" (F145), mas não leva sozinha, e a mensagem de sucesso aparece duas vezes. O mesmo em "Criar atividade" |
| 2 | — | O guia **some em 4/4** sem o momento "seu evento está no ar — eis o link"; o aviso de publicação da página ainda termina em "(horário em America/Bahia.)" (`landing-actions.ts:296`); Fundo/Texto/Modo de cor do editor do evento × "acompanha o visitante" do editor da instituição |
| 3 | P0-12 (F182) | O formulário da trilha pede **"Identificador" antes do nome** (`track-section.tsx`); "Nenhuma chamada criada. A janela antiga de submissão do evento continua valendo…" (`chamadas/page.tsx:325`); "Enviar proposta" que cai em rascunho já se explica (F74) — conferir na passada |
| 4 | Tudo (F184) | — |
| 5 | Horários (F182) | Abas com título só "Koveno" na **submissão**, no **parecer** e no **comitê** (as três páginas não declaram `metadata`) |
| 6 | P0-7 (F182) | Nota **"80.0"** com ponto (`toFixed(1)` em comitê, submissão, chamadas e formulário de decisão) |
| 7 | Decisão em português, um formulário, revalidação, "Falta 1 parecer de 1 exigido" (F185) | **"Hackathon"** nas telas da programação × **"Maratona"** no rótulo do domínio. O "Protocolo de aceite" continua na tela depois da decisão **de propósito** (armadilha 76: ele mostra o que aconteceu) |
| 8 | P0-13 e o campo a 800 px (F182) | "Inscrições elegíveis: 3" ao lado de "1 inscrição confirmada"; "+50 XP" na entrada e "Presença insuficiente para pontuar" na saída logo depois |
| 9 | P0-14 (F182) | "Revalidar Autores (1)" não diz o que revalidar faz |
| 10 | Tipos possíveis (F184) | — |
| 11 | — | Texto do certificado: título do trabalho e coautores, "de 18 a 19 de dezembro de 2026", evento futuro no passado (fase própria) |

---

## Tema claro (06/12)

Conferido com o tema forçado em "Claro" (`data-tema="claro"`) num sistema operacional em modo
escuro, ou seja, o caminho em que os dois temas mais poderiam se misturar.

- **Telas vistas a olho:** painel e certificados do participante, minhas inscrições, crachá,
  página da instituição, página do evento, raiz do evento, comitê, credenciamento, demandas,
  panorama. Todas limpas e coerentes: fundo `#F9F9FF`, texto `#181C24`, cartões
  brancos com borda, o roxo da marca só em ação e estado. Nenhum resto do tema escuro (fundo
  escuro, texto claro sobre claro).
- **Contraste medido por script** (texto × fundo efetivo, régua WCAG AA, cores convertidas pelo
  navegador): **0 falhas** em raiz do evento (211 textos), página pública do evento (71),
  credenciamento (146) e panorama (164). A suíte de acessibilidade já roda o axe
  nos dois modos desde a F168 (ADR-586); a medição bate com ela.
- **O que não é do tema, mas aparece mais no claro:** a 800 px os seletores de filtro do comitê
  cortam o texto ("Todos os event", "Todos em avali") e a busca corta o exemplo; o banner de
  cookies corta "Só essenciais"; a 1024 px os botões de tema no rodapé do menu ficam cobertos pelo
  conteúdo.

**Situação depois da F185:** ⏳ as três larguras acima continuam (a F185 deixou o celular de fora
de propósito).

**Conclusão:** o tema claro está pronto para o piloto. Não há trabalho de cor a fazer; os
problemas acima são de largura e entram na fase de celular.

---

## A página da instituição: o que existe e o que falta

**O que existe é bastante.** Em `/administracao/pagina` o dono define título, descrição, paleta
(3 cores), arredondamento, tipografia, densidade, animação, capa, logotipo e até 30 blocos de 9
tipos (Destaque, Texto, **Sobre a instituição**, Histórico de eventos, Equipe, Patrocinadores,
Perguntas frequentes, **Contato e localização**, HTML), com rascunho, publicação e prévia ao vivo
desenhada pelo mesmo componente da página pública. Não falta recurso: falta a página chegar ao ar.
A UFBA de demonstração **nunca salvou o rascunho**, e foi isso que eu vi.

**O que falta, em ordem:**

1. ✅ F183 — **A prévia mente na primeira configuração (defeito, P1).** Sem página publicada, a prévia usa
   `gruposVazios()` e mostra "Nenhum evento com data marcada / acontecendo / encerrado", com o
   Congresso **em andamento**. O comentário do código diz que os eventos "vêm de uma leitura
   pública"; o código não faz essa leitura. É exatamente o momento em que o dono decide se confia
   na ferramenta.
2. ✅ F183 — **A página sem publicação é crua sem necessidade.** Enquanto não há página publicada, `/t/<slug>`
   mostra "Eventos · 1 evento disponível", sem logo nem descrição — e a descrição do cadastro existe
   (a prévia a usa). O mínimo honesto: nome, logo e descrição do cadastro acima da lista.
3. ✅ F183 — **Ninguém avisa o dono.** Nada no painel nem no guia de 4 passos diz "a página da sua
   instituição está em rascunho". Um item na prontidão da Administração resolve.
4. ✅ F183 — **O seed de demonstração deveria publicar a página da UFBA** (Sobre, Contato, Histórico) — é o
   que o piloto vai ver primeiro.

Não recomendo acrescentar tipos de bloco antes do piloto.

---

## P2 — acabamento

- ⏳ — Panorama (990 px), Financeiro (395 px) e Página da instituição (377 px) estouram no celular.
- ✅ mantido de propósito (F173) — O banner de cookies fica no topo de todas as telas até a escolha; ok pela LGPD, mas ocupa a
  primeira dobra no celular (~110 px).
- ⏳ operação — Superadmin mostra alerta **crítico de backup** ("último backup há 54h"): no piloto, o
  contêiner de backup precisa estar no ar, ou o alerta vira ruído que ninguém olha.
- ✅ F185 — O organizador vê "Meus pareceres · 0 pendentes" no painel sem ser revisor.

---

## O que está bom (e não deve mudar)

- **Fluxos que funcionam sem JavaScript**, filtros na URL, voltar do navegador preservado.
- **Linguagem do sistema** é clara e honesta na maior parte ("nada é publicado sozinho", "zero
  é diferente de não contei").
- **Navegação inferior do participante no celular** (Painel, Agenda, Crachá, Inscrições,
  Conquistas) é o padrão certo.
- **Certificados do evento** em 3 passos (aparência → regras → simular/emitir) — é o modelo que
  as outras áreas deveriam seguir.
- **Revisões** e **Participantes** são telas limpas, com a informação certa na linha.

---

## Plano revisto (06/12)

Cada linha é uma fase candidata, no protocolo de sempre (o humano define, a fase entrega e para).

| Ordem | Fase proposta | Itens | Por que nesta ordem |
|---|---|---|---|
| — | ~~F181: correções da rotina~~ | ~~P0-1, P0-2~~ | Feito |
| **0** ✅ F182 | **Fuso horário e caminho do autor** | P0-11 (horários de evento, atividade e janela de inscrição no fuso do evento, edição devolvendo o mesmo valor, catraca com `TZ=UTC`, decisão sobre os dados já gravados), P0-14 (hidratação na tela de certificados), P0-12 (chamada científica sem trilha: bloqueio na prontidão e na publicação, template cria trilha), P0-13 (credenciamento fora da janela do evento) | **Vem antes de tudo**: o P0-11 corrompe dado a cada evento criado em produção, e cada dia de atraso aumenta a migração. Os outros três prendem alguém (autor, organizador) ou sujam a frequência do piloto |
| 1 ✅ F182 (a instituição na F183, "Minhas inscrições" na F184) | **Coerência da vitrine e do celular** | P0-3, P0-4 (página do evento se contradiz, FAQ), P0-5 (credenciamento e crachás no celular, inclusive o campo do código espremido a 800 px), P0-6 (descrição da atividade), prévia e página crua da instituição (itens 1 e 2 acima), "Minhas inscrições" contando a palestra incluída | É o que o visitante e a portaria veem no primeiro dia; tudo é leitura de regra que já existe |
| 2 ✅ F182 | **Privacidade e revisão cega** | P0-7 (nome do arquivo ao revisor), P0-8 ("Quem organiza" opt-in) | Promessas que o produto faz e não cumpre; pequenas, mas não podem ir ao piloto |
| 3 ✅ F184 + F185 | **Entradas por perfil** | Modo do menu nasce do papel (equipe, comitê); convidado com caminho para aceitar; suspenso com mensagem verdadeira; boas-vindas após aceite; portal do palestrante no topo do menu; patrocinador vê o evento sem QR | Cada perfil do piloto entra pela porta certa; hoje três deles entram por uma porta errada |
| 4 ◐ F182 + F183 (falta apagar o lixo) | **Ambiente do piloto** (sem código de produto, ou quase) | P0-9, P0-10: limpar lixo de teste, E2E que não deixam instituições públicas, `lvh.me` fora da vitrine, página da UFBA publicada no seed, item "página em rascunho" na prontidão | Pode correr em paralelo às fases 1–3 |
| 5 ✅ F183 + F185 (o comitê) | **Organizador: menos painel** | Raiz do evento, novo evento (template primeiro, nasce rascunho, leva ao evento depois de criar), Dados, atividade em horas, Comunicação, comitê com um formulário de decisão e rótulos em português, guia com o momento "seu evento está no ar" | Maior ganho de uso diário, mas não bloqueia o piloto |
| 6 ✅ F184 | **Participante: o que vem agora** | Painel com o próximo compromisso, certificado pronto (formulário de emissão só com os tipos possíveis), "Eventos" sem sair da conta, pesquisa só para inscritos, link para os minicursos na confirmação, consentimento pedido uma vez | Idem |
| 7 ⏳ | **Texto do certificado** | Título do trabalho e coautores no certificado de autoria; intervalo de datas ("de 18 a 19 de dezembro de 2026"); certificado de evento futuro não fala no passado | Pequena, mas o documento é o que sobrevive ao evento; mexe na versão do snapshot (invariante 7), por isso fase própria |

**Minha recomendação:** fase 0 **já**, e fases 1 a 4 antes do piloto; 5 a 7 durante, com o que o
piloto mostrar.

## Próximos passos (depois da terceira passada, 07/12)

A F188 entregou as linhas C, D e E do plano abaixo numa fase só, a limpeza do S9 e a decisão do
patrocinador (linha A), o backup (metade da linha B) e a terceira passada (linha F, menos o e-mail
real). O que sobra antes do piloto:

| Ordem | O quê | Tipo |
|---|---|---|
| **1** | **Domínio verificado no Resend** — sem ele, convite, confirmação de vaga e certificado não chegam a ninguém além do dono da conta | Operação |
| **2** | E98: migrar ou não os horários gravados antes da F182; `locations:normalize -- --aplicar` no banco do piloto (F187) | Decisão |
| **3** | Com o e-mail no ar: uma jornada com e-mail real (convite → aceite → inscrição → certificado) | Verificação |

O plano anterior fica abaixo como registro.

## Próximos passos (depois da segunda passada, 07/12)

A F186 entregou a linha C do plano anterior; a F187 (cidade e estado pela lista do IBGE) entrou
no meio, a pedido. A segunda passada (linha F) foi feita agora, menos o tema claro e o e-mail real.
O que sobra, na ordem:

| Ordem | O quê | Itens | Tipo | Por que nesta ordem |
|---|---|---|---|---|
| **A** | **Decisões do humano** | (1) completar a limpeza do lixo de teste (S9: chamada "TESTE DE SUB", propostas, palestrante "Dono da Instituição", contas órfãs); (2) E98: migrar ou não os horários gravados antes da F182; (3) `SPONSOR` pode se inscrever no evento que patrocina?; (4) rodar `locations:normalize -- --aplicar` no banco do piloto (F187) | Decisão | Nenhuma exige código antes do sim |
| **B** | **Ambiente do piloto** (operação) | Contêiner de backup no ar (atrasado há 3 dias); **domínio verificado no Resend** — sem ele, convite, confirmação de vaga e certificado não chegam a ninguém | Operação | Sem e-mail entregue, metade das jornadas para no primeiro convite |
| **C** | **F188 — Larguras e a vitrine que não se contradiz** | S1, S6, S7 e as larguras antigas (Financeiro, Página da instituição, filtros do comitê a 800 px, "Só essenciais", botões de tema a 1024 px, "Buscar" do credenciamento); S2, S3, S8; **catraca** por script em 375, 800 e 1024 px nas telas autenticadas **e** públicas | Código | S1 é a primeira tela do visitante no celular; a catraca impede o próximo estouro |
| **D** | **F189 — Acabamento do painel** | S4, S5, S10, S11, S12, S13, S14, S15, S16, S18, S19, S20 | Código (pequeno) | Textos e regras que já existem; o piloto tropeça neles no primeiro uso |
| **E** | **F190 — Texto do certificado** | Título do trabalho e coautores no certificado de autoria; "de 18 a 19 de dezembro de 2026"; certificado de evento futuro não fala no passado. Versão nova do snapshot (invariante 7) | Código | **Antes do piloto** se ele vai emitir certificados |
| **F** | **Terceira passada, curta** | Tema claro a olho (superadmin e editores longos), lista de espera e confirmação de vaga com prazo, cancelamento, certificado de **participação** com presença real e e-mail real entregue (depois de B) | Verificação | O que esta passada não cobriu |

Sugestões menores para depois do piloto: S17 (fuso pelo estado) e S21 (troca de contexto pelo link).

**Minha recomendação:** A agora; B em paralelo; **C, D e E antes do piloto**, nesta ordem; F como
portão final.

## Limites desta análise

- ~~Não testei fluxos que escrevem de ponta a ponta.~~ Percorridos em 06/12 (ver "Fluxos que
  escrevem"). Ficaram de fora: lista de espera e confirmação de vaga com prazo, cancelamento,
  emissão do certificado de **participação** (o participante de teste tem 0 min de presença) e
  o envio real de e-mail (o driver de desenvolvimento só grava).
- ~~Patrocinador, convidado, suspenso e multi-institucional não foram percorridos.~~ Percorridos em
  06/12, depois da correção do `db:seed:dev`. A inscrição do suspenso e do patrocinador não pôde ser
  vista: o Congresso já está com as inscrições encerradas pela rotina da F181.
- ~~O tema claro foi visto só na página do evento.~~ Revisto em 06/12 nas telas principais (ver
  "Tema claro"); o superadmin e as telas de edição longas (página, certificado, comunicação) não
  foram abertas no claro.
