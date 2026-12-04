# Limitações conhecidas

<!-- Movido do README.md na FASE 175, como estava (o README passou de 219 KB para menos de
40 KB). O histórico de cada fase continua em docs/fase-NN-*.md. -->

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
O levantamento atualizado está em [`docs/dividas-tecnicas.md`](dividas-tecnicas.md).
