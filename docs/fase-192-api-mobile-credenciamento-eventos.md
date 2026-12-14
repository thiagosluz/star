# FASE 192 — API Mobile v1 (`credenciamento/eventos` por permissão de operador)

## 1. Sumário Executivo

Esta fase adiciona o endpoint dedicado `GET /api/mobile/v1/t/[tenantSlug]/credenciamento/eventos` para que o coletor móvel (`koveno-mobile`) liste exatamente os eventos em que o operador autenticado possui permissão `registration:checkin` (escopo `TENANT` ou `EVENT`), eliminando o acoplamento do módulo de credenciamento ao endpoint público de eventos do participante (`/eventos`).

| Entrega | Como ficou |
|---|---|
| Regra pura de escopo de eventos | `resolveAuthorizedCheckinEventsScope(principal, now)` em `src/domain/mobile/mobile-checkin-rules.ts` |
| Endpoint REST dedicado | `GET /api/mobile/v1/t/[tenantSlug]/credenciamento/eventos?limite=` sob `guardMobileTenantRoute` (`REGISTRATION_CHECKIN`, `TENANT`/`EVENT`) + `withTenant` |
| Contrato OpenAPI 3.1.0 | `mobile-openapi-spec.ts` atualizado para **19 operações** em **18 rotas operacionais**, verificado por `f167` |
| Testes unitários | `tests/unit/f192-api-mobile-credenciamento-eventos.test.ts` (3 cenários: escopo `TENANT`, escopo `EVENT` com filtro de revogadas/sem permissão, e ausência de permissão) |

### Números da fase

| Medida | Antes | Depois |
|---|---|---|
| Operações OpenAPI Mobile v1 | 18 | **19** (`18` rotas operacionais em disco) |
| Testes novos | — | **+3** unitários em `tests/unit/f192-api-mobile-credenciamento-eventos.test.ts` |
| ADRs | 690 | **691** (`ADR-691`) |

---

## 2. O problema mais difícil e o que ele definiu

Um operador de balcão pode ter papel de instituição (`OWNER`, `ADMIN`, `ORGANIZER` — escopo `TENANT`) ou papel restrito a um único evento (`CHECKIN_STAFF` — escopo `EVENT`). Usar `GET .../eventos` (público do participante) expunha eventos onde o monitor não podia operar e omitia eventos em pré-publicação/rascunho que o staff precisava testar antes da abertura.

Extrair `resolveAuthorizedCheckinEventsScope` para o domínio puro garantiu que a filtragem respeite `isAssignmentActive` (expiração e revogação) e `can(principal, REGISTRATION_CHECKIN)` antes da consulta sob `withTenant`.

---

## 3. Decisão técnica (ADR-691)

### ADR-691 — Endpoint dedicado `credenciamento/eventos` filtrado por RBAC efetivo

- **Contexto:** O `CheckinController` do app Flutter dependia do repositório de participante (`/eventos`) para listar os eventos operáveis.
- **Decisão:** Expor `GET /api/mobile/v1/t/[tenantSlug]/credenciamento/eventos` aplicando `guardMobileTenantRoute` com `PERMISSIONS.REGISTRATION_CHECKIN` (`TENANT` | `EVENT`) e filtrando `tx.event.findMany` pelo escopo resolvido em `resolveAuthorizedCheckinEventsScope`, excluindo apenas eventos `CANCELLED` e `deletedAt != null`.
- **Justificativa:** Desacopla os módulos Participante e Credenciamento no cliente móvel e garante isolamento por evento para equipes temporárias.
- **Consequências:** A especificação OpenAPI passa para 19 operações (`f167`).

---

## 4. Evidência de verificação

- `npm run lint` → 0 erros, 0 warnings
- `npm run typecheck` → 0 erros
- `npm run build` → `Compiled successfully` com `/api/mobile/v1/t/[tenantSlug]/credenciamento/eventos` listado
- `npm run db:verify` → `Contrato íntegro.`
- `npm run db:verify:isolation` → `9/9 verificações passaram.`
- `npm run db:partitions` → partições em dia

---

## 5. Checklist de aceite

- [x] `resolveAuthorizedCheckinEventsScope` puro e testado em `tests/unit/f192-api-mobile-credenciamento-eventos.test.ts`
- [x] `GET /api/mobile/v1/t/[tenantSlug]/credenciamento/eventos` sob `guardMobileTenantRoute` + `withTenant`
- [x] OpenAPI 3.1.0 e catraca `f167` atualizados (19 operações / 18 rotas)
- [x] `CheckinController` no `koveno-mobile` conectado ao novo endpoint
