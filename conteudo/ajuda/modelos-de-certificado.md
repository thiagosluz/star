---
slug: modelos-de-certificado
titulo: Desenhar o modelo do certificado
resumo: Arte de fundo da instituição, textos montados com variáveis e a regra de qual modelo vale para cada evento.
perfis: [organizador]
trilha: 11
permissoes: [event:manage]
abrir: /t/{tenant}/administracao/certificados/modelos
telas: [/t/*/administracao/certificados/modelos, /t/*/administracao/certificados/modelos/novo, /t/*/administracao/certificados/modelos/*/editar, /t/*/administracao/eventos/*/certificados/modelos, /t/*/administracao/eventos/*/certificados/modelos/novo, /t/*/administracao/eventos/*/certificados/modelos/*/editar]
palavras: [modelo, layout, arte de fundo, variáveis, editor visual, assinatura, logotipo, milímetros, prévia]
relacionados: [emitir-certificados]
publico: nao
atualizado: 2026-12-22
---

## O que você vai conseguir

Um certificado com a identidade da instituição, sem depender de ninguém para editar o desenho.

## Passo a passo

1. Abra **Administração → Certificados → Modelos padrão** (vale para todos os eventos) ou, dentro do evento, **Certificados → Editar os modelos deste evento**.
   ![Os modelos prontos para começar](captura:modelos-certificado)
2. Em **Começar de um modelo pronto**, escolha um desenho (Clássico institucional, Faixa lateral, Minimalista…) e clique em **Criar a partir deste modelo**.
3. No editor, envie a **arte de fundo** (PNG, WebP ou JPEG em RGB, até 20 MB) e posicione cada caixa. As setas do teclado movem 1 mm; com **Shift**, 10 mm.
4. Monte o texto com as **variáveis** (nome, evento, carga, período) — elas viram os dados de cada pessoa na emissão.
5. Confira a **prévia** e salve.

## O que acontece depois

Vale o modelo **mais específico**: evento + tipo, evento, instituição + tipo, instituição. Sem nenhum, sai o desenho padrão do sistema. O desenho fica congelado em cada certificado emitido.

## Problemas comuns

- **A arte foi recusada**: imagem CMYK ou progressiva não entra; exporte em RGB comum. Acima de 20 MB, reduza o arquivo.
- **Editei o modelo e os certificados antigos não mudaram**: é de propósito — documento emitido não muda.
