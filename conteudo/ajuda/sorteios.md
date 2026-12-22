---
slug: sorteios
titulo: Fazer sorteios entre quem compareceu
resumo: Só concorre quem tem presença registrada. A apuração é auditável, pode ir para o telão e o resultado não muda depois de apurado.
perfis: [engajamento]
trilha: 4
permissoes: [event:manage]
abrir: /t/{tenant}/administracao/eventos
telas: [/t/*/administracao/eventos/*/sorteios]
palavras: [sorteio, brinde, prêmio, telão, palco, vencedor, suplente, apuração, auditoria, elegíveis, presença, confirmar, rodada, ausente, não está presente, sortear outra pessoa]
relacionados: [balcao-de-credenciamento, patrocinadores-e-cotas]
publico: nao
atualizado: 2026-12-21
---

## O que você vai conseguir

Sortear brindes de forma justa e conferível: concorre quem esteve presente, o público acompanha no telão e qualquer pessoa pode conferir a apuração.

## Passo a passo

1. No painel do evento, abra **Sorteios**. Os sorteios já criados aparecem em **Sorteios do evento**, cada um num cartão com o resultado, as rodadas e o telão.
   ![A tela de sorteios: o novo sorteio recolhido e o cartão de cada sorteio](captura:sorteios)
2. Abra **Novo sorteio** (ele já vem aberto quando o evento ainda não tem sorteio). Dê o **Título do sorteio** e escolha **Quem concorre**: todo o evento, um dia ou uma atividade. Se quiser, defina o **Mínimo de minutos de presença**.
3. Logo abaixo, a contagem ao vivo mostra quantas pessoas concorrem agora. Defina **Quantos vencedores** e **Quantos suplentes** (já vêm dois, para o caso de alguém não estar na sala): se faltar gente, a contagem avisa. Descreva o prêmio e o **Patrocinador do prêmio**, se houver.
4. Clique em **Conferir elegíveis** para ver a lista de quem concorre e de quem ficou de fora, com o motivo.
5. Em **Como vai anunciar o resultado?**, escolha:
   - **No telão, ao vivo**: o botão **Criar para o palco** cria o sorteio e deixa a rodada aguardando; o telão mostra a contagem até você apurar no cartão do sorteio.
   - **Aqui, agora**: o botão **Sortear agora** mostra o resumo do que vai acontecer; o sorteio só é feito quando você clica em **Confirmar e sortear**.
6. No cartão do sorteio, abra **Telão e auditoria**: use **Ligar o telão** quando for a hora, **Abrir o telão** para projetar (ou leia o QR) e **Abrir a auditoria** para passar o endereço a quem quiser conferir as contas.

## Se o sorteado não estiver presente

1. No cartão do sorteio, clique em **Não está presente** ao lado do nome.
2. Com suplente, o próximo da lista assume o prêmio na hora, e o telão mostra a troca sem rodar de novo.
3. Sem suplente, aparece **Sortear outra pessoa**: o prêmio e o patrocinador são os mesmos, e você só confirma. Quem já saiu neste sorteio não concorre.
4. Se a pessoa aparecer, clique em **Apareceu** e o prêmio volta para ela. Isso só vale enquanto o prêmio não foi entregue a outra pessoa nem sorteado de novo.

A ordem sorteada e o hash não mudam: a página do evento e a auditoria mostram quem estava ausente e quem assumiu. A carta de sorteado acompanha o prêmio, e o ausente continua concorrendo nos outros sorteios do evento.

## O que acontece depois

O resultado fica no cartão do sorteio. Use **Publicar resultado** para mostrá-lo na página do evento (o nome sai abreviado, como "Ana S.", salvo para quem tem perfil público) e **Registrar entrega** quando o prêmio for entregue. Para um prêmio extra, abra **Preparar outra rodada**. O compromisso da semente e o hash ficam em **Detalhes técnicos da apuração**, e o fim da página explica **Como qualquer pessoa confere um sorteio**.

## Problemas comuns

- **Ninguém é elegível**: o sorteio só conta presença registrada no credenciamento. Confira o balcão em [Balcão de credenciamento](artigo:balcao-de-credenciamento) e o mínimo de minutos.
- **Cliquei em Sortear agora por engano**: nada foi sorteado ainda. Clique em **Voltar** no resumo.
- **Quero refazer o sorteio**: depois de apurado, o resultado não muda. Se a pessoa sorteada não está na sala, use **Não está presente**. Para um novo prêmio, use **Preparar outra rodada**.
- **A mesma pessoa ganhou de novo**: deixe **Permitir quem já ganhou neste evento** desmarcado; assim quem já venceu não concorre.
- **Não consigo marcar a ausência**: o prêmio já foi registrado como entregue. Use **Desfazer entrega** primeiro.
- **O telão mostra só um aviso**: o telão está desligado. Clique em **Ligar o telão**.
