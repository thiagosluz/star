# FASE 183 — P1 do organizador

## 1. Sumário Executivo

A análise de UX antes do piloto ([`docs/analise-ux-pre-piloto.md`](analise-ux-pre-piloto.md))
listou os itens **P1**: o que não impede o piloto, mas faz quem organiza tropeçar. Eles foram
divididos em três fases por quem usa a tela: **F183 organizador**, F184 participante, equipe,
convidado e suspenso, e F185 público, palestrante, patrocinador e revisor. Esta fase entrega
os seis blocos do organizador.

| Bloco | O que estava errado | O que mudou |
|---|---|---|
| Raiz do evento | 5.494 px de altura a 375 px. Gráficos e exportação ficavam no meio dos cartões, e o próximo passo se perdia | Os quatro números e o próximo passo ficam no topo. Os cartões das áreas ficam compactos (2 colunas no celular, sem o texto de apoio). Gráficos e exportação ficam **recolhidos** no fim, e a exportação abre sozinha quando há pedido ou erro (ADR-647). **5.494 → 2.866 px** |
| Novo evento | Dois seletores para a mesma pergunta ("perfis prontos" e template). A criação perguntava a "Situação", e quem escolhia "Inscrições abertas" pulava o guia de partida | O template vem **primeiro** e é o único seletor. "Ajustar módulos" fica recolhido no fim. A criação não pergunta a situação: o evento **nasce rascunho**, e o servidor ignora um `status` forjado (ADR-646). **3.693 → 2.335 px** |
| Dados do evento | O fuso era texto livre (`America/Bahia`). O identificador da URL ficava entre os campos do dia a dia. O verso do crachá ocupava metade da tela | O fuso é uma **lista** dos 16 fusos do Brasil pelo nome da cidade (ADR-648). O identificador fica em "Avançado: endereço do evento", com o aviso de que trocar quebra links. O verso do crachá ganhou **tela própria** (`/cracha-verso`), ligada ao Credenciamento. **5.608 → 3.691 px** |
| Atividade | A situação oferecia "Lotada", "Em andamento" e "Concluída" para escolher à mão. A carga horária era em minutos | Escolhe-se só **Rascunho, Programada ou Cancelada**. Lotada, em andamento e concluída são **calculadas** pelas vagas e pelo relógio. A carga é digitada **em horas** ("4", "1,5", "1h30") e gravada em minutos (ADR-649) |
| Comunicação | 11.112 px. O aviso dizia ao dono da instituição para "definir `EMAIL_DRIVER=resend`" | A caixa de saída pagina **de 20 em 20**. O aviso diz o que acontece ("Os e-mails não estão saindo") e o que fazer (avisar o suporte). O nome das variáveis fica recolhido em "Detalhe para o suporte" (ADR-650). **11.112 → 3.653 px** |
| Página da instituição | A prévia do editor ficava vazia até a primeira publicação. A página não publicada mostrava só "Eventos". Nada avisava que ela estava em rascunho. A UFBA de demonstração não tinha página | A prévia mostra os **eventos reais** que o público veria. Sem página publicada, a raiz pública mostra **logo, nome e descrição** acima da lista. Administração avisa "A página da sua instituição ainda não está no ar". O seed publica a página da UFBA pelo serviço real (ADR-651) |

### Números da fase

| Medida | Antes | Depois |
|---|---|---|
| Vitest (aprovados/total) | 5845/5845 (412 arquivos) | **5901/5901** (416 arquivos) |
| E2E | 623 + 1 skip | **624 + 1 skip** |
| ADRs | 645 | **651** (ADR-646 … 651) |
| Dívidas abertas | 38 | **38** (nenhuma quitada nem declarada) |
| Migrações | — | **0** (a situação da atividade continua no mesmo enum; o derivado é leitura) |
| Páginas novas | — | 1 (`/administracao/eventos/[eventId]/cracha-verso`) |
| Testes novos | — | 37 unitários · 10 de ação · 5 de integração · 4 de componente · 1 E2E · 7 testes do Vitest e 14 arquivos do E2E ajustados ao comportamento novo |

