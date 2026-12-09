---
slug: emitir-certificados
titulo: Emitir os certificados do evento
resumo: Definir a regra de presença, simular quem recebe e disparar a emissão em lote.
perfis: [organizador]
trilha: 10
permissoes: [certificate:issue]
abrir: /t/{tenant}/administracao/eventos
telas: [/t/*/administracao/eventos/*/certificados, /t/*/administracao/certificados]
palavras: [certificado, emitir, lote, presença mínima, carga horária, simular, elegíveis, revogar, reemitir, pdf]
relacionados: [modelos-de-certificado, certificados-e-validacao, balcao-de-credenciamento, participantes-do-evento]
publico: nao
atualizado: 2026-12-09
---

## O que você vai conseguir

Entregar o certificado a todo mundo que tem direito, de uma vez, sabendo antes quem recebe e quem fica de fora.

## Passo a passo

1. No painel do evento, abra **Certificados**. A tela segue três etapas.
   ![Certificados do evento: aparência, regras de presença e emissão](captura:certificados-evento)
2. **Aparência do certificado**: confira qual modelo vale para cada tipo de certificado (veja o guia de modelos).
3. **Regras de presença**: defina o **percentual mínimo** da carga (50 a 100 %), o **piso em minutos** e se o critério é a frequência ou todos os inscritos confirmados.
4. **Simular e emitir**: confira **Pessoas no escopo**, **Elegíveis**, **Descartadas** e **Certificados a emitir**.
5. Clique em **Disparar emissão em lote**.

## O que acontece depois

Os PDFs são gerados em fila e cada pessoa recebe o aviso por e-mail e no sino. Repetir a emissão não duplica: quem já tem o certificado não ganha outro. **Administração → Certificados** mostra o inventário paginado, as falhas, o reprocessamento e a revogação.

## Problemas comuns

- **Alguém ficou de fora**: a presença registrada não atingiu a regra. Confira a frequência em [Participantes do evento](artigo:participantes-do-evento) ou em **Inscritos** da atividade e, quando houver justificativa válida, use **Liberar certificado (exceção)** no menu da linha (ação registrada na auditoria).
- **Mudei a regra e o certificado antigo não mudou**: cada certificado guarda a regra do dia em que nasceu.
- **Preciso cancelar um certificado**: use **Revogar** com o motivo. A validação pública passa a mostrar "Revogado".
