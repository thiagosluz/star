# FASE 199 — Acesso por evento e segundo fator na plataforma

## 1. Sumário executivo

A instituição já podia dar a alguém o papel de organizador em **um** evento. O papel não abria nada: a
pessoa clicava em "Gestão de eventos" e voltava ao painel. Esta fase faz o papel valer no evento dele, e só
nele. Ela também passa a exigir o segundo fator de quem opera a plataforma.

| Entrega | Como ficou |
|---|---|
| Telas do evento | As 41 telas usam uma guarda que recebe o evento (`ADR-714`) |
| Lista e menu | Quem tem papel em um evento ganha "Gestão de eventos" no menu e vê só os seus |
| Financeiro, coordenação e equipe | A lista mostra atalhos para as áreas que o papel abre |
| Ações e arquivos | 79 ações e as rotas de arquivo conferem no banco de qual evento é cada item (`ADR-715`) |
| Confirmação de vagas em massa e tela de crachás | Passaram a conferir o evento do item, como as demais |
| Links para telas da instituição | Somem para quem não as abre: ficha 360, comitê, inventário, modelos, cartas (`ADR-716`) |
| Patrocinadores, acervo e exportação | Mostram o que é dos eventos da pessoa |
| Plataforma | `/superadmin` exige o segundo fator ligado e leva a quem falta ligar (`ADR-717`) |

### Números da fase

| Medida | Antes | Depois |
|---|---|---|
| Telas do evento abertas pelo organizador daquele evento | 0 | **todas** |
| Testes Vitest | 6414 | **6455** |
| Testes E2E | 662 | **668** |
| Migrações | — | **0** |

---

## 2. O problema mais difícil: o formulário diz dois fatos

Trocar a guarda das telas era a parte fácil. O risco estava nas ações.

Um formulário manda o **evento** e o **item**: a sala, o sorteio, a cota. Enquanto a permissão valia para a
instituição inteira, tanto fazia se os dois combinavam. Com a permissão valendo para um evento, conferir só o
evento abriria todos os outros: bastaria mandar o próprio evento e o id de um sorteio alheio.

Por isso quem responde de qual evento é o item é o **banco** (`src/lib/auth/event-target.ts`). A ação declara
os itens que recebeu, e a guarda só passa quando todos são do mesmo evento, que é o da pessoa. Id de outro
evento, da instituição, inexistente ou malformado recebe a mesma recusa.

O palestrante é o caso especial: a ficha é da instituição e aparece em todos os eventos em que a pessoa fala.
Quem organiza um evento edita a ficha que só está nele, ou que ainda não está em nenhum. Vincular a mais uma
atividade do próprio evento continua possível.

---

## 3. Decisões técnicas

- **Uma pergunta nova, e não uma regra nova.** `accessibleEvents` responde "em quais eventos?" chamando o
  `can()` de sempre, evento por evento. Validade, revogação e suspensão não ganharam uma segunda versão.
- **O papel da instituição passa como antes.** A conferência do item só roda para quem chegou pelo evento, e
  quem administra a casa não paga consulta a mais.
- **O lote é recusado inteiro.** Uma vaga de outro evento no meio da confirmação em massa recusa o pedido, em
  vez de confirmar a parte permitida em silêncio.
- **O segundo fator é lido do banco.** A sessão guarda uma cópia em cookie, que envelhece. Desligar o segundo
  fator fecha o painel no acesso seguinte.
- **Descartado: abrir a tela "Administração" para quem é de um evento.** Ela mostra equipe, armazenamento e
  comunicação da casa. O endereço leva à lista de eventos.
- **Descartado: abrir `/comite` por evento.** A tela, a distribuição e a decisão são da instituição inteira;
  ficou registrado como **E99**.

---

## 4. ADRs

### ADR-714 — O papel em um evento abre as telas daquele evento

- **Contexto:** as telas pediam a permissão na instituição, e o papel por evento não abria nenhuma.
- **Decisão:** `requireEventPage` recebe o evento da URL em todas as telas do evento. A lista e o menu usam
  `accessibleEvents`.
- **Justificativa:** o papel existia no cadastro e no seed; faltava a tela perguntar pelo evento certo.
- **Consequências:** tela nova dentro do evento sem essa guarda é reprovada pelo teste. A tabela de papéis não
  mudou.

### ADR-715 — Quem diz de qual evento é o item é o banco

- **Contexto:** ver a seção 2.
- **Decisão:** `guardEventAction` recebe os itens em `refs` e só autoriza quando todos são do evento da pessoa.
- **Justificativa:** o id do formulário é escolhido por quem envia.
- **Consequências:** ação de evento que lê o id de um item sem declará-lo é reprovada pelo teste. Tipo de item
  novo ganha uma linha em `event-target.ts`.

### ADR-716 — O que é da instituição não é oferecido a quem é de um evento

- **Contexto:** as telas do evento têm atalhos para a ficha 360, o comitê e o inventário de certificados.
- **Decisão:** o atalho só aparece para quem abre o destino. Lista de patrocinadores para copiar e acervo de
  imagens mostram os eventos da pessoa.
