---
slug: demandas-da-equipe
titulo: Organizar o trabalho da equipe no quadro de demandas
resumo: Um quadro por evento com o que a equipe precisa fazer, quem está com cada frente, os prazos e o que está atrasado.
perfis: [organizador, equipe]
trilha: 14
permissoes: [demand:read, demand:manage]
abrir: /t/{tenant}/administracao/eventos
telas: [/t/*/administracao/eventos/*/demandas, /t/*/administracao/eventos/*/demandas/*]
palavras: [demandas, tarefas, kanban, gantt, calendário, prazo, atrasada, responsável, equipe, comentário, menção, quadro]
relacionados: [painel-do-evento, equipe-e-papeis]
publico: nao
atualizado: 2026-12-08
---

## O que você vai conseguir

Tirar o trabalho da organização da planilha e do grupo de mensagens: cada tarefa vira um cartão com responsável, prazo e conversa, e o quadro mostra o que está atrasado.

## Passo a passo

1. No painel do evento, abra **Demandas da equipe**. O topo mostra quantas estão **Em aberto**, **Atrasadas**, **Vencem hoje** e **Concluídas**, e como cada equipe está.
   ![O quadro de demandas, com o resumo no topo e as colunas](captura:demandas)
2. Para criar, abra **Nova demanda**, preencha **Título**, **Prioridade**, **Prazo (fim do dia, no fuso do evento)**, a **Equipe** e os **Responsáveis**, e clique em **Criar demanda**.
3. Para mudar a situação, arraste o cartão para outra coluna ou escolha a coluna no cartão e clique em **Mover**. Com o cartão focado, **Alt + ↑/↓** muda a ordem dentro da coluna.
4. Clique no título para abrir o cartão: ali você troca os responsáveis (**Salvar responsáveis**), edita a demanda e escreve **comentários**. Em **Avisar quem**, a pessoa marcada recebe e-mail e mensagem na caixa de entrada.
   ![O cartão da demanda, com responsáveis, comentários e histórico](captura:demanda-cartao)
5. Use os filtros (**Responsável**, **Equipe**, **Situação**) e as visões **Kanban**, **Gantt** e **Calendário** para ver o mesmo trabalho de outro jeito.
6. Em **Colunas do quadro**, renomeie, crie ou reordene colunas e marque qual delas **conclui a demanda**.

## O que acontece depois

Tudo o que acontece no cartão entra no **Histórico**, com quem fez e quando. Os responsáveis recebem aviso quando o prazo se aproxima e quando a demanda atrasa — no 1º e no 7º dia de atraso, e só.

## Problemas comuns

- **A pessoa não aparece para ser responsável**: só quem é da equipe ativa da instituição pode receber demandas. Convide-a em [Equipe e papéis](artigo:equipe-e-papeis).
- **Sou líder de equipe e não consigo atribuir a qualquer pessoa**: sem permissão de coordenação, o líder distribui só dentro da equipe que lidera.
- **"Vence hoje" não está como atrasada**: o prazo vale até o fim do dia, no fuso do evento. Só no dia seguinte ela passa a atrasada.
- **Renomeei "Concluído" e perdi as concluídas**: não perde. O que conclui a demanda é a marca **conclui a demanda** na coluna, não o nome.