Alturas medidas a 375 px, com a conta de dono, antes e depois (Playwright, página inteira):

| Tela | Antes | Depois |
|---|---|---|
| Raiz do evento | 5.494 | **2.866** |
| Novo evento | 3.693 | **2.335** |
| Dados do evento | 5.608 | **3.691** |
| Comunicação | 11.112 | **3.653** |

---

## 2. O Problema Mais Difícil da Fase

**Tirar opções sem tirar caminhos.** Quase todo item desta fase remove uma escolha da tela:
a situação na criação, os estados derivados da atividade, o fuso digitado, o identificador
no meio do formulário. Cada remoção tem um caminho que dependia dela:

* **A situação na criação.** A jornada de ponta a ponta criava o evento já com "Inscrições
  abertas". Tirar o campo da tela não basta: o servidor precisa **ignorar** o valor, senão um
  formulário forjado pula o guia de partida. E a edição precisa **continuar** gravando a
  situação, porque é ali que quem já sabe o que quer abre as inscrições.
* **"Lotada" na atividade.** O enum do banco continua com `FULL`, `IN_PROGRESS` e
  `COMPLETED`, e há linhas gravadas assim. O formulário mostra essas linhas como
  "Programada" (`activityStatusForForm`), e a lista mostra o estado **calculado**
  (`activityLiveStatus`). Assim, uma atividade marcada "Lotada" à mão em 2026 não reabre o
  formulário com um valor que a lista não oferece mais.
* **O fuso.** Desde a F182 o fuso decide em que hora a data digitada cai. Trocar texto por
  lista não pode trocar, em silêncio, um fuso já gravado que não está na lista (um evento em
  Lisboa). Esse valor entra como **primeira opção**, "Europe/Lisbon (fuso gravado)".
* **A carga em minutos.** Clientes que ainda mandam `workloadMinutes` (a API interna, testes
  antigos) continuam funcionando: a ação lê `workloadHours` quando ele vem, e só então.

A regra que resolveu os quatro casos: **a tela oferece menos, o servidor aceita só o que a
tela oferece, e o que já está gravado continua legível.**

---

## 3. Decisões Técnicas

* **Recolher, não remover.** Gráficos e exportação continuam na raiz do evento, dentro de
  `<details>`. A exportação não foi para o diretório de Participantes porque ele esconde
  rascunhos, e a F77 decidiu que o rascunho exporta. Descartado: uma tela própria de
  exportação (mais um clique para uma ação rara, e sem ganho de altura que o `<details>` não
  dê).
* **As áreas continuam cartões.** A ADR-301 proíbe a sanfona **nas áreas**. Os dois
  `<details>` da raiz são leitura de apoio, fora dos grupos de áreas, e o E2E da F126 prende
  isso: exatamente dois `details` em `main` e nenhum dentro de `event-areas-*`.
* **O verso do crachá foi para perto do crachá.** Ele ocupava metade de Dados do evento, e
  quem o procura está em Credenciamento → Crachás. A tela nova reaproveita o
  `EventBadgeBackPanel` sem mudança. O link de Dados, o atalho `Ctrl+K` e o `revalidatePath`
  da action apontam para `/cracha-verso`.
* **Horas por texto, não por número.** `<input type="number">` não aceita "1h30" nem "1,5"
  em todos os navegadores, e é assim que a carga horária é escrita no certificado.
  `parseWorkloadHours` lê "4", "4h", "1,5", "1.5", "1h30", "1:30" e "90 min", e recusa o
  resto (`null`, nunca zero).
* **A prévia da página lê o mesmo que a página.** `readPublicEventCards` foi extraída de
  `getPublishedTenantPage`, e `getTenantEventGroupsForPreview` a reusa. Não há uma segunda
  consulta que pudesse divergir do que o público vê.
* **O aviso da página é regra de domínio.** `tenantPageAdminNotice` decide quando avisar (sem
  página ou nunca publicada) e com que frase. Página com mudanças pendentes não gera aviso:
  ela está no ar, e o editor já diz o que falta publicar.
