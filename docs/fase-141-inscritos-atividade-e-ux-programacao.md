# FASE 141 — UX de Programação, Inscritos por Atividade e Lista de Presença (PDF + CSV)

## 1. Sumário executivo

Esta fase refina a UX operacional de `/administracao/eventos/[eventId]/programacao` e entrega a **visão dedicada de inscritos e lista de presença por atividade** (`/administracao/eventos/[eventId]/programacao/[activityId]/inscritos`), permitindo saber exatamente quem está inscrito em cada atividade, acompanhar o status de confirmação e quantos dias restam para cada participante confirmar a vaga, confirmar vagas direto na linha e exportar a lista de presença tanto em **PDF A4 (para prancheta/assinatura)** quanto em **CSV auditado (`ATTENDANCES_CSV`)**.

| Entrega | Arquivo | Papel |
|---|---|---|
| Domínio puro | `src/domain/events/activity-roster-rules.ts` | Contagem regressiva em dias (`daysRemainingToConfirm`), classificação de status/urgência (`classifyRosterEntry`), resumo de ocupação (`summarizeActivityRoster`) e nome seguro de arquivo PDF (`attendanceSheetFileName`) |
| Serviço de leitura | `src/lib/events/activity-roster-service.ts` | Consulta multi-tenant (`withTenant`) de inscritos por atividade (ou inscritos do evento em atividades abertas) + presenças + ordenação operacional |
| Renderizador PDF A4 | `src/lib/events/attendance-sheet-renderer.ts` | Folha A4 retrato determinística com cabeçalho institucional, tabela numerada (Nome, E-mail mascarado LGPD, Situação, Assinatura) e paginação automática |
| Rota PDF auditada | `src/app/api/t/[tenantSlug]/programacao/lista-presenca/route.ts` | `GET` com validação UUID, RBAC (`event:update`), trilha `AuditAction.EXPORT` e suporte a `?incluirPendentes=1` |
| UX de `/programacao` | `src/app/t/[tenantSlug]/(app)/administracao/eventos/[eventId]/programacao/page.tsx` | 4 cards KPI (atividades, carga, confirmações pendentes, salas), botão `Inscritos (N)`, badge de pendência visível na lista, atalho `Credenciamento` e `Título` antes de `Identificador` |
| Tela de inscritos | `src/app/t/[tenantSlug]/(app)/administracao/eventos/[eventId]/programacao/[activityId]/inscritos/page.tsx` | KPIs com barra de ocupação, filtros por situação + busca, dias restantes para confirmar, botão rápido `Confirmar vaga`, download PDF A4 e `ExportPanel` (`ATTENDANCES_CSV`) |
| Revalidação | `src/app/actions/admin-actions.ts` | `revalidatePath(..., '/programacao', 'layout')` nas actions do evento e de confirmação de vaga |
| Testes unitários | `tests/unit/f141-activity-roster-rules.test.ts` | 12 testes cobrindo contagem regressiva, classificação, ocupação e geração PDF multipágina |
| Teste E2E | `tests/e2e/f141-inscritos-atividade.spec.ts` | Fluxo completo: `/programacao` → badge de pendência → `/inscritos` → dias restantes → PDF A4 → confirmação rápida → CSV auditado |

**Números da fase:** 4 arquivos novos de produção · 2 arquivos de produção refinados · **12 testes unitários** novos · **1 teste E2E** novo · **0 migrações** · **2 ADRs** (`ADR-539`, `ADR-540`).

---

## 2. O problema mais difícil

Conciliar **operação rápida de sala** (saber quem está inscrito, quem ainda precisa confirmar e em quantos dias o prazo vence, confirmar no balcão e imprimir lista para assinatura) sem transformar `/programacao` numa página sobrecarregada e **sem vazar dados pessoais crus em papel** nem criar conflito de rotas dinâmicas no App Router.

---

## 3. Decisões técnicas

- **Rota dedicada de inscritos por atividade** em vez de expandir outra sanfona dentro de `/programacao`: preserva a legibilidade da grade inteira e entrega filtros, KPIs, confirmação inline e exportação com URL compartilhável.
- **Reuso integral da esteira de confirmação e exportação**: a confirmação rápida usa `confirmRegistrationAction` (transição condicional `PENDING → CONFIRMED`, invariante nº 5) e o CSV usa `ExportPanel` com `ATTENDANCES_CSV` pré-filtrado em `{ evento, atividade }`.
- **Atividades abertas (`requiresRegistration === false`)**: listam os inscritos ativos do evento + presenças registradas especificamente naquela atividade, com aviso claro no topo.

---

## 4. ADRs

