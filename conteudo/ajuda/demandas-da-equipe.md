---
slug: demandas-da-equipe
titulo: Organizar o trabalho da equipe no quadro de demandas
resumo: Um quadro por evento com o que a equipe precisa fazer, quem está com cada frente, os prazos e o que está atrasado.
perfis: [organizador, equipe]
trilha: 14
permissoes: [demand:read, demand:manage]
abrir: /t/{tenant}/administracao/eventos
telas: [/t/*/administracao/eventos/*/demandas, /t/*/administracao/eventos/*/demandas/colunas, /t/*/administracao/eventos/*/demandas/*]
palavras: [demandas, tarefas, kanban, gantt, calendário, prazo, atrasada, responsável, equipe, comentário, menção, quadro]
relacionados: [painel-do-evento, equipe-e-papeis]
publico: nao
atualizado: 2026-12-22
---

## O que você vai conseguir

Tirar o trabalho da organização da planilha e do grupo de mensagens: cada tarefa vira um cartão com responsável, prazo e conversa, e o quadro mostra o que está atrasado.

## Passo a passo

1. No painel do evento, abra **Demandas da equipe**. No topo, cada número é um atalho: **Em aberto**, **Atrasadas**, **Vencem hoje**, **Sem responsável** e **Minhas**. Clique para ver só aquelas demandas, e clique de novo para voltar a ver todas.
   ![O quadro de demandas, com os atalhos no topo e as colunas](captura:demandas)
2. Clique em **Nova demanda**, escreva **O que precisa ser feito**, escolha o **Prazo (até o fim do dia)**, marque os **Responsáveis** e clique em **Criar demanda**. Descrição, prioridade, equipe, coluna e início ficam em **Mais opções**.
3. Para mudar de coluna, arraste o cartão, ou abra **Mover** no próprio cartão. Com o cartão focado, **Alt + ↑/↓** muda a ordem dentro da coluna.
4. Clique no título para abrir a demanda. Em **Situação** você vê o prazo e os responsáveis e muda a **Coluna no quadro**. Em **Editar demanda** você altera tudo num formulário só, inclusive os responsáveis.
   ![A demanda aberta, com a situação, a edição e a conversa](captura:demanda-cartao)
5. Escreva **comentários** na demanda. Em **Avisar alguém**, a pessoa marcada recebe e-mail e mensagem na caixa de entrada.
6. Use a busca e os **Filtros** para achar uma demanda, e as visões **Kanban**, **Gantt** e **Calendário** para ver o mesmo trabalho de outro jeito. O Gantt e o calendário abrem em hoje e avisam se ficou alguma atrasada para trás.
7. Em **Configurar colunas**, renomeie, crie ou reordene as colunas e marque qual delas **conclui a demanda**.

## O que acontece depois

Tudo o que acontece no cartão entra no **Histórico**, com quem fez e quando. Os responsáveis recebem aviso quando o prazo se aproxima e quando a demanda atrasa — no 1º e no 7º dia de atraso, e só.

## Problemas comuns

- **A pessoa não aparece para ser responsável**: só quem é da equipe ativa da instituição pode receber demandas. Convide-a em [Equipe e papéis](artigo:equipe-e-papeis).
- **Sou líder de equipe e não consigo atribuir a qualquer pessoa**: sem permissão de coordenação, o líder distribui só dentro da equipe que lidera.
- **"Vence hoje" não está como atrasada**: o prazo vale até o fim do dia, no fuso do evento. Só no dia seguinte ela passa a atrasada.
- **Renomeei "Concluído" e perdi as concluídas**: não perde. O que conclui a demanda é a marca **conclui a demanda** na coluna, não o nome.
- **Não consigo excluir uma coluna**: ela ainda tem demandas. Mova-as para outra coluna e a exclusão aparece.
