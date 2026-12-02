# FASE 166 — Etapa 3 da API Mobile (Flutter): Credenciamento, Frequência e Sync Offline

## 1. Sumário Executivo

Esta fase entrega a **Etapa 3 do roadmap do aplicativo Flutter**, expondo **4 endpoints REST versionados** sob `/api/mobile/v1/t/[tenantSlug]/credenciamento/...` para o papel operacional de **Credenciamento & Frequência** (portaria, atividades, coleta offline com envio em lote e encerramento em massa de sessões), mantendo zero migração de schema e 100% de reuso do motor transacional em `credential-service.ts` e `attendance-service.ts`.

### Entregas

| Área | Artefato | Finalidade |
|---|---|---|
| Domínio | `src/domain/mobile/mobile-checkin-rules.ts` | Parsers puros para leitura única (`parseMobileSingleScanBody`), lote offline ordenado por `readAt` com teto de `200` leituras (`parseMobileSyncBatchBody`), fechamento em lote (`parseMobileCloseSessionsBody`) e mapeamento de conflitos (`mapCheckinServiceErrorToMobileCode`) |
| Contexto | `src/app/api/mobile/v1/t/[tenantSlug]/credenciamento/contexto/route.ts` | `GET ?evento=<uuid>` retornando metadados do evento, resumo ao vivo (`getCheckinDeskSummary`) e lista de atividades não-rascunho em uma transação `withTenant` |
| Leitura | `src/app/api/mobile/v1/t/[tenantSlug]/credenciamento/ler/route.ts` | `POST` registrando leitura pontual (Portaria ou Atividade) via `recordCredentialPresence` nos modos `IN`, `OUT` ou `TOGGLE` |
| Sync Offline | `src/app/api/mobile/v1/t/[tenantSlug]/credenciamento/sync/route.ts` | `POST` recebendo até `200` leituras offline, ordenando cronologicamente por `readAt`, preservando o timestamp real da coleta e garantindo idempotência por `idempotencyKey` (`qrNonce`) |
| Fechamento | `src/app/api/mobile/v1/t/[tenantSlug]/credenciamento/fechar-sessoes/route.ts` | `POST` encerrando sessões abertas (`closeOpenSessions`) de uma atividade (limitado ao fim da atividade) ou da portaria |
| Testes | `tests/unit/f166-api-mobile-credenciamento.test.ts` (7), `tests/integration/f166-mobile-api-credenciamento.test.ts` (2) | Domínio puro, catracas estruturais e integração contra Postgres real validando `401`, `403` para `PARTICIPANT`, autorização para `STAFF` apenas de escopo `EVENT`, portaria, sync `[OUT, IN]` fora de ordem + replay idempotente e fechamento |

### Números da fase

- **Arquivos criados:** 7 (1 domínio, 4 rotas REST, 1 unitário, 1 integração — além deste documento)
- **Arquivos alterados:** índices (`AGENTS.md`, `README.md`, `docs/fases-historico.md`, `tests/unit/f79-fases-no-arquivo-certo.test.ts`)
- **Migrações Prisma:** 0
- **Testes adicionados:** +7 Vitest (unitários/catraca) + +2 Vitest (integração contra PostgreSQL real)
- **ADRs:** `ADR-578` … `ADR-579`

---

## 2. O Problema Mais Difícil da Fase

Garantir que leituras coletadas **sem conexão no app Flutter** (muitas vezes reordenadas, reenviadas por oscilação de rede ou operadas por um monitor `STAFF` autorizado apenas no escopo `EVENT`) entrem no servidor **exatamente na ordem em que ocorreram** (`readAt`), sem duplicar sessões nem quebrar a trilha quando parte do lote falha por conflito de janela ou crachá revogado.

---

## 3. Decisões Técnicas

- **Escopo explícito `['TENANT', 'EVENT']` em `guardMobileTenantRoute`:** monitores convidados apenas para um evento específico (`scope = 'EVENT'`) precisam operar o coletor mobile sem ganhar papel institucional (`TENANT`). Extrair `eventId` da query/corpo antes de validar a entrada permite primeiro exigir `401` e `403`, e validar corretamente `STAFF` de evento.
- **Erros operacionais como `409 CONFLICT` na leitura única e relatório por item no `/sync`:** na leitura individual (`ler`), crachá revogado (`ALREADY_REVOKED`) ou janela fechada (`WINDOW_CLOSED`) viram HTTP `409`; no lote offline (`sync`), cada leitura devolve `{ id, ok, action?, code?, message }` sem abortar o restante do pacote.

---

## 4. ADRs

### ADR-578 — Endpoints REST de Credenciamento & Frequência com Autorização `['TENANT', 'EVENT']`

