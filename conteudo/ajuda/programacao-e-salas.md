---
slug: programacao-e-salas
titulo: Montar a programação e as salas
resumo: Cadastrar salas, criar atividades com horário, vagas e carga horária, e decidir quem precisa de inscrição própria.
perfis: [organizador]
trilha: 4
permissoes: [event:update, activity:create]
abrir: /t/{tenant}/administracao/eventos
telas: [/t/*/administracao/eventos/*/programacao, /t/*/administracao/eventos/*/programacao/nova, /t/*/administracao/eventos/*/salas, /t/*/administracao/eventos/*/programacao/*/inscritos]
palavras: [atividade, palestra, minicurso, oficina, mesa-redonda, sala, horário, vagas, lista de espera, carga horária, grade, inscritos]
relacionados: [dados-do-evento, confirmacoes-de-vaga, emitir-certificados, participantes-do-evento]
publico: nao
atualizado: 2026-12-09
---

## O que você vai conseguir

Ter a grade do evento pronta, com cada atividade no lugar e no horário certos.

## Passo a passo

1. No painel do evento, abra **Salas** e cadastre os espaços com a capacidade de cada um. A capacidade da sala vira o teto das vagas.
2. Abra **Programação** e clique em **Nova atividade** (1).
   ![A programação do evento, dividida por dia, com Nova atividade (1)](captura:programacao)
3. Em **O que é a atividade**, dê título, descrição, tipo (palestra, minicurso, oficina…), situação e sala.
   ![O cadastro da atividade](captura:atividade-nova)
4. Em **Horário, duração e vagas**, informe início e término. A **carga horária** é calculada pelo horário e vai no certificado.
5. Em **Inscrição e presença**, decida: **Exige inscrição individual** para minicursos e oficinas (com vagas e lista de espera); desmarcado, quem se inscreve no evento já participa.
6. Clique em **Criar atividade** — ou **Salvar e adicionar outra** para cadastrar a próxima em seguida.

## O que acontece depois

A atividade aparece na programação pública quando a situação é **Programada**. **Lotada**, **em andamento** e **concluída** são calculadas sozinhas pelas vagas e pelo horário. Em **Inscritos** você vê a lista e a presença de cada atividade, enquanto [Participantes do evento](artigo:participantes-do-evento) reúne todos os inscritos do evento, a frequência geral e a ocupação da grade.

## Problemas comuns

- **"Conflito de horário"**: a sala já tem outra atividade naquele horário.
- **A atividade não aparece para o público**: ela está em **Rascunho**. Troque para **Programada**.
- **Preciso cobrar uma taxa ou doação**: use **Confirmação de vaga → Exige confirmação** na própria atividade (veja o guia de confirmações).
