---
slug: api-do-evento
titulo: Ligar a API do evento para um site externo
resumo: Uma API somente leitura, por evento, protegida por chave, que entrega a um site externo o que já está publicado.
perfis: [organizador]
trilha: 19
permissoes: [event:update]
abrir: /t/{tenant}/administracao/eventos
telas: [/t/*/administracao/eventos/*/api]
palavras: [api, integração, site externo, chave, token, json, programação, desenvolvedor, rest]
relacionados: [pagina-publica, programacao-e-salas]
publico: nao
atualizado: 2026-12-08
---

## O que você vai conseguir

Deixar que o site do seu evento (feito fora do sistema) mostre a programação, os palestrantes, os patrocinadores e as chamadas sempre atualizados, sem copiar nada à mão.

## Passo a passo

1. No painel do evento, abra **API do evento**.
   ![A API do evento: a chave, as seções expostas e os recursos](captura:api-evento)
2. Em **A chave**, clique em **Gerar chave**. Copie a chave na hora e entregue a quem vai construir o site: ela não volta a aparecer sozinha.
3. Em **O que a API expõe**, ligue só as seções que o site precisa: **Palestrantes**, **Patrocinadores** e **Chamadas de propostas** nascem desligadas. O evento e a programação respondem sempre.
4. Em **Os recursos**, confira o endereço de cada recurso e a prévia da resposta de hoje. Em **Documentação** estão os campos de cada um.

## O que acontece depois

O site externo lê os dados com a chave no cabeçalho `Authorization`. A API mostra o mesmo que a página pública: o que não está publicado não aparece.

## Problemas comuns

- **A API responde 401**: falta a chave, ou ela foi revogada. Gere outra e atualize o site.
- **Uma seção responde 404**: ela está desligada em **O que a API expõe**.
- **A chave vazou**: use **Revogar chave**; a próxima requisição com ela já recebe 401. Depois, gere outra.
- **Perdi a chave**: use **Mostrar chave** para vê-la de novo.
