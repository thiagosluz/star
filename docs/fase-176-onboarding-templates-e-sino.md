# FASE 176 — Onboarding em 4 passos, templates de evento e sino de notificações

## 1. Sumário Executivo

Duas lacunas de quem chega à plataforma. O organizador novo não sabia por onde começar:
o guia de partida da F77 tinha três passos e parava antes do que importa — abrir as
inscrições —, e cada evento começava em branco, com três decisões que ele não sabia tomar
(módulos, página, certificado). O participante só descobria que ganhou uma carta, saiu da
lista de espera ou recebeu a decisão do comitê se entrasse na tela certa. A fase dá ao
organizador o caminho completo e um ponto de partida por tipo de evento, e dá a todo mundo
um sino que acende quando algo chega.

### Entregas

| # | Item | O que mudou |
|---|---|---|
| 1 | Guia "Coloque seu evento no ar em 4 passos" | Dados e período → Programação → Publicar página → Abrir inscrições; barra de progresso, próximo passo destacado com "Continuar", cada passo leva à tela que o resolve, e o último vira o botão **Abrir inscrições agora** quando os três anteriores estão dados (ADR-618) |
| 2 | Templates prontos | **Simpósio Acadêmico**, **Semana Acadêmica** e **Workshop Rápido** no cadastro do evento: pré-marcam os módulos e, depois de criar, montam a página em rascunho e o modelo de certificado do evento — só o que está vazio, só com a permissão de quem cria (ADR-617) |
| 3 | Sino de notificações | No cabeçalho (barra lateral e topo do celular): carta ganha, certificado emitido, decisão do comitê, saída da lista de espera e recados, lidos das tabelas onde os fatos já estão; selo com as novidades desde a última abertura, pulso quando chega algo com a tela aberta (ADR-619) |

### Números da fase

- **Migrações:** 1 (`user_tenant_profiles."notificationsSeenAt"`) · **Tabelas novas:** 0 · **Permissões novas:** 0
- **Vitest:** **5589/5589** (389 arquivos; eram 5553 em 385)
- **Testes novos:** 19 de unidade, 7 de integração, 10 de componente (2 arquivos), 1 E2E; F77 atualizada para 4 passos
- **Playwright:** **617 passando + 1 skip** (eram 616); 14 referências visuais da F62 regeradas (o sino na casca)
- **ADRs:** 617 … 619 · **Dívidas:** 35 (sem mudança)

---

## 2. O Problema Mais Difícil da Fase

**Fazer o sino sem criar uma segunda verdade.** O caminho óbvio é uma tabela
`notifications`, gravada por cada fluxo que gera um fato. Ela seria uma segunda cópia de
cinco fatos que já têm dono — `user_cards`, `certificates`, `submissions.decisionAt` e
`participant_messages` —, e cada fluxo novo teria de lembrar de gravá-la. O dia em que um
esquecesse, o sino mentiria por omissão, e ninguém perceberia: a tela do fato estaria
certa.

O sino lê as fontes. Isso cria duas perguntas que a tabela respondia de graça:

- **O que é "nova"?** Carta e certificado não têm "lido". A resposta é uma só para todas
  as fontes: nova é o fato posterior à última vez que a pessoa abriu o sino — uma coluna
  no vínculo dela com a instituição, avançada por `UPDATE` condicional (o relógio nunca
  volta, nem com duas abas).
- **Como contar sem uma consulta por fonte?** Cada fonte entrega os seus 10 fatos mais
  novos. Se alguma tiver 10 novidades, o selo já diz "9+" e o número exato não aparece em
  lugar nenhum; se nenhuma chegar a 10, todas as novidades estão entre os itens lidos. O
  selo sai certo com quatro consultas, numa transação de leitura.

E uma armadilha de duplicidade: a decisão de **proposta** de chamada já chega como aviso
na caixa de entrada (`proposal-decided-*`). Ler também a submissão faria o mesmo fato tocar
o sino duas vezes — por isso a fonte de decisões é só a de trabalhos (`callId` nulo).

