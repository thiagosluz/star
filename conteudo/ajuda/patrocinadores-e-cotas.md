---
slug: patrocinadores-e-cotas
titulo: Cadastrar patrocinadores, cotas e estandes
resumo: As cotas definem a ordem e o destaque na página; os patrocinadores entram numa cota; o estande ganha QR e o patrocinador recebe acesso aos contatos.
perfis: [organizador]
trilha: 15
permissoes: [sponsor:manage]
abrir: /t/{tenant}/administracao/eventos
telas: [/t/*/administracao/eventos/*/patrocinadores, /t/*/administracao/eventos/*/patrocinadores/novo, /t/*/administracao/eventos/*/patrocinadores/*/editar, /t/*/administracao/eventos/*/patrocinadores/cotas/nova, /t/*/administracao/eventos/*/patrocinadores/cotas/*/editar]
palavras: [patrocínio, patrocinador, cota, ouro, prata, logo, estande, qr, leads, contatos, lgpd, contrato, apoio]
relacionados: [midia-kit-de-patrocinio, financas-e-fomento, area-do-patrocinador, pagina-publica]
publico: nao
atualizado: 2026-12-08
---

## O que você vai conseguir

Mostrar as marcas parceiras na página do evento, na ordem e no tamanho que cada cota comprou, e dar ao patrocinador um QR de estande com os contatos de quem autorizou.

## Passo a passo

1. No painel do evento, abra **Patrocinadores**. O topo resume as marcas, a **Receita contratada**, a ocupação das cotas e os contatos dos estandes.
   ![A tela de patrocinadores, com o resumo e as três abas](captura:patrocinadores)
2. Comece pelas cotas: clique em **Nova cota**, escolha a **Categoria**, o **Nome da cota**, a **Ordem de exibição** (menor aparece primeiro), o **Limite de patrocinadores**, o **Valor comercial**, a **cor** e o **Tamanho da logo**, liste os **Benefícios** (um por linha) e clique em **Criar cota**.
   ![O cadastro da cota: ordem, limite, valor, cor e tamanho da logo](captura:cota-nova)
3. Clique em **Novo patrocinador**, preencha **Nome**, **Site**, a **Cota**, o **Valor do contrato (R$)** e as datas do contrato, e clique em **Cadastrar patrocinador**. Para repetir uma marca de outra edição, use **Copiar de outro evento**.
4. Na lista, envie o **Logotipo do patrocinador** (recomendado 600 × 300 px). Use **Ocultar** para tirar a marca da página sem apagar o cadastro.
5. Na aba **Estandes, QRs e leads**, abra o patrocinador e use **Criar QR do estande** (com o XP e a carta da visita, se quiser) e **Dar acesso ao patrocinador** com o e-mail de quem vai acompanhar os contatos.

## O que acontece depois

As marcas visíveis aparecem na página pública, ordenadas pela cota. Para levar os contratos às finanças, use **Importar contratos de patrocínio** em [Finanças e fomento](artigo:financas-e-fomento). Quem recebeu acesso acompanha o estande na [Área do patrocinador](artigo:area-do-patrocinador).

## Problemas comuns

- **A cota não aparece para escolher**: ela pode estar cheia. O **Limite de patrocinadores** conta as vagas; 0 é ilimitado.
- **O logotipo SVG foi recusado**: SVG não é aceito, porque pode conter script. Envie PNG, JPEG, WebP ou AVIF até 1 MB.
- **O patrocinador não vê os contatos**: o contato só existe quando o participante autoriza na leitura do QR, e fica visível pelo prazo de **Autorização (dias)**.
