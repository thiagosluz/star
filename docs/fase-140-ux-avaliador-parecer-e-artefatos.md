# FASE 140 — UX do Avaliador (Feedback Imediato, Leitura do Parecer Enviado e Tradução de Artefatos)

> **Escopo:** Eliminar o silêncio pós-envio em `ReviewForm` (que induzia clique duplo e erro vermelho *"Este parecer já foi enviado."*), exibir o resumo real do parecer ao clicar em **"Ver parecer"**, traduzir `BLIND_PDF` para rótulo humano em português e simplificar a linguagem técnica do link de download.

---

## 1. Sumário executivo

| Entrega | Arquivo(s) | Resultado |
|---|---|---|
| Tradução de artefatos no domínio | [`src/domain/review/review-ux-rules.ts`](../src/domain/review/review-ux-rules.ts) | `SUBMISSION_FILE_KIND_LABELS` + `formatSubmissionFileKindLabel(kind)` |
| Revalidação pós-parecer | [`src/app/actions/review-actions.ts`](../src/app/actions/review-actions.ts) | `submitReviewAction` chama `revalidatePath` em `/revisoes/[id]`, `/revisoes` e `/comite/[id]` |
| Confirmação imediata + resumo do parecer | [`src/components/review/review-form.tsx`](../src/components/review/review-form.tsx) | Trata `state?.ok` com rolagem suave ao topo + `router.refresh()`, renderiza nota ponderada, recomendação traduzida, notas por critério, comentários e link `Voltar para Minhas revisões`, além de destaque visual para critérios ainda não pontuados |
| Página do avaliador atualizada | [`src/app/t/[tenantSlug]/(app)/revisoes/[submissionId]/page.tsx`](../src/app/t/[tenantSlug]/(app)/revisoes/[submissionId]/page.tsx) | Carrega dados completos do parecer enviado, substitui `BLIND_PDF` por `formatSubmissionFileKindLabel(file.kind)` e remove jargão de infraestrutura (`bucket`) |
| Testes unitários + SSR | [`tests/unit/f140-ux-avaliador-parecer-e-artefatos.test.ts`](../tests/unit/f140-ux-avaliador-parecer-e-artefatos.test.ts) | 3 novos testes cobrindo tradução de artefatos, resumo do parecer enviado e destaque de critérios pendentes |

**Números da fase:** 4 arquivos atualizados · 1 arquivo de teste novo (+3 testes) · 0 migrações · 2 ADRs (`ADR-537`, `ADR-538`).

---

## 2. O problema mais difícil e decisões técnicas

Ao avaliar um trabalho como `revisor@eventflow.test`, três defeitos concretos apareceram nas capturas:
1. **`ReviewForm` ignorava `state?.ok` e `submitReviewAction` não revalidava a rota:** após clicar em **"Enviar parecer"**, o parecer era salvo mas o formulário permanecia intacto na tela, induzindo o revisor a clicar novamente e receber o erro vermelho *"Este parecer já foi enviado."*.
2. **"Ver parecer" não mostrava o parecer:** a página só buscava `{ id, submittedAt }` e mostrava uma frase genérica sem notas, recomendação nem comentários.
3. **`BLIND_PDF` cru e jargão técnico:** o tipo de arquivo aparecia em inglês técnico e a nota citava *"bucket de submissão"*.

---

## 3. ADRs

### ADR-537 — Tradução de tipos de artefato (`formatSubmissionFileKindLabel`) e revalidação de `submitReviewAction`
- **Contexto:** `BLIND_PDF` vazava na página do avaliador e `submitReviewAction` não revalidava `/revisoes/[submissionId]`, `/revisoes` nem `/comite/[submissionId]`.
- **Decisão:** Adicionar `formatSubmissionFileKindLabel` no domínio puro (`review-ux-rules.ts`) e chamar `revalidatePath` nas três rotas afetadas ao concluir `submitReviewAction`.
- **Consequências:** Nenhum enum de arquivo em inglês na tela do avaliador e atualização imediata tanto da fila do revisor quanto do painel do comitê.

