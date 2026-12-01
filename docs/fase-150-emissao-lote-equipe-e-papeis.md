# FASE 150 — Emissão em Lote para Equipe e Papéis Acadêmicos sem Check-in

> **Status:** Concluída e verificada · **ADR:** ADR-549 · **Migrações:** 0

---

## 1. Sumário Executivo

| Entrega | Arquivo(s) | O que entrega |
|---|---|---|
| **Domínio de emissão por papel** | [`src/domain/certificates/role-certificate-rules.ts`](../src/domain/certificates/role-certificate-rules.ts) | Catálogo dos 4 papéis (`ORGANIZER`, `SPEAKER`, `REVIEWER`, `AUTHOR`) com cargas padrão, validação `parseRoleWorkloadMinutes` (`0,5 h` a `200 h`), construtor `buildRoleWorkload` (preservando carga real de atividade para `SPEAKER` com fallback seguro) e `buildRoleGroupSummary` |
| **Serviço de lote por papel** | [`src/lib/certificates/role-certificate-service.ts`](../src/lib/certificates/role-certificate-service.ts), [`src/lib/certificates/certificate-service.ts`](../src/lib/certificates/certificate-service.ts) | `loadEventRoleCertificateOverview` (1 transação `withTenant`, `Promise.all` em `event_team_members`, `role_assignments`, `activity_speakers`, `reviews`, `submission_authors` e `certificates`) e `issueEventRoleCertificatesBatch` reutilizando `issueCertificate(..., roleWorkloadOverride)` com idempotência total |
| **Server Action autorizada** | [`src/app/actions/certificate-actions.ts`](../src/app/actions/certificate-actions.ts) | `issueEventRoleCertificatesAction` protegida por `PERMISSIONS.CERTIFICATE_ISSUE` (`TENANT` \| `EVENT`), validando carga horária e revalidando a tela do evento e o inventário |
| **Painel dedicado na UI** | [`src/components/certificates/role-certificates-batch-panel.tsx`](../src/components/certificates/role-certificates-batch-panel.tsx), [`src/app/t/[tenantSlug]/(app)/administracao/eventos/[eventId]/certificados/page.tsx`](../src/app/t/[tenantSlug]/(app)/administracao/eventos/[eventId]/certificados/page.tsx) | Grade 2×2 separada da emissão de participantes, com contagem de elegíveis, já emitidos e pendentes, amostra de nomes, campo **Carga horária (h)** por papel e disparo idempotente No-JS |
| **Testes** | [`tests/unit/f150-emissao-lote-equipe-e-papeis.test.ts`](../tests/unit/f150-emissao-lote-equipe-e-papeis.test.ts), [`tests/e2e/f150-emissao-lote-equipe-e-papeis.spec.ts`](../tests/e2e/f150-emissao-lote-equipe-e-papeis.spec.ts) | **6 testes unitários** + **1 cenário E2E** provando emissão de `ORGANIZER` (24 h = 1440 min) e `REVIEWER` (10 h = 600 min) sem nenhum check-in |

### Números da fase

- **Arquivos criados:** 5 (`role-certificate-rules.ts`, `role-certificate-service.ts`, `role-certificates-batch-panel.tsx`, `f150-emissao-lote-equipe-e-papeis.test.ts`, `f150-emissao-lote-equipe-e-papeis.spec.ts`)
- **Arquivos modificados:** 3 (`certificate-service.ts`, `certificate-actions.ts`, `certificados/page.tsx`)
- **Migrações Prisma:** 0
- **Testes novos:** +6 Vitest (total **5139**, 337 arquivos) + 1 E2E (total **590** + 1 skip)

---

## 2. O Problema Mais Difícil

Organizadores, monitores, palestrantes, avaliadores e autores de trabalhos aceitos atuam no evento por **papel** — muitas vezes nos bastidores ou de forma remota — e não passam pela fila de check-in de participante. Antes desta fase:
- `ORGANIZER` não era descoberto a partir das equipes ativas do evento (`event_team_members`) nem de `role_assignments` no escopo `EVENT`, e saía com `0 h`;
- `SPEAKER` bloqueava emissão em lote sem check-in no balcão;
- `REVIEWER` e `AUTHOR` herdavam carga de presença (`0 h` sem check-in).

Separar um painel e serviço dedicados **reutilizando `issueCertificate`** (com `roleWorkloadOverride` restrito à chamada autorizada de equipe) manteve intactos o payload canônico, a assinatura HMAC-SHA256, o congelamento do modelo visual, a fila BullMQ/inline, a notificação e a gamificação — sem abrir atalho algum no autoatendimento do participante.

