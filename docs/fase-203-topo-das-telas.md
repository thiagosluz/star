# FASE 203 — O topo de todas as telas

## 1. Sumário executivo

A FASE 78 deu às telas o mesmo componente de cabeçalho. O que entrava nele continuou livre: cada página escolhia nome,
ícone, cor e tamanho. Medimos 68 telas no navegador e o resultado explica a impressão de que "algumas soam diferentes".

| Entrega | Como ficou |
|---|---|
| Nome e ícone | Uma lista só, lida pelo menu, pelos cartões, pela trilha e pelo cabeçalho (`ADR-737`) |
| Tamanho e cor do ícone | 24 px na cor da marca, decididos pelo cabeçalho (`ADR-738`) |
| Botões do topo | Mesmo tamanho; à direita do tablet em diante, abaixo do texto no celular (`ADR-738`) |
| Distância até o conteúdo | 32 px em toda tela (`ADR-738`) |
| Trilha | Tela do menu não tem; tela interna tem sempre, completa (`ADR-739`) |
| Linha acima do título | O grupo do menu ou, dentro do evento, o nome do evento (`ADR-740`) |
| Descrição | Uma frase, até 120 caracteres, sobre o que se faz ali (`ADR-740`) |

### Números da fase

| Medida | Antes | Depois |
|---|---|---|
| Telas medidas sem ícone | 15 de 64 | **0** |
| Tamanhos de ícone × cores | 2 × 5 | **1 × 1** |
| Itens do menu com título diferente do menu | 11 | **0** |
| Itens do menu com ícone diferente do menu | 5 | **0** |
| Altura do título entre itens do menu | 2 (103 e 143 px) | **1** |
| Distância até o conteúdo | 20, 24 ou 32 px | **32 px** |
| Maior descrição escrita à mão | 276 caracteres | **até 120** |
| Testes Vitest | 6513 | **6525** |
| Testes E2E | 682 | **685** |
| Migrações | — | nenhuma |

---

## 2. O problema mais difícil: não deixar voltar

Corrigir 95 páginas é trabalho de uma vez. O problema é a 96ª. O cabeçalho aceitava um ícone pronto
(`<Trophy className="size-6 text-warning" />`), então toda tela nova era uma chance de divergir, e o teste que existia
conferia só se o componente estava lá.

A saída foi tirar a escolha da página. `tenantScreen('conquistas')` devolve nome, ícone, linha de cima e respiro; o
cabeçalho recebe o **componente** do ícone, e não o desenho pronto, então tamanho e cor não têm por onde entrar. A trava
lê as páginas e reprova quem escrever `icon=` ou `eyebrow=`. O navegador faz a outra metade: percorre **todos** os itens do
menu e compara o que foi clicado com o que abriu.

---

## 3. Decisões técnicas

- **O nome curto do menu venceu.** "Minhas conquistas", dentro do grupo "Minha participação", repetia o grupo.
- **"Gestão de eventos" tem trilha para uns e não para outros.** Para quem administra a instituição, ela fica dentro de
  Administração. Para quem trabalha num evento só, é item do menu. A tela pergunta a mesma coisa que o menu pergunta.
- **O respiro é do cabeçalho, não do `<main>`.** Era por depender do espaçamento de cada página que ele variava.
- **Conteúdo mantém a própria cor.** O troféu amarelo continua no cartão de nível; saiu do topo.
- **A barra do celular guarda a própria cópia dos ícones.** Importar a lista levaria ao navegador as áreas do evento e as
  permissões. Um teste compara as duas.
- **Descartado: encurtar a trilha do evento.** Tirar "Administração" economizaria espaço, mas a trilha deixaria de dizer
  onde a lista de eventos mora.
- **Fora de propósito:** as páginas públicas do evento, que têm o tema do organizador. **Minha conta** recebeu só a posição
  do botão, porque fica fora do menu da instituição.

---

## 4. ADRs

### ADR-737 — Uma lista única de telas

- **Contexto:** menu, cartões, trilha e cabeçalho tinham cada um a sua cópia do nome e do ícone.
- **Decisão:** `src/components/shell/screens.ts` guarda nome, ícone, grupo e endereço. Os nomes das áreas do evento
  continuam no domínio (`event-areas.ts`), e a lista dá o ícone delas.
- **Justificativa:** renomear passa a ser uma edição, e menu e tela não têm como discordar.
- **Consequências:** onze telas mudaram de título. "Chamadas de trabalhos" virou "Chamadas de propostas", que já era o nome
  dentro da tela. No Painel, os cartões seguem os mesmos nomes e ícones. Os rótulos dos grupos foram para `nav-groups.ts`.

### ADR-738 — O cabeçalho decide tamanho, cor e lugar

