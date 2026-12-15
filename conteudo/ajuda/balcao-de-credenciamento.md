---
slug: balcao-de-credenciamento
titulo: Registrar presença no balcão
resumo: Ler o crachá para registrar a chegada ao evento ou a frequência numa atividade — com câmera, leitor ou pelo nome — e deixar o participante se credenciar sozinho pelo QR do cartaz ou do telão.
perfis: [equipe]
trilha: 1
permissoes: [registration:checkin]
abrir: /t/{tenant}/credenciamento
telas: [/t/*/credenciamento, /t/*/credenciamento/telao/*]
palavras: [credenciamento, balcão, check-in, presença, portaria, leitor, câmera, qr code, frequência, entrada, saída, offline, falhas, reenviar, autocredenciamento, autocheck-in, cartaz, telão, pin, gps]
relacionados: [crachas-emitir-e-imprimir, emitir-certificados, cracha-e-agenda]
publico: nao
atualizado: 2026-12-15
---

## O que você vai conseguir

Registrar quem chegou e quem está em cada atividade — é essa presença que vale para o certificado.

## Passo a passo

1. Abra **Credenciamento** e escolha o **Evento**.
   ![O balcão: onde a leitura vale, o código e a busca pelo nome](captura:balcao)
2. Em **Configurar balcão**, escolha onde a leitura vale: a **portaria do evento** (registra a chegada) ou uma **atividade** (registra a frequência).
3. Leia o crachá: com o **leitor USB**, digitando o **Código do crachá** e clicando em **Registrar**, ou em **Ler pela câmera**.
4. Sem crachá à mão? Em **Busque pelo nome**, encontre a pessoa e clique em **Credenciar**.
5. Na atividade, a primeira leitura é a entrada e a seguinte é a saída: os minutos entre as duas viram a frequência.
6. Para o participante se credenciar sozinho, abra a aba **Autocredenciamento & Cartazes** (ou **Configurar QR Codes e cartazes →**). Em **Check-in autônomo e cartazes por QR Code**, ligue **Permitir autoatendimento por QR Code** e ajuste as travas — localização (GPS), chegada prévia na portaria, anti-ubiquidade entre salas — em **Salvar política antifraude**.
   ![A aba de autocredenciamento: política antifraude e pontos com QR](captura:autocredenciamento)
7. Em cada ponto (a portaria ou uma atividade), clique em **Gerar QR Code**. Depois escolha como mostrar: **Cartaz PDF** (ou **Cartaz com PIN**) para imprimir e fixar, ou **Modo telão** para projetar na sala — com **Ativar código dinâmico (60s)**, o código muda a cada minuto e uma foto do cartaz não serve fora da sala.
8. O participante lê o QR com a câmera do celular, entra na conta e toca em **Confirmar minha presença (Entrada)** — e depois em **Registrar minha saída**. Se o ponto pede PIN, ele digita o código da sala mostrado no telão.

> **Dica:** o balcão continua funcionando com a internet instável — as leituras ficam guardadas no aparelho e são enviadas quando a conexão volta. O topo mostra **Offline**, **Sincronizando** ou **Online** e quantas leituras estão pendentes.

## O que acontece depois

A presença aparece na lista da atividade e nas inscrições da pessoa, e conta para o certificado e para as missões.

## Problemas comuns

- **"Fora da inscrição"**: a pessoa não está inscrita naquela atividade. A presença é registrada, com o aviso.
- **A portaria ainda não abre**: a leitura do evento só vale a partir da véspera.
- **Leu duas vezes sem querer**: a segunda leitura numa atividade registra a saída; leia de novo para uma nova entrada.
- **Apareceu "N falhas" no topo**: a conexão voltou, mas o servidor recusou essas leituras ao recebê-las. Clique em **Reenviar falhas**; se continuarem, confira a pessoa pela busca e credencie pelo nome.
- **O cartaz impresso parou de funcionar**: alguém usou **Regenerar QR** ou pausou o ponto. Regenerar revoga o código antigo na hora — imprima o cartaz de novo.
- **O participante não consegue se credenciar pelo QR**: confira se o ponto está **Ativo**, se ele está inscrito (ou se o ponto aceita sem inscrição prévia) e, com GPS exigido, se liberou a localização no navegador.