---

## 3. Decisões Técnicas

- **O template não é entidade.** Não há "evento do tipo Simpósio" no banco: o template
  escolhe um item de cada catálogo que já existia (perfis de módulos da F158, blocos da
  página da F17, modelos prontos de certificado da F40). Depois de aplicado, o evento é um
  evento como outro qualquer.
- **Cada peça passa pelo serviço de sempre.** A página nasce por `ensureHomePage` +
  `seedRecommendedBlocks` (que ganhou o parâmetro `types`), com versão no histórico e
  auditoria; o modelo, por `saveCertificateTemplate`, com a conferência de posse e a
  validação do desenho. Escrever as linhas no serviço do template seria uma segunda porta
  de criação.
- **Os módulos são do formulário.** O template só os pré-marca na tela; a pessoa pode
  mudar qualquer um. A resposta diz "módulos do template" só quando o que chegou é igual ao
  template — senão, "módulos como você escolheu".
- **O catálogo de templates não importa o de certificados.** O módulo vai para o
  formulário do navegador; importar `certificate-layout-rules` (2 mil linhas de desenho)
  levaria o catálogo inteiro para o cliente. O teste de unidade confere que cada `id` de
  modelo existe.
- **Os ids dos passos do guia não mudaram.** `dados-e-prazos`, `programacao` e
  `pagina-no-ar` são `data-testid` e chave de teste; mudaram os rótulos.
- **"Dados e período" fala do período das inscrições.** O período do evento o formulário
  já exige ao criar, e um passo que nasce dado não guia ninguém.
- **O sino é lido pelo cliente, por Server Action.** No layout, seriam quatro consultas a
  cada navegação; a action já tem a guarda sessão → instituição → vínculo → permissão
  (`registration:read:own`, a mesma da caixa de entrada). Lê ao montar, quando a janela
  volta ao foco e a cada minuto com a aba visível.
- **Abrir o sino zera o selo na hora** e devolve o número se o servidor recusar; os itens
  novos seguem destacados enquanto o painel está aberto.
- **A rejeição não vai no título.** "Decisão do comitê sobre o seu trabalho": o sino
  aparece para quem estiver olhando por cima do ombro.

---

## 4. ADRs

### ADR-617 — O template de evento compõe catálogos existentes e só preenche o vazio

**Contexto.** O organizador novo cria o evento em branco e precisa decidir módulos, página
e certificado sem saber o que cada um implica.

**Decisão.** Três templates (Simpósio Acadêmico, Semana Acadêmica, Workshop Rápido), cada
um apontando para um item dos catálogos existentes. Aplicados só na criação, depois de o
evento existir: `planEventTemplate` cria a página só se ela não tem bloco e o modelo de
certificado só se o evento não tem um, e só se a pessoa tem `page:manage` / `event:manage`.
A falha de uma peça vira aviso na resposta e não desfaz o evento.

**Justificativa.** Um ponto de partida que apaga trabalho feito é armadilha, e um template
que cria o que a pessoa não poderia criar à mão é escalada de permissão. Reusar os serviços
mantém versão, auditoria e validação.

**Consequências.** Nenhuma coluna ou tabela nova. Template novo é uma entrada no catálogo
puro. A página nasce em rascunho — publicar continua sendo ato explícito.

### ADR-618 — O guia de partida tem quatro passos, e o último é um botão

**Contexto.** O guia da F77 terminava em "página no ar"; abrir as inscrições ficava em Dados
do evento, num seletor de status.

**Decisão.** Quarto passo "Abrir inscrições", dado quando o status é público (`PUBLISHED`
ou posterior). Com os três anteriores dados e o evento em rascunho, o guia mostra **Abrir
inscrições agora** (`event:update`, a permissão de trocar o status). O serviço relê os fatos
na mesma transação e troca o status por `UPDATE` condicional ao rascunho; 0 linhas é
"já estava aberto".

