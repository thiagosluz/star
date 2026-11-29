# FASE 139 — Perfil do Avaliador, Elegibilidade Real de Revisores e Clareza da Distribuição no Comitê

> **Escopo:** Fechar o gap que tornava revisores convidados (com papel `REVIEWER` e sem linha manual em `reviewer_expertise`) invisíveis para o comitê, entregar o card **"Meu perfil de avaliador"** em `/revisoes`, traduzir todos os 6 valores reais de `ReviewStatus` (eliminando `INVITED` cru), explicar o score de afinidade (`Afinidade razoável (29/100)`) e eliminar a duplicidade entre `Atribuídos` e `Elegíveis`.

---

## 1. Sumário executivo

| Entrega | Arquivo(s) | Resultado |
|---|---|---|
| Domínio puro da distribuição e perfil | [`src/domain/review/review-ux-rules.ts`](../src/domain/review/review-ux-rules.ts) | Mapa completo dos 6 valores reais de `ReviewStatus` (`INVITED`, `ACCEPTED`, `IN_PROGRESS`, `SUBMITTED`, `DECLINED`, `RECUSED`), `assignmentStatusTone`, `formatAffinitySummary` e `parseExpertiseKeywords` |
| Elegibilidade real + serviço de perfil | [`src/lib/review/review-service.ts`](../src/lib/review/review-service.ts) | `loadReviewerCandidates` inclui membros ativos com papel `REVIEWER` sem `reviewer_expertise` (respeitando `isAvailable: false`); novos `getMyReviewerProfile` e `saveMyReviewerProfile` |
| Server Actions e revalidação | [`src/app/actions/review-actions.ts`](../src/app/actions/review-actions.ts) | `saveReviewerProfileAction` + `revalidatePath` imediato em `assignReviewerAction` |
| Meu perfil de avaliador em `/revisoes` | [`src/components/review/reviewer-profile-card.tsx`](../src/components/review/reviewer-profile-card.tsx), [`src/app/t/[tenantSlug]/(app)/revisoes/page.tsx`](../src/app/t/[tenantSlug]/(app)/revisoes/page.tsx) | Card recolhível (aberto quando não configurado) com instituição, palavras-chave, trilhas, limite simultâneo e disponibilidade |
| Distribuição limpa no comitê | [`src/app/t/[tenantSlug]/(app)/comite/[submissionId]/page.tsx`](../src/app/t/[tenantSlug]/(app)/comite/[submissionId]/page.tsx) | Badges semânticos em `Atribuídos`, rótulo claro `Afinidade razoável (29/100)` com legenda e filtro removendo revisores já atribuídos da lista de `Elegíveis` |
| Testes unitários + SSR | [`tests/unit/f139-perfil-avaliador-e-elegibilidade-revisores.test.ts`](../tests/unit/f139-perfil-avaliador-e-elegibilidade-revisores.test.ts) | 4 novos casos cobrindo os 6 estados de `ReviewStatus`, `formatAffinitySummary`, `parseExpertiseKeywords` e SSR do `ReviewerProfileCard` |

**Números da fase:** 1 componente cliente novo · 5 arquivos atualizados · 1 arquivo de teste novo (+4 testes) · 0 migrações · 2 ADRs (`ADR-535`, `ADR-536`).

---

## 2. O problema mais difícil e decisões técnicas

Ao testar o fluxo real de distribuição como presidente do comitê e como `revisor@eventflow.test`, surgiram quatro problemas concretos:
1. **`revisor@eventflow.test` (e qualquer revisor convidado) não aparecia nos elegíveis:** `loadReviewerCandidates` consultava apenas `reviewer_expertise` (`isAvailable: true`), ignorando membros ativos com papel `REVIEWER` — e não havia nenhuma tela para cadastrar `reviewer_expertise`.
2. **`INVITED` em inglês na seção `Atribuídos`:** o enum real do Prisma é `ReviewStatus` (`INVITED | ACCEPTED | DECLINED | IN_PROGRESS | SUBMITTED | RECUSED`), e faltavam `INVITED`, `ACCEPTED` e `RECUSED` no mapa da F137.
3. **Badge opaco `☆ Razoável · 29`:** sem contexto, o coordenador não entendia o que significava o número nem por que ele caía após cada atribuição.
4. **Duplicidade visual:** quem já estava em `Atribuídos` continuava listado em `Elegíveis` com texto `já atribuído`, e clicar em `Atribuir` não revalidava a página imediatamente.

---

## 3. ADRs

