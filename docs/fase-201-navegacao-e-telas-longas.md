# FASE 201 — Navegação e telas longas

## 1. Sumário executivo

A auditoria encontrou telas compridas demais, três jeitos de voltar na mesma tela, seis larguras diferentes e um
menu que cobria o formulário no celular. Esta fase encurta as telas e deixa uma regra para cada caso.

| Entrega | Como ficou |
|---|---|
| Minha conta | Quatro páginas: Perfil, Segurança, Avisos e Privacidade (`ADR-721`) |
| Voltar | A trilha no computador, um "← Voltar para…" no celular, e nenhum terceiro link (`ADR-722`) |
| Largura | Três com nome: leitura, formulário e tabela. Quatro telas de bancada são exceção declarada (`ADR-723`) |
| Editor da página | Um bloco aberto por vez; datas, busca e aparência recolhidas (`ADR-724`) |
| Menu do celular | Some ao digitar ou com alteração por salvar, e volta depois (`ADR-725`) |
| Capa do evento | O organizador escolhe o ponto de foco, e a home usa o mesmo cartão de Eventos (`ADR-726`) |
| Governança | "Ana recebeu o papel Administrador(a) em UFBA", com os iguais agrupados (`ADR-727`) |
| Botões | Uma ação principal por tela em Modelos, Patrocinadores, Dados e no editor (`ADR-728`) |
| Colunas do quadro | No celular, os botões ficam abaixo do nome e dizem qual coluna movem |

### Números da fase

| Medida (conta de demonstração) | Antes | Depois |
|---|---|---|
| Minha conta em 375 px | 10.017 px, 74 controles | Perfil: **1.876 px, 14 controles** |
| Editor da página em 375 px | 5.109 px, 104 controles | **3.504 px, 33 controles** |
| Botões principais no editor · Modelos · Patrocinadores | 3 · 5 · 5 | **1 · 0 · 1** |
| Início do título no celular | 94 a 154 px | **63 a 99 px** |
| Testes Vitest | 6460 | **6484** |
| Testes E2E | 671 | **678** |
| Migrações | — | **1** (`20261222180000_f201_foco_da_capa`) |

---

## 2. O problema mais difícil: o menu que volta debaixo do dedo

Esconder o menu enquanto a pessoa digita parece uma linha de CSS. O problema é a volta. Tocar em "Salvar" tira o
foco do campo **antes** de o toque terminar. Se o menu voltasse na hora, reapareceria debaixo do dedo, e o toque
cairia em "Comitê" em vez de "Salvar".

Por isso há duas condições e um atraso:

- some com o cursor num campo de texto **ou** com alteração por salvar, que o formulário já sabe informar;
- some na hora e volta com 300 ms de atraso;
- busca e filtro não contam, porque ali a pessoa está navegando.

Tudo é CSS. Nenhum formulário precisa saber que o menu existe, e um formulário novo já nasce com o comportamento.

---

## 3. Decisões técnicas

- **Páginas, e não abas no navegador.** Cada parte da conta tem endereço, funciona sem JavaScript e lê só o que
  mostra. Trocar o tema não consulta mais sessões e vínculos.
- **`<details name>` no editor.** O navegador já fecha um bloco quando outro abre. Não há código para manter.
- **Bloco recolhido abre sozinho se tiver campo inválido.** Sem isso, o envio pararia sem dizer onde.
- **O foco é um ponto da imagem, em porcentagem.** Cada tela corta com a sua proporção, sempre em volta dele. O
  padrão 50/50 é o corte que já existia, então nenhum evento mudou de aparência.
- **As réguas são os controles, e o clique na imagem é o atalho.** As réguas valem no teclado e no leitor de tela.
- **Descartado: cortar a imagem no servidor.** Exigiria um arquivo por proporção e um novo envio a cada ajuste.
- **Descartado: esconder o menu em toda tela com formulário.** Quem só está lendo ficaria sem navegação.

---

## 4. ADRs

### ADR-721 — A conta tem quatro páginas