---

## 3. Decisão Técnica (ADR-549)

### ADR-549 — Emissão em Lote Dedicada para Equipe e Papéis Acadêmicos sem Check-in

- **Contexto:** Misturar participantes (governados por política de frequência) e papéis de atuação (`ORGANIZER`, `SPEAKER`, `REVIEWER`, `AUTHOR`) no mesmo bloco de checkboxes gerava carga cognitiva alta, bloqueava certificados legítimos por falta de check-in e impedia informar a carga horária específica de cada papel.
- **Decisão:**
  1. Criar módulo puro `role-certificate-rules.ts` definindo os 4 papéis, limites `[0,5 h .. 200 h]`, construtor de `WorkloadResult` auditável (preservando carga real de atividade para `SPEAKER` quando > 0) e agregador de resumo por papel.
  2. Consultar em 1 transação `withTenant` os 4 grupos (`event_team_members` ∪ `role_assignments` de evento para `ORGANIZER`; `activity_speakers` para `SPEAKER`; `reviews` submetidos para `REVIEWER`; `submission_authors` de trabalhos `ACCEPTED` para `AUTHOR`) + certificados já emitidos.
  3. Expor `issueEventRoleCertificatesBatch` + `issueEventRoleCertificatesAction` (`PERMISSIONS.CERTIFICATE_ISSUE`) delegando a emissão a `issueCertificate` com `roleWorkloadOverride`, mantendo idempotência pela chave natural `(tenantId, userId, eventId, activityId, kind)`.
- **Consequências:** A organização emite certificados de equipe, palestrantes, avaliadores e autores em 1 clique por papel, com carga horária explícita e auditável no `workloadBreakdown`, sem exigir check-in nem duplicar documentos já emitidos.

---

## 4. Lições Aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| Fixtures do E2E falharam em `createActivity` / `activitySpeaker.create` / `submission.create` | Nomes de enum/colunas no schema Prisma são `LECTURE` (não `TALK`), `submittedById` (não `submitterId`) e `authorOrder` (não `order`) | Ajustada a fixture do E2E `f150-emissao-lote-equipe-e-papeis.spec.ts` para os nomes reais do schema Prisma |

---

## 5. Evidência de Verificação

```text
npm run typecheck
→ 0 erros

npm run lint
→ 0 erros (1 warning pré-existente em .dsh-analysis/forms.mjs)

npx vitest run tests/unit/f150-emissao-lote-equipe-e-papeis.test.ts tests/unit/f149-politica-flexivel-e-grafico.test.ts tests/unit/f86-politica-de-presenca.test.ts tests/unit/f85-simulacao-da-emissao.test.ts tests/unit/design-system-guard.test.ts
→ Test Files  5 passed (5)
→ Tests       70 passed (70)

docker compose --profile app up -d --build web
→ Compiled successfully · Image eventflow/web:local Built · Container eventflow-web Started

npx playwright test tests/e2e/f150-emissao-lote-equipe-e-papeis.spec.ts tests/e2e/f149-politica-certificados-e-grafico.spec.ts
→ 2 passed (6.1s)
```

---

## 6. Comandos Operacionais

```bash
npm run typecheck
npm run lint
npx vitest run tests/unit/f150-emissao-lote-equipe-e-papeis.test.ts tests/unit/f149-politica-flexivel-e-grafico.test.ts tests/unit/f86-politica-de-presenca.test.ts tests/unit/f85-simulacao-da-emissao.test.ts tests/unit/design-system-guard.test.ts
docker compose --profile app up -d --build web
npx playwright test tests/e2e/f150-emissao-lote-equipe-e-papeis.spec.ts tests/e2e/f149-politica-certificados-e-grafico.spec.ts
```

---

## 7. Dívidas Técnicas

- Nenhuma dívida nova aberta (**36 dívidas abertas** mantidas).

---

## 8. Checklist de Aceite

- [x] Painel dedicado para os 4 papéis (`Organização e monitores`, `Palestrantes`, `Avaliadores de trabalhos`, `Autoria de trabalhos`)
- [x] Dispensa de check-in para todos os 4 papéis, com carga horária configurável (`0,5 h .. 200 h`)
- [x] Preservação da carga real das atividades para `SPEAKER` quando > 0, com fallback para a carga padrão informada
- [x] Reutilização integral do pipeline canônico de `issueCertificate` (idempotência, assinatura HMAC-SHA256, modelo visual, fila e gamificação)
- [x] `typecheck`, `lint`, Vitest (`70/70`), build Docker e Playwright E2E (`2/2`) verdes
