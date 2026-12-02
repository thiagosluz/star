# FASE 164 — Etapa 1 da API Mobile (Flutter): Auth Bearer, Guard Multi-Tenant e `GET /api/mobile/v1/me`

## 1. Sumário Executivo

Esta fase entrega a **Etapa 1 do plano de integração para o aplicativo Flutter**, preparando a fundação de autenticação stateless por token (`Authorization: Bearer <token>`), autorização multi-tenant REST e descoberta inicial de instituições e capacidades por papel (**Participante** × **Credenciamento/Frequência**) sem qualquer migração de banco e preservando 100% da autenticação web por cookies.

### Entregas

| Área | Artefato | Finalidade |
|---|---|---|
| Domínio | `src/domain/mobile/mobile-api-rules.ts` | `MOBILE_API_VERSION = 'v1'`, `buildMobileSuccessEnvelope`/`buildMobileErrorEnvelope`, `httpStatusForMobileError`, `extractBearerToken` e `resolveMobileTenantCapabilities` (`canParticipate`, `canCheckin`, `isEventStaff`) derivado de `can()` |
| Autenticação | `src/lib/auth/auth.ts` | Habilitação do plugin oficial `bearer()` do Better Auth antes de `nextCookies()` |
| Guard REST | `src/lib/auth/guard-mobile-api.ts` | `mobileJsonOk`, `mobileJsonError`, `authenticateMobileRequest` e `guardMobileTenantRoute` na ordem contratual: `Bearer/sessão (401) → tenant ativo (404/403) → vínculo ativo (403) → loadPrincipal + can() (403)` |
| Endpoint | `src/app/api/mobile/v1/me/route.ts` | `GET /api/mobile/v1/me` (`force-dynamic`, `Cache-Control: no-store`, `X-Koveno-Mobile-Api: v1`) retornando usuário, instituições ativas, papéis vigentes e `capabilities` para o Flutter montar o app por papel |
| Testes | `tests/unit/f164-api-mobile-fundacao-bearer-e-me.test.ts` (5), `tests/integration/f164-mobile-api-me-e-guard.test.ts` (3) | Domínio puro, catracas estruturais e integração real contra PostgreSQL + `auth.handler` com token `set-auth-token` e bloqueio/liberação RBAC |

### Números da fase

- **Arquivos criados:** 5 (1 domínio, 1 guard, 1 rota API, 1 unitário, 1 integração — além deste documento)
- **Arquivos alterados:** 1 (`src/lib/auth/auth.ts`) + índices (`AGENTS.md`, `README.md`, `docs/fases-historico.md`, `tests/unit/f79-fases-no-arquivo-certo.test.ts`)
- **Migrações Prisma:** 0
- **Testes adicionados:** +5 Vitest (unitários) + +3 Vitest (integração contra PostgreSQL real)
- **ADRs:** `ADR-574` … `ADR-575`

---

## 2. O Problema Mais Difícil da Fase

Garantir que o aplicativo Flutter possa autenticar via **`Authorization: Bearer <token>`** sem abrir uma segunda fonte de sessões nem quebrar a autenticação web existente via cookies (`nextCookies()`), e derivar as capacidades (`canParticipate`, `canCheckin`, `isEventStaff`) exclusivamente pela mesma régua RBAC da aplicação (`can()` + `PERMISSIONS.REGISTRATION_CHECKIN` / `PERMISSIONS.REGISTRATION_READ_OWN`).

---

## 3. Decisões Técnicas

- **Plugin `bearer()` nativo do Better Auth antes de `nextCookies()`:** o cliente mobile usa o próprio endpoint `/api/auth/sign-in/email`, lê o token emitido em `set-auth-token` e passa a enviar `Authorization: Bearer <token>`; `nextCookies()` continua sendo o último plugin para preservar cookies assinados na web.
- **Capacidade por papel derivada de `can()` (`resolveMobileTenantCapabilities`):** um voluntário com `STAFF` apenas no escopo `EVENT` (sem `PARTICIPANT` na instituição) recebe `canParticipate: false, canCheckin: true, isEventStaff: true` — evitando exibir telas de participante para quem só foi convidado para a portaria.

---

## 4. ADRs

### ADR-574 — Fundação HTTP/Auth Mobile v1 sobre Plugin `bearer()` do Better Auth e Envelope Versionado

- **Contexto:** Server Actions do Next.js não oferecem contrato REST estável para clientes Flutter nativos, que não devem depender de cookie jar nem `Origin` web.
- **Decisão:** Ativar o plugin `bearer()` no Better Auth (`auth.ts`, antes de `nextCookies()`) e padronizar toda a árvore `/api/mobile/v1/**` sobre `mobile-api-rules.ts` (`{ ok, version: 'v1', data | error }`, `Cache-Control: no-store`, `X-Koveno-Mobile-Api: v1`).
- **Consequências:** Zero migração de banco, revogação de sessão imediata (`sessions` compartilhada com a web) e contrato uniforme para geração de clientes Dart no Flutter.