### ADR-539 — Domínio puro de classificação e contagem regressiva de inscritos por atividade
- **Contexto:** Organizadores precisam visualizar rapidamente o status de confirmação e quantos dias restam para cada inscrito pendente antes que a vaga seja liberada automaticamente.
- **Decisão:** Centralizar `daysRemainingToConfirm`, `classifyRosterEntry` e `summarizeActivityRoster` em `src/domain/events/activity-roster-rules.ts` (sem Prisma/Next, relógio injetado por parâmetro), reutilizando `confirmationStateOf` de `confirmation-rules.ts` e ordenando pendentes pelo prazo mais próximo primeiro.
- **Justificativa:** Evita divergência entre a fila `/confirmacoes` e a tela de inscritos da atividade, mantendo toda a matemática de prazo e ocupação (confirmados + pendentes, ADR-171) coberta por testes unitários determinísticos.
- **Consequências:** A tela de inscritos e futuros relatórios compartilham a mesma classificação de urgência (`OK`, `SOON`, `EXPIRED`).

### ADR-540 — Folha de presença em PDF A4 determinística com e-mail mascarado e trilha de auditoria
- **Contexto:** Em atividades presenciais, a equipe frequentemente precisa de uma lista física para assinatura em prancheta além do CSV auditado.
- **Decisão:** Expor `GET /api/t/[tenantSlug]/programacao/lista-presenca?eventId=<uuid>&activityId=<uuid>[&incluirPendentes=1]` (fora de `/eventos/[eventSlug]` para evitar conflito de segmento dinâmico no Next.js), gerando PDF A4 retrato via `assemblePdf` (`@/lib/documents/pdf-text`), com e-mail mascarado (`maskEmail`) e registro obrigatório em `AuditLog` (`EXPORT`).
- **Justificativa:** Mantém zero dependências externas de PDF, respeita a LGPD em folhas impressas que circulam na sala e garante rastreabilidade institucional.
- **Consequências:** Impressão direta no navegador (`inline`) com paginação automática (24 linhas/página) e opção explícita para incluir ou omitir pendentes.

---

## 5. Lições aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| `TypeError: formatDatePtBr is not a function` no teste do PDF | O helper exportado em `src/domain/shared/date-format.ts` chama-se `formatShortDatePtBr` | Ajustado import e chamadas em `attendance-sheet-renderer.ts` e `inscritos/page.tsx` |
| `TS2322` em `Badge tone` e `TS2353` em `recordAudit` | `Badge` usa `'danger'` (não `'destructive'`) e `AuditInput` usa `userId`/`changes` (não `actorId`/`metadata`) | Alinhados os tipos em `activity-roster-rules.ts` e `lista-presenca/route.ts` |
| `PrismaClientValidationError` no setup do E2E | `EventStatus` não possui valor `'OPEN'` (o default de `createEvent` já cria em status válido) | Removido `status: 'OPEN'` do helper do teste E2E |

---

## 6. Evidência de verificação

```text
npx vitest run tests/unit/f141-activity-roster-rules.test.ts tests/unit/design-system-guard.test.ts
  → 2 passed (2) · 17 passed (17)

npm run lint && npx tsc --noEmit --noUnusedLocals
  → 0 erros, 0 warnings

docker compose --profile app up -d --build web
  → Build concluído e container eventflow-web recriado (exit code 0)

npx playwright test tests/e2e/f141-inscritos-atividade.spec.ts --reporter=list
  → 1 passed (2.7s)
```

---

## 7. Comandos operacionais

```bash
npx vitest run tests/unit/f141-activity-roster-rules.test.ts
npx playwright test tests/e2e/f141-inscritos-atividade.spec.ts --reporter=list
```

---

## 8. Dívidas técnicas e pontos de atenção

- Nenhuma dívida nova aberta; contagem permanece em **36 dívidas abertas**.
- A folha de presença em PDF omite cancelados e lista de espera por padrão; pendentes entram apenas com `?incluirPendentes=1`.

---

## 9. Checklist de aceite

- [x] UX de `/programacao` refinada (KPIs, pendências visíveis, `Inscritos (N)`, `Credenciamento`, Título antes de Identificador)
- [x] Nova tela `/programacao/[activityId]/inscritos` listando inscritos, status de confirmação e dias restantes para confirmar
- [x] Confirmação rápida de vaga direto na linha com revalidação imediata
- [x] Exportação da lista de presença em **PDF A4** (com auditoria e e-mail mascarado) e **CSV auditado** (`ATTENDANCES_CSV`)
- [x] Testes unitários (12) + E2E (1) + `lint` + `tsc` + Docker build verdes