- **Contexto:** o botão mudava de lugar conforme o comprimento da descrição, e havia cinco desenhos de botão no topo.
- **Decisão:** o ícone entra como componente; as ações usam `buttonClasses` no tamanho pequeno e ficam à direita a partir de
  768 px; o cabeçalho traz 32 px de respiro.
- **Justificativa:** quem abre a mesma tela dez vezes por dia aprende o lugar do botão.
- **Consequências:** o elemento pronto continua aceito fora do painel, para a foto do perfil público e o sinal de
  verificado ou bloqueado.

### ADR-739 — Trilha só abaixo do menu

- **Contexto:** metade dos itens do menu tinha trilha, e o título pulava 40 px ao trocar de tela. Cinco trilhas estavam
  incompletas.
- **Decisão:** item do menu não tem trilha. Tela interna tem, montada por `tenantTrail`, `eventTrail` ou `platformTrail`.
- **Justificativa:** o menu já marca onde a pessoa está; a trilha serve a quem desceu um nível.
- **Consequências:** no celular, o item do menu perde o "Voltar para Painel". A barra de baixo e o menu fazem esse papel.

### ADR-740 — A linha de cima diz qual evento, e a descrição é uma frase

- **Contexto:** dentro do evento, a linha dizia "Operação" em 38 telas. Descrições iam de 21 a 276 caracteres.
- **Decisão:** dentro do evento, a linha é o nome dele. A descrição escrita à mão tem até 120 caracteres.
- **Justificativa:** quem cuida de três edições precisa saber em qual está antes de salvar.
- **Consequências:** a descrição que é situação ("3 cadastrados · 2 cotas") continua. O texto longo já existia no guia do
  "?"; a regra do acervo de mídia desceu para perto do envio.

---

## 5. Lições aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| Em "Editar página", os botões quebravam a linha para a esquerda | As ações vinham numa caixa própria dentro da caixa do cabeçalho | A caixa interna saiu de seis telas |
| "…não está no ar Enquanto você não publicar…" sem ponto | Dois textos colados na mesma linha, anterior à fase | Ponto entre a situação e a explicação |
| O teste novo acusou o "?" como item sem nome | A busca pegava todo link da lateral | A busca ficou só na navegação |
| A trava reprovou 37 telas corretas | Ela contava o ícone de dentro dos botões | Só os atributos do próprio cabeçalho contam |
| Cartões "Minhas inscrições" e "Credenciamento" do Painel com ícone diferente do menu | O Painel tinha a própria tabela de ícones | Passou a ler a lista |
| O E2E `f112` acusou que a volta ao comitê perdia o evento | Menu e trilha agora têm o mesmo nome, e o teste pegava o primeiro | O teste procura dentro da trilha; a tela estava certa |

---

## 6. Evidência de verificação

Saída real, em 23/12/2026. O E2E rodou contra a imagem com o código final.

```text
npm run lint                   exit 0
npm run typecheck (os dois)    exit 0
npm test (em duas partes)      unit + componentes: 334 arquivos, 4840 passed · integration: 153 arquivos, 1685 passed
                               total: 487 arquivos, 6525 passed (6525)
build da imagem                Compiled successfully in 25.2s
npm run db:verify              exit 0
npm run db:verify:isolation    exit 0
npm run db:partitions          exit 0
npm run test:e2e (3 workers)   685 passed (10.7m)
```

As primeiras rodadas completas reprovaram por texto e foto antigos: 17 no E2E (16 do comparador de fotos e o `f112`) e 3
no Vitest. As fotos de referência foram refeitas depois de comparar o antes e o depois.

---

## 7. Comandos operacionais

```bash
npx vitest run tests/unit/f203-topo-das-telas.test.ts tests/unit/f78-topo-unico.test.ts   # lista, trilha e trava
npx playwright test tests/e2e/f203-topo-das-telas.spec.ts                                 # o menu inteiro, medido
```

Tela nova: acrescente a chave em `src/components/shell/screens.ts` e use
`<PageHeader {...tenantScreen('chave')} description="…" />`. Dentro do evento, `eventScreen('area', event.title)`.

---

## 8. Dívidas técnicas e pontos de atenção

- **Nenhuma dívida declarada ou quitada.**
- **A trava mede o texto escrito na página.** Descrição que vem do banco, como o resumo de um guia, não tem limite.
- **Em telas com quatro botões, eles ocupam duas linhas** até perto de 1.300 px de largura.

---

## 9. Checklist de aceite

- [x] Ícone em toda tela, igual ao do menu, num tamanho e numa cor
- [x] Nome da tela igual ao do menu
- [x] Trilha só abaixo do menu, sempre completa
- [x] Nome do evento acima do título dentro do evento
- [x] Descrição em uma frase, sem repetir a instituição ou o evento
- [x] Botões à direita no computador e abaixo do texto no celular, com um destaque no máximo
- [x] 32 px até o conteúdo
- [x] Trava que reprova a tela fora do padrão
- [x] Guias e capturas da ajuda atualizados