* **A página do seed vive fora do `seed.ts`.** `prisma/seed-tenant-page.ts` permite que o teste
  prove que ela passa por `validateTenantPage` sem rodar o seed, que recria as instituições
  de demonstração do zero.
* **A paginação da caixa de saída ordena por `(createdAt, id)`.** Duas mensagens no mesmo
  milissegundo (um lote de campanha) não podem trocar de página entre um clique e outro.

---

## 4. ADRs

### ADR-646 — O evento nasce rascunho, e o cadastro começa pelo template

**Contexto.** O cadastro tinha dois seletores para a mesma pergunta ("perfis prontos" da F158
e template da F176) e perguntava a situação. Quem escolhia "Inscrições abertas" publicava um
evento sem programação nem página, pulando o guia de 4 passos.

**Decisão.** O template vem primeiro e é o único seletor; "Ajustar módulos" fica recolhido no
fim. O campo "Situação" sai da criação, e `saveEventAction` grava `DRAFT` sempre que não há
`eventId`, venha o que vier no formulário. A edição continua gravando a situação escolhida.

**Justificativa.** O guia de partida é o caminho para pôr o evento no ar. Um atalho na
criação o tornava opcional para quem mais precisa dele.

**Consequências.** A jornada de ponta a ponta abre as inscrições em Dados do evento. Os
perfis prontos continuam em Dados do evento → Módulos, para quem já criou.

### ADR-647 — A raiz do evento mostra o próximo passo e os números, e recolhe o resto

**Contexto.** A raiz tinha 5.494 px a 375 px. A exportação entrava em "Operar", no meio da
grade, e os gráficos vinham entre os grupos e o fim.

