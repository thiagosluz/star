---
slug: financas-e-fomento
titulo: Controlar as finanças e a prestação de contas do evento
resumo: Fontes de recurso (editais, fundação, instituição e patrocínio), entradas e saídas por rubrica, e os arquivos para a prestação de contas.
perfis: [organizador, administracao]
trilha: 17
permissoes: [sponsor:manage]
abrir: /t/{tenant}/administracao/eventos
telas: [/t/*/administracao/eventos/*/financeiro, /t/*/administracao/eventos/*/financeiro/fontes/nova, /t/*/administracao/eventos/*/financeiro/fontes/*/editar, /t/*/administracao/eventos/*/financeiro/lancamentos/novo, /t/*/administracao/eventos/*/financeiro/lancamentos/*/editar]
palavras: [financeiro, finanças, fomento, edital, fundação, rubrica, lançamento, entrada, saída, despesa, receita, prestação de contas, nota fiscal, empenho, csv, orçamento]
relacionados: [patrocinadores-e-cotas, painel-do-evento]
publico: nao
atualizado: 2026-12-08
---

## O que você vai conseguir

Saber quanto entrou, quanto saiu e de qual fonte, com cada despesa na rubrica que o edital permite — e gerar a prestação de contas sem planilha paralela.

## Passo a passo

1. No painel do evento, abra **Finanças e fomento**. O topo mostra o **Teto aprovado**, as **Entradas recebidas**, as **Saídas pagas** e o **Saldo líquido em caixa**.
   ![As finanças do evento: totais, alertas de conformidade e execução por fonte](captura:financeiro)
2. Cadastre cada fonte em **Nova fonte**: a **Natureza da fonte** (edital, fundação, recursos próprios…), o **Nome da fonte / edital**, o **Nº do processo**, o **Valor aprovado / contratado (R$)** e as rubricas que ela aceita. Clique em **Cadastrar fonte**.
3. Registre cada movimento em **Novo lançamento**: o **Tipo de lançamento** (entrada ou saída), a **Rubrica / Categoria**, o **Valor (R$)**, a **Situação** (previsto, empenhado, realizado ou cancelado), a **Fonte pagadora / edital** e o **Nº NF / Nota de Empenho / Recibo**. Clique em **Registrar lançamento**.
   ![O lançamento financeiro, com rubrica, situação e fonte pagadora](captura:lancamento-novo)
4. Confira os alertas de conformidade logo abaixo dos totais e use **Revisar →** para abrir os lançamentos que precisam de ajuste.
5. Para prestar contas, use **Exportar lançamentos (CSV)** ou **Demonstrativo por fonte (CSV)**.

## O que acontece depois

Os contratos cadastrados em **Patrocinadores** viram fonte quando você usa **Importar contratos de patrocínio**, na aba **Fontes e editais**. As abas **Livro-razão** e **Fontes e editais** mostram tudo o que foi lançado, e os gráficos mostram a execução por fonte e as saídas por rubrica.

## Problemas comuns

- **Alerta de lançamento sem Nº NF/OB**: o item foi marcado como pago ou recebido sem o número do documento. Edite o lançamento e informe-o.
- **O CSV abre desconfigurado no Excel**: os arquivos usam UTF-8 com ponto e vírgula. Abra pelo assistente de importação, se o duplo clique não acertar as colunas.
- **A saída aparece sem fonte**: escolha a **Fonte pagadora / edital** no lançamento; sem ela, a despesa não entra na execução de nenhuma fonte.