- **Contexto:** uma tela só, com 74 controles.
- **Decisão:** `/conta`, `/conta/seguranca`, `/conta/avisos` e `/conta/privacidade`, com título e abas no layout.
- **Justificativa:** quem quer trocar a senha não precisa passar pelos vínculos.
- **Consequências:** a exigência do segundo fator leva a `/conta/seguranca`. Cada página confere a entrada, porque
  só ela sabe para onde o login deve voltar. A lista de aparelhos mostra cinco e recolhe o resto.

### ADR-722 — Um caminho de volta por vez

- **Contexto:** trilha, "← Voltar para…" e, em seis telas, um terceiro link.
- **Decisão:** a trilha aparece a partir de 640 px e o link, abaixo disso. Uma catraca reprova a volta escrita à mão.
- **Justificativa:** os dois levam ao mesmo lugar, e no celular o cabeçalho gastava até 154 px antes do título.
- **Consequências:** teste que volta pelo computador usa a trilha (`backByTrail`).

### ADR-723 — Três larguras com nome

- **Contexto:** seis larguras, e mais de 18 telas centralizadas ao lado de telas à esquerda.
- **Decisão:** `page-leitura` (768 px), `page-formulario` (896 px) e `page-tabela` (1152 px), alinhadas à
  esquerda. `page-bancada` (1280 px) vale para quadro de demandas, Mídia Kit e os dois editores de certificado.
- **Justificativa:** o título para de pular de lugar ao trocar de tela.
- **Consequências:** a catraca reprova `max-w-*` e `mx-auto` no `<main>` do painel. O telão fica fora: é projetado.

### ADR-724 — O editor abre um bloco por vez

- **Contexto:** 104 controles na mesma tela, e "Remover" ao lado de "Descer".
- **Decisão:** abrir um bloco fecha o outro; "Remover bloco" fica dentro do bloco aberto; datas, busca e aparência
  ficam recolhidas, e as datas já abrem quando há agendamento.
- **Justificativa:** quem edita trabalha num bloco de cada vez.
- **Consequências:** o que foi digitado num bloco que se fecha continua lá, porque recolher não desmonta o campo.

### ADR-725 — O menu do celular sai da frente de quem edita

- **Contexto:** menu e barra de salvar somavam cerca de 130 px sobre o formulário.
- **Decisão:** a regra da seção 2, em `globals.css`, a partir de `data-dirty` e de `data-unsaved`.
- **Justificativa:** quem edita precisa do campo e do botão de salvar.
- **Consequências:** com alteração por salvar, o caminho para sair é o link de voltar, que avisa da perda.

### ADR-726 — Um cartão de evento, com ponto de foco

- **Contexto:** a home não mostrava a capa, e Eventos a cortava pelo meio.
- **Decisão:** `PublicEventCard` nas duas telas; `coverFocalX` e `coverFocalY` no evento, de 0 a 100, com o limite
  também no banco. Trocar a capa volta o foco ao centro, e copiar o evento leva o foco junto.
- **Justificativa:** quem conhece a arte é quem a enviou.
- **Consequências:** a home deixa de reservar altura para seis cartões. O teste de imagem da home
  fixa a altura da seção, que agora varia com o número de eventos.

### ADR-727 — A governança diz quem ganhou qual papel

- **Contexto:** a lista repetia "Papel de acesso · Sistema", e a trilha já guardava a pessoa.
- **Decisão:** uma frase por mudança, com pessoa, papel, instituição e autor; iguais seguidos viram uma linha com
  a contagem.
- **Justificativa:** a tela existe para conferir acesso, e sem o nome não se confere nada.
- **Consequências:** a consulta filtra as mudanças de permissão no banco. Antes, ela lia 20 registros de qualquer
  tipo, e 20 edições bastavam para a lista aparecer vazia.

### ADR-728 — Uma ação principal por tela

- **Contexto:** cinco botões cheios em Modelos e em Patrocinadores.
- **Decisão:** o botão cheio é o da tarefa da tela. Enviar imagem, usar um modelo pronto e copiar são de contorno.
- **Justificativa:** quando tudo é principal, nada é.
- **Consequências:** `AdminForm` aceita `submitVariant`. Em Patrocinadores, a ação principal acompanha a aba.