**Justificativa.** O atalho existe para o fim do caminho. Antes disso, ele abriria
inscrições num evento sem prazo, programação ou página — o que o guia existe para evitar.
A releitura impede que uma tela velha abra o que não deveria.

**Consequências.** O guia continua dentro da seção de prontidão (5 `<section>`, 17
cartões). As invalidações de cache são as mesmas de salvar o evento como aberto.

### ADR-619 — O sino lê os fatos onde eles estão

**Contexto.** Carta, certificado, decisão e lista de espera só eram vistos em telas
específicas ou por e-mail.

**Decisão.** Sem tabela de notificações. Quatro fontes, filtradas pela posse da sessão,
janela de 60 dias, 10 por fonte. "Nova" = posterior a `user_tenant_profiles.notificationsSeenAt`,
avançado ao abrir o sino por `UPDATE` condicional. O tipo do aviso vem da `dedupeKey`.

**Justificativa.** Uma segunda cópia de cada fato diverge no primeiro fluxo que esquecer de
gravá-la. Lendo a fonte, o sino concorda com a tela do fato por construção.

**Consequências.** Uma coluna nova. Fonte nova de notícia é uma consulta a mais no serviço.
O "lido" do recado continua sendo da caixa de entrada.

---

## 5. Lições Aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| O teste de componente do sino não achou o link "Carta: Você ganhou a carta Pioneira" | O nome acessível saía colado: "Carta:Você ganhou a carta Pioneiraagora· nova". As linhas são blocos na tela, mas o nome é texto corrido, e o espaço no fim/início de um nó era descartado | `{' '}` explícito entre as partes; o teste prende o nome inteiro |
| O ESLint reprovou o sino (`react-hooks/set-state-in-effect`) | A primeira leitura chamava `load()` no corpo do efeito, e ela termina em `setState` | A primeira leitura sai num `setTimeout(0)`, a mesma via do intervalo |
| O `tsc` reprovou a raiz do evento | O guia pedia `EventStatus` e a página tem o status do banco como `string` | O guia aceita `string`, como `EventReadinessFacts`; status desconhecido não conta como público |
| A integração da F77 não via o `aria-current` do próximo passo | O dublê de `next/link` do teste repassava só `href`, `className` e `data-testid` | O dublê repassa `aria-current` |
| A primeira volta da suíte inteira reprovou `f175-documentacao-enxuta` ("todo documento de fase está no índice") | O documento da fase foi escrito antes da linha dele em `docs/indice.md` | A linha entrou no índice; a catraca fez o que existe para fazer |
| A regressão visual da F62 reprovou 14 telas (62 a 5.363 pixels) | O sino entrou na barra lateral (ao lado da busca) e no topo do celular: mudança de propósito, não defeito — o diff de cada tela ficou restrito a essas duas áreas | As referências foram regeradas **depois** de conferir os 14 diffs e a imagem nova; a spec voltou a passar 23/23 sem `--update-snapshots` |
| As três mutações conferidas ficaram vermelhas | Conferência: tirar o `status: 'DRAFT'` do `UPDATE`, tirar a volta do selo quando o servidor recusa e ler as respostas da própria pessoa | Nenhuma correção: é a prova de que os testes pegam o defeito |

---

## 6. Evidência de Verificação

Saída real, em 2026-12-04, na árvore desta fase:

```text
npm run lint                  → eslint . — 0 problemas
npm run typecheck             → tsc --noEmit — 0 erros
npm test                      → Test Files  389 passed (389)
                                     Tests  5589 passed (5589)
npm run build                 → ✓ Compiled successfully
npm run db:verify             → Contrato íntegro.
npm run db:verify:isolation   → 9/9 verificações passaram.
npm run db:partitions         → todas as partições do intervalo já existiam (2026_09 … 2026_12)

docker compose --profile app up -d --build web worker   → exit 0
docker image inspect eventflow/web:local                → 2026-12-04T19:02:28Z
docker image inspect eventflow/worker:local             → 2026-12-04T19:02:27Z

npm run test:e2e (1ª volta)   → 603 passed · 14 failed (todas em f62-regressao-visual) · 1 skipped
npx playwright test tests/e2e/f62-regressao-visual.spec.ts --update-snapshots   (depois de conferir os 14 diffs)
npx playwright test tests/e2e/f62-regressao-visual.spec.ts                      → 23 passed
npm run test:e2e (2ª volta)   → 617 passed · 1 skipped (12.4m)
```