- **Justificativa:** o cadastro de patrocinador traz contato e CNPJ, e um link que recusa parece defeito.
- **Consequências:** o E2E percorre todas as telas do evento e abre cada link; um que recuse reprova a suíte.

### ADR-717 — A plataforma exige o segundo fator

- **Contexto:** a conta de plataforma alcança todas as instituições, e bastava a senha.
- **Decisão:** `requirePlatformPermission` confere a permissão e, depois, o segundo fator. Sem ele, leva a
  `/conta`, que explica e mostra onde ligar.
- **Justificativa:** o 404 esconderia de quem opera o motivo de não entrar. A ordem importa: quem não é da
  plataforma continua recebendo 404.
- **Consequências:** **quem opera precisa ligar o segundo fator no primeiro acesso depois da publicação.** O
  resgate da F190 (`npm run auth:reset-2fa`) desliga o segundo fator, e a pessoa volta a ser levada a ligá-lo.

---

## 5. Lições aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| Confirmação em massa aceitava vaga de outro evento | A ação conferia o papel sem dizer o evento, e `can()` sem evento responde "sim" para qualquer um | Os ids entram em `refs`, e o lote é recusado inteiro |
| A tela de crachás listava eventos em que a pessoa não trabalha | A mesma pergunta sem evento | Lista limitada por `accessibleEvents` |
| 49 testes unitários quebraram na troca da guarda | Os dublês conheciam só `requirePagePermission` e `guardAction` | Os dublês respondem pelas duas portas, com o papel de quem está na tela |
| A catraca dos ids acusou uma ação correta | O corte por ação incluía a função auxiliar escrita depois dela | O corte é por função |
| O E2E achou um link recusado na tela de equipes | "Perfil público" exige um papel que o organizador puro não tem, nem na instituição | Vira texto para quem não abre a tela |

Na primeira passada da integração, 10 testes de `f51-catalog-archive` falharam enquanto outro arquivo rodava em
paralelo no mesmo banco. Isolado, o arquivo passou (19/19), e a suíte inteira, sozinha, também. A causa exata não
foi investigada; as duas execuções não devem ser sobrepostas.
---

## 6. Evidência de verificação

Saída real, em 22/12/2026. O E2E rodou contra a imagem `eventflow/web` construída às 14:49 (o identificador do
contêiner foi comparado com o da imagem).

```text
npm run lint                  → exit 0
npm run typecheck             → exit 0
next build (no build da imagem) → ✓ Compiled successfully in 11.7s
npm run db:verify             → Contrato íntegro.
npm run db:verify:isolation   → 9/9 verificações passaram.
npm run db:partitions         → exit 0
vitest --project unit --project componentes → Test Files 329 passed · Tests 4782 passed
vitest --project integration  → Test Files 151 passed · Tests 1673 passed · 263.93s
                                (soma: 480 arquivos, 6455/6455)
npx playwright test           → 668 passed (6.7m)
```

A primeira passada do E2E teve 4 falhas (664/668): duas imagens de referência com o texto antigo do cartão
"Gestão de eventos", regravadas depois de conferir que só esse texto mudava; um caso que esperava a equipe do dia
no painel, e ela agora vai para a lista do evento dela; e uma página pública que veio sem as atividades, que
passou nas repetições sem mudança de código. A integração rodou antes do ajuste do link na tela de equipes, que
só muda o que a tela mostra.

---

## 7. Comandos operacionais

```bash
npx vitest run tests/unit/f199-acesso-por-evento.test.ts tests/unit/catracas-de-codigo.test.ts
npx vitest run tests/integration/f199-acesso-por-evento.test.ts
npx playwright test tests/e2e/f199-acesso-por-evento.spec.ts
```

---

## 8. Dívidas técnicas e pontos de atenção

- **E99 (nova):** o comitê científico é da instituição. A coordenação de um evento emite certificados, mas não
  distribui trabalhos nem decide.
- **Antes de publicar:** avise quem opera a plataforma para ter um aplicativo autenticador à mão.
- **Conta de teste:** `superadmin@eventflow.test` cai em `/conta` até ligar o segundo fator.
- **Modelos de certificado e cartas** continuam sendo configurados por quem administra a instituição.

---

## 9. Checklist de aceite

- [x] Organizador de um evento chega a ele pelo menu e abre todas as áreas
- [x] Outro evento recusado nas telas, nas ações e nos arquivos
- [x] Item de outro evento recusado mesmo com o próprio evento no formulário
- [x] Lista, exportação, patrocinadores e acervo só com o que é da pessoa
- [x] Nenhum link do evento leva a uma recusa
- [x] Financeiro e coordenação testados por papel
- [x] `/superadmin` exige o segundo fator, com o caminho para ligar
- [x] Quem não é da plataforma continua recebendo 404
- [x] Guias e contas de teste atualizados
- [x] Bateria da seção 4 do `AGENTS.md` com números reais

**Aguardando APROVADO: AVANÇAR**