**Decisão.** Os cartões das áreas ficam compactos (2 colunas no celular, ícone e texto de
apoio só a partir de `sm`). Gráficos ("Gráficos do evento") e exportação ("Exportar inscritos
e presenças (CSV)") ficam em `<details>` no fim da raiz. A exportação abre sozinha quando a
URL traz `exportacao` ou `erro`. O verso do crachá sai de Dados do evento para
`/administracao/eventos/[eventId]/cracha-verso`.

**Justificativa.** Quem abre a raiz quer saber o que fazer agora e como o evento está. O
gráfico e o CSV são consultas de apoio.

**Consequências.** A ADR-301 (áreas não viram sanfona) continua valendo: os recolhidos ficam
fora dos grupos, e um E2E conta exatamente dois. O catálogo de páginas (f76/f78) ganha a
página nova.

### ADR-648 — O fuso é escolhido numa lista, e o valor gravado nunca é trocado em silêncio

**Contexto.** O campo era texto livre. Desde a F182 (ADR-638) um erro de digitação ali
desloca o evento inteiro.

**Decisão.** `BRAZIL_TIME_ZONES` lista os 16 fusos do Brasil pelo nome de cidades conhecidas,
com o deslocamento escrito ("Salvador, Bahia (UTC−3)"). `timeZoneOptionsFor(atual)` põe um
valor gravado fora da lista como primeira opção, "X (fuso gravado)".

**Justificativa.** A pessoa reconhece a cidade, não o identificador da IANA. O deslocamento
fica no texto porque o Brasil não tem horário de verão desde 2019.

**Consequências.** Evento no exterior continua possível, com o valor gravado. Criar um evento
fora do Brasil exige um fuso já gravado; não há campo livre (ver §8).

### ADR-649 — A situação da atividade é intenção; o resto é calculado. A carga é em horas

**Contexto.** O formulário oferecia "Lotada", "Em andamento" e "Concluída", que dependem das
vagas e do relógio, e a lista mostrava o que alguém escolheu um dia. A carga horária era
pedida em minutos.

**Decisão.** O formulário oferece `ACTIVITY_STATUS_CHOICES` (Rascunho, Programada, Cancelada),
e o schema da ação recusa o resto com "Escolha Rascunho, Programada ou Cancelada.". A lista
mostra `activityLiveStatus`: rascunho e cancelada passam como estão; depois do fim,
concluída; depois do início, em andamento; vagas esgotadas, lotada; senão, programada. A
carga é digitada em horas (`workloadHours`), lida por `parseWorkloadHours` e gravada em
minutos.

**Justificativa.** Um estado que o sistema sabe calcular não deve ser escolhido à mão.

**Consequências.** Linhas gravadas com `FULL`, `IN_PROGRESS` ou `COMPLETED` aparecem no
formulário como "Programada" e, salvas, passam a ser `SCHEDULED`. O enum do banco não muda.
Quem manda `workloadMinutes` continua sendo atendido.

### ADR-650 — A caixa de saída pagina, e o aviso fala com quem lê

**Contexto.** A tela de Comunicação carregava 50 mensagens de uma vez (11.112 px) e dizia ao
dono da instituição para definir variáveis de ambiente.

**Decisão.** `listEmailMessages` aceita `offset` e devolve `total`, ordenando por
`(createdAt desc, id desc)`. A tela mostra 20 por página, com "Mostrando X–Y de N",
"Anteriores" e "Mais antigas". O aviso virou `EmailDeliveryNotice`: "Os e-mails não estão
saindo" (driver `log`) ou "Só um endereço recebe os e-mails" (remetente de teste do Resend),
com o detalhe técnico recolhido em "Detalhe para o suporte".

**Justificativa.** O dono não opera o servidor. A instrução que ele pode seguir é avisar o
suporte.

**Consequências.** O resumo por situação continua sendo o da instituição inteira, com ou sem
filtro. `comunicacao/page.tsx` voltou para menos de 150 linhas (catraca da F121).

### ADR-651 — A página da instituição é vista antes de publicada, e a falta dela é avisada

**Contexto.** A prévia do editor ficava vazia até a primeira publicação, a raiz pública sem
página mostrava só "Eventos", e nada dizia ao dono que a página não estava no ar.

**Decisão.** A prévia usa `getTenantEventGroupsForPreview`, a mesma leitura da página
publicada. Sem página publicada, a raiz pública desenha o bloco `tenant-identity-fallback`
(logo, nome e descrição do diretório) acima da lista. Administração mostra o aviso de
`tenantPageAdminNotice` a quem tem `page:manage`, com o link "Montar a página". O seed salva e
publica a página da UFBA pelos serviços reais (`saveTenantPublicPageDraft` +
`publishTenantPublicPage`).

**Justificativa.** O dono precisa ver o que está montando e saber que ainda não publicou.

**Consequências.** O `h1` da raiz sem página continua "Eventos" (contrato da F64). A página
publicada não muda.

---

## 5. Lições Aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| 8 testes do Vitest vermelhos em 7 arquivos na primeira rodada completa | Eram contratos da tela antiga: catraca de 150 linhas da Comunicação (166 depois dos avisos novos), atalho para `/dados#cracha-verso`, catálogo de páginas sem a tela nova (f76/f78), exportação "dentro de Operar" (f77), "Situação" na criação (f90) e `workloadMinutes` no formulário (f91) | Os avisos saíram para `EmailDeliveryNotice` (130 linhas). Cada teste passou a afirmar o comportamento novo, inclusive o **negativo** ("Situação" ausente, exportação fora dos grupos) |
| O teste das ações caiu com `PrismaClientKnownRequestError` no caminho feliz da atividade | `saveActivityAction` lê o fuso do evento no banco (`getEventTimeZone`, F182) antes de gravar, e o mock só trocava `saveActivity` | O mock parcial do `catalog-service` também responde o fuso |
| `Field` não aceitou `inputMode="decimal"` no campo de horas | O componente não repassa atributos livres ao `<input>` | O atributo saiu; o campo é texto e o servidor valida |
| `activity-create-fields.tsx` ficou com finais de linha misturados depois da edição | Edição por script em arquivo CRLF | Normalizado para CRLF; todas as edições seguintes preservam o final de linha do arquivo |
| O `AGENTS.md` foi regravado com LF por `sed -i` | O `sed` do Git Bash não preserva CRLF | Convertido de volta; o tamanho do teto é medido em disco, com CRLF |
| 3 vermelhos na primeira rodada completa do E2E (621 passaram) | `f53` ainda exigia **zero** `<details>` na raiz; `f91` procurava "90 min" na lista (agora "1h30"); a linha de base `comunicacao-segmentos` ficou 3 px mais alta com o aviso novo | `f53` passou a exigir zero `<details>` **dentro das áreas** e exatamente dois na raiz; `f91` procura "1h30". A imagem nova foi conferida a olho (só o aviso mudou; o resto desceu 3 px) e **só ela** foi regravada |
| O servidor de medição na porta 3001 respondia `WorkerExitError` | Um `next dev` antigo, de outra rodada, ainda ocupava a porta | Processo encerrado e servidor novo |

---

## 6. Evidência de Verificação

```text
$ npm run lint                → 0 erros, 0 warnings
$ npm run typecheck           → 0 erros
$ npm test
 Test Files  416 passed (416)
      Tests  5901 passed (5901)
$ npm run build
✓ Compiled successfully
├ ƒ /t/[tenantSlug]/administracao/eventos/[eventId]/cracha-verso
$ npm run db:verify           → Contrato íntegro.
$ npm run db:verify:isolation → 9/9 verificações passaram.
$ npm run db:partitions       → · todas as partições do intervalo já existiam
$ docker compose --profile app up -d --build web worker   (eventflow/web: 6 seconds ago)
$ curl /t/ufba-demo/administracao/eventos/<uuid>/cracha-verso   → 307 (a rota nova existe e exige sessão)
$ npm run test:e2e
  1 skipped
  624 passed (11.7m)

Primeira rodada completa do E2E: 3 failed · 621 passed (f53, f91 e a linha de base
`comunicacao-segmentos`, §5). Segunda, depois das correções: 624 passed (11.7m).
```

---

## 7. Comandos Operacionais

```bash
# atividades com situação legada que o formulário passa a mostrar como "Programada"
psql "$DATABASE_URL" -c "SELECT status, count(*) FROM activities WHERE status IN ('FULL','IN_PROGRESS','COMPLETED') GROUP BY status"
# eventos com fuso fora da lista do Brasil (entram como "fuso gravado")
psql "$DATABASE_URL" -c "SELECT timezone, count(*) FROM events GROUP BY timezone ORDER BY 2 DESC"
```

---

## 8. Dívidas Técnicas e Pontos de Atenção

* **Nenhuma dívida quitada ou declarada.** Os itens abaixo são pontos de atenção.
* **Atenção — o editor da página da instituição a 375 px.** A caixa de capa e logo fica
  espremida (`scrollWidth` 377 px em 375). É anterior a esta fase; entra na revisão de
  responsividade.
* **Atenção — evento fora do Brasil.** A lista cobre só os fusos do Brasil. Um fuso já gravado
  aparece como opção própria, mas criar um evento novo em Lisboa exige gravar o fuso por outro
  caminho. Se o piloto tiver esse caso, a lista ganha uma opção "Outro fuso…".
* **Atenção — `FULL` gravado à mão.** Ao salvar uma atividade antiga marcada "Lotada", ela
  passa a `SCHEDULED`; a lista continua mostrando "Lotada" se as vagas estiverem esgotadas.
  O primeiro comando da §7 conta quantas existem.
* **Atenção — seed.** O `seed.ts` agora publica a página da UFBA. Ele recria as instituições
  de demonstração do zero e **não** deve rodar no banco de desenvolvimento em uso.

---

## 9. Checklist de Aceite

- [x] Raiz do evento: próximo passo e quatro números no topo, áreas compactas, exportação fora do meio
- [x] Novo evento: template primeiro, um seletor só, evento nasce rascunho (também com `status` forjado)
- [x] Dados do evento: fuso por lista, identificador em "Avançado", verso do crachá em tela própria ligada ao Credenciamento
- [x] Atividade: "Lotada" e "Em andamento" derivados; carga horária em horas
- [x] Comunicação: página mais curta (paginação de 20), aviso para o dono e detalhe para o suporte
- [x] Página da instituição: prévia com eventos reais, fallback com nome, logo e descrição, aviso em Administração, página da UFBA no seed
- [x] Bateria de verificação (§6)