A primeira volta do `npm test` reprovou 1 teste (o documento da fase ainda fora do índice — §5)
e a segunda, 1 (a catraca I8 pegando os marcadores dos números ainda não preenchidos no
README/AGENTS); os números acima são da volta final, com tudo preenchido.

---

## 7. Comandos Operacionais

```bash
npx vitest run tests/unit/f176-templates-partida-e-sino.test.ts
npx vitest run tests/integration/f176-templates-partida-e-sino.test.ts
npx vitest run --project componentes tests/componentes/sino-de-notificacoes.test.tsx tests/componentes/partida-e-templates.test.tsx
npx playwright test tests/e2e/f176-onboarding-templates-sino.spec.ts
```

Template novo: uma entrada em `EVENT_TEMPLATES` (`src/domain/events/event-templates.ts`).
Fonte nova no sino: uma consulta em `readNotificationFeed`
(`src/lib/communication/notification-feed-service.ts`), limitada a `NOTIFICATION_SOURCE_LIMIT`.

---

## 8. Dívidas Técnicas e Pontos de Atenção

- **O sino precisa de JavaScript.** Sem ele, o botão não abre o painel; a caixa de entrada
  (`/minhas-mensagens`) continua no menu.
- **Atualização por consulta, não por envio.** O sino confere a cada minuto com a aba
  visível e ao voltar o foco. Com muitas abas abertas são muitas leituras pequenas; se
  pesar, o caminho é o SSE que o telão já usa (ADR-602).
- **Carta e certificado continuam sem "lido" próprio.** O sino os mostra como novos até a
  próxima abertura, e só.
- **Os templates são do código.** Uma instituição não cria o seu; se o pedido aparecer, o
  catálogo vira dado.
- Sem dívida nova no levantamento (35).

---

## 9. Checklist de Aceite

- [x] Guia "Coloque seu evento no ar em 4 passos" na raiz do evento: Dados e período → Programação → Publicar página → Abrir inscrições
- [x] Barra de progresso acessível (`role="progressbar"`, valor e texto) e próximo passo destacado (`aria-current="step"`, "Continuar")
- [x] Cada passo leva à tela que o resolve; o último vira **Abrir inscrições agora** só com os três anteriores dados e `event:update`
- [x] Abrir inscrições pelo guia: releitura dos fatos, `UPDATE` condicional ao rascunho, auditoria e invalidação da vitrine; duplo clique abre uma vez
- [x] Templates Simpósio Acadêmico, Semana Acadêmica e Workshop Rápido no cadastro, pré-marcando os módulos (a pessoa ainda muda qualquer um)
- [x] O template monta a página em rascunho e o modelo de certificado do evento, sem sobrescrever o que existe e sem passar da permissão de quem cria
- [x] Sino no cabeçalho (barra lateral e topo do celular) com carta, certificado, decisão do comitê, lista de espera e recados, lidos dos fatos existentes
- [x] Selo das novidades desde a última abertura ("9+" acima de 9), pulso ao chegar novidade, zerar otimista com volta em caso de recusa
- [x] Esc fecha e devolve o foco; clicar fora fecha; o "visto" persiste (`notificationsSeenAt`, relógio que não volta)
- [x] Nada de outra pessoa ou de outra instituição no sino (posse da sessão + RLS), nem respostas da própria pessoa, nem certificado revogado
- [x] Testes de unidade, integração, componente e E2E; mutações conferidas
- [x] Documento da fase, índice, capacidades, README e AGENTS atualizados
- [x] Bateria da §4 com os números reais (seção 6)