---

## 5. Lições aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| Segurança continuava com 7.368 px no celular depois da divisão | A lista de aparelhos conectados saía inteira | Cinco à vista, o resto num clique |
| O leitor de tela juntaria "antes" e "a coluna" numa palavra só | O texto oculto vira item separado dentro do botão flexível | O botão leva o nome completo em `aria-label` |
| A barra de salvar do Mídia Kit ficava atrás do menu no celular | Ela parava a 12 px do fim, e o menu tem 56 px | Para acima do menu e desce quando ele some |
| O histórico de segurança mostrava a hora em UTC | A página formatava o instante sem o fuso | Passou a usar o formatador da plataforma |
| O E2E do cartão não achava o evento | Instituição de teste nasce fora da vitrine desde a F182 | O caso liga a vitrine antes de medir |
| Quatro E2E do editor pararam em `getByLabel('Texto')` | O nome novo de "Subir" contém "Texto", e a busca aceita trecho | O teste procura a caixa de texto pelo papel |
| Testes que varrem o código estouraram o tempo | Notebook na bateria, com o processador a 54%, e três verificações ao mesmo tempo | Repetidos sem concorrência; nenhum limite foi aumentado |

---

## 6. Evidência de verificação

Saída real, em 22/12/2026. O E2E rodou contra a imagem `eventflow/web` com o código final (o identificador do
contêiner foi comparado com o da imagem).

```text
npm run lint                  → exit 0
npm run typecheck             → exit 0 (sistema e testes)
next build (no build da imagem) → ✓ Compiled successfully in 12.7s
npm run db:verify             → Contrato íntegro.
npm run db:verify:isolation   → 9/9 verificações passaram.
npm run db:partitions         → exit 0
vitest --project unit --project componentes → Test Files 331 passed · Tests 4805 passed
vitest --project integration  → Test Files 152 passed · Tests 1679 passed · 662.14s
                                (soma: 483 arquivos, 6484/6484)
npx playwright test           → 678 passed (21.4m)
```

A primeira passada do E2E teve 15 falhas (663/678), nenhuma por defeito do produto:

- **9 imagens de referência.** O "← Voltar" duplicado saiu do computador, a agenda ficou alinhada à esquerda, o
  topo do celular ficou mais curto e a seção de eventos da home mudou de altura. As diferenças foram vistas antes
  de regravar.
- **6 em testes de comportamento:** o editor (duas causas diretas e três em cascata) e a volta de "Novo evento",
  que agora é a trilha.

---

## 7. Comandos operacionais

```bash
npx vitest run --project unit catracas f201                      # larguras, volta, foco, frases
npx vitest run --project componentes f201                        # foco, alteração por salvar, nomes
npx vitest run --project integration f201                        # gravação, trilha e governança
npx playwright test tests/e2e/f201-navegacao-e-telas.spec.ts     # menu, volta, conta, editor, capa
npm run db:migrate:deploy                                        # a coluna do ponto de foco
```

---

## 8. Dívidas técnicas e pontos de atenção

- **Nenhuma dívida nova nem quitada.**
- **A migração precisa rodar antes do código novo**, porque a vitrine lê as duas colunas.
- **A captura `abrir-inscricoes` da ajuda não foi refeita.** Ela precisa de um evento em rascunho, e o de
  demonstração já está no ar. O conteúdo do guia continua certo.
- **O Mídia Kit e a página da instituição** têm capa própria e seguem cortando pelo centro.

---

## 9. Checklist de aceite

- [x] P1-11: conta dividida em quatro e editor com um bloco por vez
- [x] P1-12: uma volta por tamanho de tela
- [x] P2-10: três larguras com nome, com catraca
- [x] P2-11: menu do celular fora da frente de quem edita
- [x] P2-12: botões das colunas abaixo do nome e com nome próprio
- [x] P2-13: mesmo cartão nas duas telas e ponto de foco da capa
- [x] P2-14: uma ação principal por tela
- [x] P2-15: governança com pessoa, papel e instituição
- [x] Guias da ajuda e capturas atualizados (menos a citada acima)
- [x] Bateria completa com os números reais