### ADR-575 — `guardMobileTenantRoute` e `GET /api/mobile/v1/me` com Descoberta de Capacidades RBAC por Papel

- **Contexto:** O app Flutter atende primariamente dois papéis (Participante e Credenciamento/Frequência), podendo o mesmo usuário ter papéis distintos em cada instituição ou apenas em um evento.
- **Decisão:** Centralizar a autorização REST em `guardMobileTenantRoute` (`401 → 404 → 403`) e expor `GET /api/mobile/v1/me` com instituições ativas, papéis vigentes e `capabilities` (`canParticipate`, `canCheckin`, `isEventStaff`) calculadas via `can()`.
- **Consequências:** As Etapas 2 e 3 (rotas REST do Participante e Credenciamento/Sync offline) herdam o mesmo guard multi-tenant em 1 linha.

---

## 5. Lições Aprendidas

| Sintoma | Causa Raiz | Correção |
|---|---|---|
| `tsc` e `f164` acusaram `PERMISSIONS.CHECKIN_RECORD` inexistente | O catálogo canônico em `permissions.ts` nomeia a permissão como `REGISTRATION_CHECKIN` (`'registration:checkin'`) | Corrigido para `PERMISSIONS.REGISTRATION_CHECKIN` em `mobile-api-rules.ts` e na suíte de integração |
| `resolveMobileTenantCapabilities` retornou `canParticipate: false` para `STAFF` isolado em escopo `EVENT` | `REGISTRATION_READ_OWN` requer papel com escopo `TENANT` (`PARTICIPANT` ou papel de equipe institucional) | Confirmado como comportamento correto e testados ambos os perfis (`STAFF` puro de evento vs `PARTICIPANT + STAFF`) em `f164` |

---

## 6. Evidência de Verificação

- `npm run typecheck`: **0 erros**
- `npm run lint`: **0 erros** (1 warning pré-existente em `.dsh-analysis/forms.mjs`)
- `npx vitest run f164 + f83 + f96`: **18/18 passando** (3 arquivos)
- `npx vitest run tests/integration/f164-mobile-api-me-e-guard.test.ts`: **3/3 passando** (contra Postgres real + `auth.handler` com `set-auth-token`)
- `docker compose --profile app up -d --build web`: build Next.js 16 listando `/api/mobile/v1/me` e container saudável
- Probe HTTP real `GET http://localhost:3000/api/mobile/v1/me` sem credencial: **HTTP 401** com payload JSON `{"ok":false,"version":"v1","error":{"code":"UNAUTHORIZED",...}}`

---

## 7. Comandos Operacionais

```bash
npm run typecheck
npm run lint
npx vitest run tests/unit/f164-api-mobile-fundacao-bearer-e-me.test.ts tests/unit/f83-fixtures-sem-residuo.test.ts tests/unit/f96-arquitetura-pool-payload-hidratacao-e-fronteira.test.ts
npx vitest run tests/integration/f164-mobile-api-me-e-guard.test.ts
docker compose --profile app up -d --build web
```

---

## 8. Dívidas Técnicas e Pontos de Atenção

- Nenhuma dívida nova aberta; **36 dívidas abertas** mantidas.
- Próximos passos do roadmap Flutter: **Etapa 2** (endpoints REST do Participante: eventos, agenda, meu crachá, certificados, mensagens e gamificação) e **Etapa 3** (endpoints REST de Credenciamento & Frequência + `/sync` offline em lote).

---

## 9. Checklist de Aceite

- [x] `src/domain/mobile/mobile-api-rules.ts` puro com envelope v1, status HTTP, `extractBearerToken` e `resolveMobileTenantCapabilities`
- [x] Plugin `bearer()` habilitado em `src/lib/auth/auth.ts` antes de `nextCookies()`
- [x] Guard `guardMobileTenantRoute` + `authenticateMobileRequest` em `src/lib/auth/guard-mobile-api.ts`
- [x] Endpoint `GET /api/mobile/v1/me` operacional (`401` sem token, `200` com Bearer + capacidades por papel)
- [x] Testes unitários (`f164`: 5) e integração real (`f164`: 3) verdes sem resíduo no banco (`f83` OK)
- [x] Container `eventflow-web` reconstruído e probe HTTP real `401` confirmado
- [x] `AGENTS.md` (< 64.800 bytes), `README.md`, `docs/fases-historico.md` e `f79` sincronizados