- **Contexto:** O aplicativo Flutter atende operadores de portaria e sala cuja permissão `REGISTRATION_CHECKIN` frequentemente nasce em `RoleAssignment` de escopo `EVENT` (FASE 142/144), e o cliente precisa de `/contexto`, `/ler` e `/fechar-sessoes` via JSON Bearer.
- **Decisão:** Expor `/api/mobile/v1/t/[tenantSlug]/credenciamento/{contexto,ler,fechar-sessoes}` protegidos por `guardMobileTenantRoute` com `allowedScopes: ['TENANT', 'EVENT']` e `eventId` propagado ao guard, mapeando estados impeditivos do crachá/janela para `409 CONFLICT`.
- **Consequências:** Monitores de escopo `EVENT` autenticados via Bearer operam a portaria e as atividades com a mesma trilha, travas `FOR UPDATE` e gamificação da web.

### ADR-579 — Sincronização Offline em Lote (`/sync`) Ordenada no Domínio com Idempotência por `idempotencyKey`

- **Contexto:** Dispositivos móveis em auditórios com sinal instável armazenam filas locais de leituras `[IN, OUT]` que podem chegar fora de ordem ou duplicadas em retentativas.
- **Decisão:** `parseMobileSyncBatchBody` limita lotes a `200` leituras (`MOBILE_SYNC_MAX_BATCH`) e ordena por `readAt` crescente no domínio puro; a rota `POST .../credenciamento/sync` processa item a item sobre `recordCredentialPresence` propagando `readAt` e `idempotencyKey` (`qrNonce`), devolvendo resultado granular por item.
- **Consequências:** Pares `[OUT, IN]` fora de ordem convertem corretamente em entrada seguida de saída com cálculo fiel de `minutesAttended`, e replays retornam idempotentes sem duplicar registros no banco.

---

## 5. Lições Aprendidas

| Sintoma | Causa Raiz | Correção |
|---|---|---|
| Atenção ao replay idempotente com par `[IN, OUT]` | Quando a sessão é fechada depois da entrada, o registro encontrado por `qrNonce` já possui `checkedOutAt` preenchido | Assegurado no teste de integração que o replay devolve `ok: true` com warning explícito de sincronização idempotente sem criar nova sessão |

---

## 6. Evidência de Verificação

- `npm run typecheck`: **0 erros**
- `npm run lint`: **0 erros** (1 warning pré-existente em `.dsh-analysis/forms.mjs`)
- `npx vitest run tests/unit/f166-api-mobile-credenciamento.test.ts tests/unit/f83-fixtures-sem-residuo.test.ts tests/unit/f96-arquitetura-pool-payload-hidratacao-e-fronteira.test.ts`: **20/20 passando** (3 arquivos)
- `npx vitest run tests/integration/f166-mobile-api-credenciamento.test.ts`: **2/2 passando** (Postgres real + `STAFF` escopo `EVENT` + sync `[OUT, IN]` + replay + fechar-sessoes)
- `docker compose --profile app up -d --build web`: build Next.js 16 listando todas as 4 novas rotas `/credenciamento/*` e container saudável
- Probe HTTP real `GET http://localhost:3000/api/mobile/v1/t/ufba-demo/credenciamento/contexto`: **HTTP 401** com JSON `{"ok":false,"version":"v1","error":{"code":"UNAUTHORIZED",...}}`

---

## 7. Comandos Operacionais

```bash
npm run typecheck
npm run lint
npx vitest run tests/unit/f166-api-mobile-credenciamento.test.ts tests/unit/f83-fixtures-sem-residuo.test.ts tests/unit/f96-arquitetura-pool-payload-hidratacao-e-fronteira.test.ts
npx vitest run tests/integration/f166-mobile-api-credenciamento.test.ts
docker compose --profile app up -d --build web
```

---

## 8. Dívidas Técnicas e Pontos de Atenção

- Nenhuma dívida nova aberta; **36 dívidas abertas** mantidas.
- Próximo passo do roadmap Flutter: **Etapa 4** — especificação OpenAPI 3.1 (`/api/mobile/v1/openapi.json`) e suíte de contrato/segurança completa da API Mobile.

---

## 9. Checklist de Aceite

- [x] `src/domain/mobile/mobile-checkin-rules.ts` puro com parser de leitura, lote ordenado (`<= 200`), fechamento e mapeamento `CONFLICT`
- [x] 4 rotas REST em `/api/mobile/v1/t/[tenantSlug]/credenciamento/{contexto,ler,sync,fechar-sessoes}` com `force-dynamic` e `allowedScopes: ['TENANT', 'EVENT']`
- [x] Testes unitários (`f166`: 7) e integração real (`f166`: 2) verdes sem resíduo no banco (`f83` OK)
- [x] Container `eventflow-web` reconstruído e probe HTTP real `401` confirmado
- [x] `AGENTS.md` (< 64.800 bytes), `README.md`, `docs/fases-historico.md` e `f79` sincronizados