### ADR-535 — Tradução integral de `ReviewStatus`, afinidade explicável e fila de elegíveis sem duplicidade
- **Contexto:** `INVITED` vazava em inglês em `Atribuídos`, `☆ Razoável · 29` não comunicava escala nem significado e revisores já atribuídos continuavam listados entre os elegíveis.
- **Decisão:** Completar `ASSIGNMENT_STATUS_LABELS` + `assignmentStatusTone` para todos os 6 valores de `ReviewStatus`, formatar o badge como `Afinidade <faixa> (<score>/100)` com legenda e tooltip explicando trilha/palavras-chave/carga, filtrar `assignedIds` fora da lista de `Elegíveis` e chamar `revalidatePath` em `assignReviewerAction`.
- **Consequências:** Zero enums crus em inglês e leitura imediata de quem já foi convidado vs quem ainda pode receber o trabalho.

### ADR-536 — Elegibilidade automática de membros `REVIEWER` e card "Meu perfil de avaliador" em `/revisoes`
- **Contexto:** Revisores ativos sem registro manual em `reviewer_expertise` ficavam invisíveis para o comitê e não tinham onde declarar instituição, palavras-chave ou trilhas.
- **Decisão:** Em `loadReviewerCandidates`, unir `reviewer_expertise` (`isAvailable: true`) com todos os membros ativos que possuem papel `REVIEWER` sem registro prévio em `reviewer_expertise` (respeitando explicitamente quem marcou `isAvailable: false`). Expor `getMyReviewerProfile`, `saveMyReviewerProfile` (`upsert` em `tenantId_userId`), `saveReviewerProfileAction` e o card `ReviewerProfileCard` no topo de `/revisoes`.
- **Consequências:** Todo revisor convidado fica imediatamente elegível no comitê e pode enriquecer seu perfil diretamente em `/revisoes` para aumentar a afinidade e ativar proteção automática contra conflito institucional.

---

## 4. Lições aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| `INVITED` continuava aparecendo em inglês na lista de `Atribuídos` mesmo após a F137 | O enum real do Prisma é `ReviewStatus` (`INVITED`, `ACCEPTED`, `DECLINED`, `IN_PROGRESS`, `SUBMITTED`, `RECUSED`), e a F137 havia mapeado apenas 4 chaves (incluindo `ASSIGNED`) | Mapeados os 6 valores reais de `ReviewStatus` diretamente do `prisma/schema.prisma`, com badges semânticos |
| `revisor@eventflow.test` (e novos revisores da equipe) não apareciam como elegíveis no comitê | `loadReviewerCandidates` lia apenas `reviewer_expertise`, e não havia tela para o revisor criar esse registro | `loadReviewerCandidates` passou a unir `reviewer_expertise` com membros ativos de papel `REVIEWER` (respeitando `isAvailable: false`), e `/revisoes` ganhou o card `ReviewerProfileCard` |

---

## 5. Evidência de verificação

| Comando | Resultado real observado |
|---|---|
| `npm run lint` | 0 erros, 0 warnings |
| `npx tsc --noEmit --noUnusedLocals` | 0 erros |
| `npm test` | **326 arquivos / 5076 testes passando** (`244.85s`; +4 novos em `f139-perfil-avaliador-e-elegibilidade-revisores.test.ts`) |
| `npm run db:verify` | `Contrato íntegro.` |
| `npm run db:verify:isolation` | `9/9 verificações passaram.` |
| `npm run db:partitions` | Todas as partições do intervalo já existiam (`279.150` linhas totais) |
| `docker compose --profile app up -d --build web` | `eventflow/web:local` construída (`next build` OK em `41.6s`) e container `eventflow-web` recriado e iniciado |
| `npx playwright test tests/e2e/peer-review.spec.ts tests/e2e/f112-bloco-do-comite-e-fluxo-chair.spec.ts --reporter=list` | **10 passed** (`30.6s`) |
| Tamanho de `AGENTS.md` | **62.800 bytes** (`< 64.800` bytes; F121 movida para `docs/fases-historico.md`) |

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
npx playwright test tests/e2e/peer-review.spec.ts tests/e2e/f112-bloco-do-comite-e-fluxo-chair.spec.ts --reporter=list
```

---

## 7. Dívidas técnicas

Nenhuma dívida nova aberta; contagem global mantida em **36 dívidas abertas**.

---

## 8. Checklist de aceite

- [x] `loadReviewerCandidates` inclui membros ativos com papel `REVIEWER` sem `reviewer_expertise` (respeitando `isAvailable: false`).
- [x] `getMyReviewerProfile`, `saveMyReviewerProfile`, `saveReviewerProfileAction` e `ReviewerProfileCard` montado em `/revisoes`.
- [x] Todos os 6 valores de `ReviewStatus` traduzidos com badges semânticos.
- [x] Badge de afinidade explicável (`Afinidade razoável (29/100)`), elegíveis sem duplicidade e `revalidatePath` em `assignReviewerAction`.
- [x] Testes unitários e SSR da FASE 139 adicionados.
- [x] Bateria completa de verificação e E2E verdes.
