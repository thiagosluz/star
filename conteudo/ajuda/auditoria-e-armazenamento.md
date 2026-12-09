---
slug: auditoria-e-armazenamento
titulo: Auditoria, armazenamento e a página da instituição
resumo: Quem fez o quê e quando, quanto espaço a instituição usa e a página pública da instituição.
perfis: [administracao]
trilha: 2
permissoes: [tenant:audit:read, page:manage]
abrir: /t/{tenant}/administracao
telas: [/t/*/administracao, /t/*/administracao/auditoria, /t/*/administracao/pagina]
palavras: [auditoria, trilha, lgpd, exportar, armazenamento, espaço, quota, plano, página da instituição, logs]
relacionados: [equipe-e-papeis, comunicacao-e-recados]
publico: nao
atualizado: 2026-12-09
---

## O que você vai conseguir

Responder a "quem mudou isso?" e manter a instituição dentro do plano.

## Passo a passo

1. Abra **Administração**. A tela mostra os números da instituição, o **Armazenamento** usado (submissões, mídia, certificados e materiais) e as áreas de gestão.
   ![Administração: números, armazenamento e áreas](captura:administracao)
2. Se aparecer **A página da sua instituição ainda não está no ar**, clique em **Montar a página** para criar a apresentação pública da instituição.
3. Abra **Auditoria** para a trilha completa.
   ![A trilha de auditoria, com filtros por ação e módulo](captura:auditoria)
4. Filtre por **Ação** (criação, alteração, exclusão, leitura, exportação, permissão), por **Módulo** e por período; **Exportar CSV** baixa o recorte.

## O que acontece depois

Leituras de ficha, liberações excepcionais de certificado e exportações em PDF ou CSV de dados pessoais também ficam registradas (LGPD). Quando o armazenamento chega ao teto do plano, só o envio de arquivo novo é bloqueado — certificados continuam sendo emitidos.

## Problemas comuns

- **O envio foi recusado por espaço**: a instituição atingiu o armazenamento do plano. Apague arquivos sem uso ou fale com a plataforma.
- **Não acho uma alteração antiga**: amplie o período do filtro; a trilha guarda tudo.
