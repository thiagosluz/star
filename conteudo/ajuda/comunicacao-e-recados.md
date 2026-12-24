---
slug: comunicacao-e-recados
titulo: Falar com os participantes e acompanhar os e-mails
resumo: O diretório de participantes, o recado para quem você selecionar e a caixa de saída com o que foi enviado.
perfis: [organizador, administracao]
trilha: 12
permissoes: [participant:read, communication:read, participant:message]
abrir: /t/{tenant}/participantes
telas: [/t/*/participantes, /t/*/participantes/*, /t/*/administracao/comunicacao, /t/*/panorama]
palavras: [participantes, recado, mensagem, e-mail, campanha, caixa de saída, exportar, csv, ficha, panorama, período, indicadores, comparecimento]
relacionados: [minhas-mensagens, auditoria-e-armazenamento, participantes-do-evento]
publico: nao
atualizado: 2026-12-24
---

## O que você vai conseguir

Avisar as pessoas certas e saber se a mensagem saiu.

## Passo a passo

1. Abra **Participantes** no menu. A lista reúne todo mundo que participou dos eventos da instituição, com presença, certificados e XP.
   ![O diretório de participantes, com filtros e Enviar recado](captura:participantes)
2. Filtre por **Evento**, **Só quem tem certificado** ou **Só quem já compareceu**, e marque as pessoas.
3. Clique em **Enviar recado**, escreva e envie. O recado chega por e-mail **e** na caixa de entrada da pessoa.
4. **Abrir ficha** mostra tudo sobre uma pessoa (a leitura fica registrada na auditoria).
5. Para ver a instituição inteira de uma vez, abra **Panorama**: escolha o **Período** (**Últimos 30 dias**, **Últimos 90 dias**, **Ano corrente**, **Todo o histórico** ou um intervalo seu) e veja inscrições, presenças, comparecimento, certificados e recados, com o **Detalhamento por evento** logo abaixo.
   ![O Panorama da instituição, com o filtro de período](captura:panorama)
6. Para acompanhar os envios, abra **Administração → Comunicação**: **Caixa de saída** lista cada e-mail com a situação; **Campanhas e segmentos** prepara envios maiores.
   ![A caixa de saída: enviadas, na fila e falhas](captura:comunicacao)

> **Dica:** este diretório reúne as pessoas de todos os eventos da instituição e o envio de recados. Para ver funil, ocupação, atividades opcionais, frequência, crachás e exportações (PDF ou CSV) de um único evento, abra [Participantes do evento](artigo:participantes-do-evento).

## O que acontece depois

Se o e-mail falhar, o recado continua na caixa de entrada da pessoa. As respostas chegam em **Conversas**.

## Problemas comuns

- **"Os e-mails não estão saindo"**: a entrega da plataforma está parada. O recado fica guardado; avise o suporte.
- **"Registrado, não enviado"**: a mensagem ficou guardada, mas não chegou a ninguém, porque a entrega está desligada.
- **"Conteúdo apagado em…"**: o texto de cada e-mail fica guardado por até 180 dias. Depois disso, a linha continua na lista, mas não dá mais para reenviar: envie um recado novo.
- **E-mail aparece mascarado na lista**: é de propósito. O endereço completo aparece só na ficha.
- **Não vejo Panorama no menu**: ele pede o acesso aos números da instituição (`tenant:analytics:read`), que nem todo papel da equipe tem.
- **Preciso da lista em planilha**: use **Exportar CSV**. O arquivo leva marca d'água e o download fica registrado.