### ADR-538 — Feedback imediato e leitura completa do parecer enviado em `ReviewForm`
- **Contexto:** `ReviewForm` só alternava para o estado concluído via `alreadySubmitted` (SSR), deixando o avaliador sem feedback após enviar e sem visualização do próprio parecer em "Ver parecer".
- **Decisão:** Tratar `alreadySubmitted || state?.ok` no `ReviewForm` exibindo o resumo completo do parecer (nota ponderada, recomendação traduzida, notas por critério, comentários ao autor e confidenciais) + `AppLink` para `/revisoes`, disparando `window.scrollTo({ top: 0 })` + `router.refresh()` ao concluir.
- **Consequências:** Elimina o clique duplo acidental após o envio e cumpre a promessa do botão **"Ver parecer"**.

---

## 4. Lições aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| Ao clicar em "Enviar parecer", a tela permanecia aberta sem feedback e um segundo clique exibia erro vermelho *"Este parecer já foi enviado."* | `ReviewForm` só tratava `alreadySubmitted` (SSR) e ignorava `state?.ok`, enquanto `submitReviewAction` não chamava `revalidatePath` | `ReviewForm` passou a tratar `alreadySubmitted \|\| state?.ok` com rolagem ao topo e `router.refresh()`, e `submitReviewAction` agora revalida `/revisoes/[id]`, `/revisoes` e `/comite/[id]` |
| O botão "Ver parecer" não exibia o parecer enviado e `BLIND_PDF` vazava em inglês na lista de arquivos | A página `/revisoes/[submissionId]` selecionava apenas `{ id, submittedAt }` e imprimia `{file.kind}` cru | Leitura completa de `weightedScore`, `recommendation`, `scores`, `feedbackToAuthor` e `confidentialComments` renderizada no resumo do parecer, e tradução de `file.kind` via `formatSubmissionFileKindLabel` |

---

## 5. Evidência de verificação

| Comando | Resultado real observado |
|---|---|
| `npm run lint` | 0 erros, 0 warnings |
| `npx tsc --noEmit --noUnusedLocals` | 0 erros |
| `npm test` | **327 arquivos / 5079 testes passando** (`244.57s`; +3 novos em `f140-ux-avaliador-parecer-e-artefatos.test.ts`) |
| `npm run db:verify` | `Contrato íntegro.` |
| `npm run db:verify:isolation` | `9/9 verificações passaram.` |
| `npm run db:partitions` | Todas as partições do intervalo já existiam (`280.304` linhas totais) |
| `docker compose --profile app up -d --build web` | `eventflow/web:local` construída (`next build` OK em `43.0s`) e container `eventflow-web` recriado e iniciado |
| `npx playwright test tests/e2e/peer-review.spec.ts --reporter=list` | **7 passed** (`12.7s`) |
| Tamanho de `AGENTS.md` | **62.504 bytes** (`< 64.800` bytes; F122 movida para `docs/fases-historico.md`) |

---

## 6. Comandos operacionais

```bash
npm run lint
npx tsc --noEmit --noUnusedLocals
npm test
npm run db:verify
npm run db:verify:isolation
npm run db:partitions
docker compose --profile app up -d --build web
npx playwright test tests/e2e/peer-review.spec.ts --reporter=list
```

---

## 7. Dívidas técnicas

Nenhuma dívida nova aberta; contagem global mantida em **36 dívidas abertas**.

---

## 8. Checklist de aceite

- [x] `formatSubmissionFileKindLabel` puro no domínio e aplicado em `/revisoes/[submissionId]`.
- [x] `submitReviewAction` com `revalidatePath` em `/revisoes/[id]`, `/revisoes` e `/comite/[id]`.
- [x] `ReviewForm` trata `state?.ok`, rola ao topo, atualiza a página e exibe resumo completo do parecer + link para `/revisoes`.
- [x] Testes unitários e SSR da FASE 140 adicionados.
- [x] Bateria completa de verificação e E2E verdes.
