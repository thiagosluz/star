# FASE 167 — Etapa 4 da API Mobile (Flutter): Especificação OpenAPI 3.1.0 e Suíte de Contrato & Segurança

## 1. Sumário Executivo

Esta fase entrega a **Etapa 4 do roadmap do aplicativo Flutter**, publicando a especificação oficial **OpenAPI 3.1.0** em `GET /api/mobile/v1/openapi.json` para geração de clientes Dart (`openapi-generator` / `swagger_parser` / `dio`) e blindando toda a superfície `/api/mobile/v1/**` com uma **catraca bidirecional Spec × Disco** e checagens de segurança automatizadas.

### Entregas

| Área | Artefato | Finalidade |
|---|---|---|
| Domínio | `src/domain/mobile/mobile-openapi-spec.ts` | Construtor puro `buildMobileOpenApiSpec` (OpenAPI `3.1.0`, `bearerAuth`, envelopes, schemas do verso do crachá e sync offline `maxItems: 200`, 13 operações) + `listMobileOpenApiOperationKeys` |
| Endpoint | `src/app/api/mobile/v1/openapi.json/route.ts` | `GET /api/mobile/v1/openapi.json` (`force-dynamic`, `Cache-Control: public, max-age=300`, `X-Koveno-Mobile-Api: v1`) |
| Contrato & Segurança | `tests/unit/f167-api-mobile-openapi-e-contrato.test.ts` | **4 testes**: validade do schema `3.1.0`, endpoint HTTP `200`, **catraca bidirecional Spec × Disco** (13 operações 1:1) e invariantes de segurança (`force-dynamic`, guarda auth, envelope e zero `adminPrisma` nas 12 rotas `/t/[tenantSlug]/**`) |

### Números da fase

- **Arquivos criados:** 3 (1 domínio, 1 rota API, 1 suíte de contrato/segurança — além deste documento)
- **Arquivos alterados:** índices (`AGENTS.md`, `README.md`, `docs/fases-historico.md`, `tests/unit/f79-fases-no-arquivo-certo.test.ts`)
- **Migrações Prisma:** 0
- **Testes adicionados:** +4 Vitest (contrato, catraca bidirecional Spec × Disco e segurança)
- **ADRs:** `ADR-580` … `ADR-581`

---

## 2. O Problema Mais Difícil da Fase

Evitar o **drift silencioso entre código e contrato**: especificações OpenAPI mantidas à mão rapidamente ficam defasadas quando uma nova rota é adicionada ou um método HTTP muda, fazendo o cliente Flutter gerar código incompatível em produção.

---

## 3. Decisões Técnicas

- **OpenAPI `3.1.0` como função pura do domínio:** consome diretamente `MOBILE_API_VERSION` (`v1`) e `MOBILE_SYNC_MAX_BATCH` (`200`) sem duplicar constantes e sem depender de Next.js/Prisma.
- **Publicação aberta do schema (somente metadados):** `/api/mobile/v1/openapi.json` é público sem segredos para permitir codegen local e em CI; todas as 13 rotas operacionais continuam exigindo `bearerAuth`.

---

## 4. ADRs

### ADR-580 — Especificação OpenAPI 3.1.0 Gerada no Domínio e Servida em `GET /api/mobile/v1/openapi.json`

- **Contexto:** A Etapa 5 (repositório cliente Flutter) depende de contrato tipado cobrindo `/me`, os 8 endpoints do Participante e os 4 endpoints de Credenciamento/Sync.
- **Decisão:** Centralizar o documento OpenAPI `3.1.0` em `src/domain/mobile/mobile-openapi-spec.ts` reaproveitando as constantes do domínio (`MOBILE_API_VERSION`, `MOBILE_SYNC_MAX_BATCH`) e expô-lo via `GET /api/mobile/v1/openapi.json`.
- **Consequências:** O aplicativo Flutter consegue gerar DTOs e clientes HTTP tipados diretamente da URL do ambiente em desenvolvimento ou staging.

### ADR-581 — Catraca Bidirecional Spec × Disco e Invariantes de Segurança da API Mobile v1

- **Contexto:** Novas rotas mobile futuras precisam preservar obrigatoriamente `force-dynamic`, autenticação Bearer/tenant, envelope `v1`, isolamento sem `adminPrisma` nas rotas de tenant e documentação imediata no OpenAPI.
- **Decisão:** `f167-api-mobile-openapi-e-contrato.test.ts` varre `src/app/api/mobile/v1/**`, compara o conjunto exato `"METHOD /path"` no disco com `listMobileOpenApiOperationKeys` (falhando tanto rota não documentada quanto spec órfã) e impõe as guardas em 100% dos arquivos.
- **Consequências:** Nenhuma rota da API Mobile v1 nasce sem documentação no contrato nem sem proteção RBAC/RLS.

---

## 5. Lições Aprendidas

| Sintoma | Causa Raiz | Correção |
|---|---|---|
| Nenhuma divergência entre Spec × Disco detectada na varredura inicial | Todas as 13 rotas entregues nas FASES 164–166 seguiram exatamente o mesmo padrão `[tenantSlug]` e `mobileJsonOk` | Catraca `f167` passa a proteger todas as evoluções da v1 |

---

## 6. Evidência de Verificação

- `npm run typecheck`: **0 erros**
- `npm run lint`: **0 erros** (1 warning pré-existente em `.dsh-analysis/forms.mjs`)
- `npx vitest run tests/unit/f167-api-mobile-openapi-e-contrato.test.ts tests/unit/f79-fases-no-arquivo-certo.test.ts tests/unit/f83-fixtures-sem-residuo.test.ts tests/unit/f96-arquitetura-pool-payload-hidratacao-e-fronteira.test.ts tests/unit/f119-previa-api-paginacao-midia-modularizacao-e-dividas.test.ts`: **29/29 passando** (`5` arquivos)
- `docker compose --profile app up -d --build web`: build Next.js 16 listando `/api/mobile/v1/openapi.json` e container saudável
- Probe HTTP real `GET http://localhost:3000/api/mobile/v1/openapi.json`: **HTTP 200** com `x-koveno-mobile-api: v1` e JSON `"openapi":"3.1.0"`

---

## 7. Comandos Operacionais

```bash
npm run typecheck
npm run lint
npx vitest run tests/unit/f167-api-mobile-openapi-e-contrato.test.ts tests/unit/f79-fases-no-arquivo-certo.test.ts tests/unit/f83-fixtures-sem-residuo.test.ts tests/unit/f96-arquitetura-pool-payload-hidratacao-e-fronteira.test.ts tests/unit/f119-previa-api-paginacao-midia-modularizacao-e-dividas.test.ts
docker compose --profile app up -d --build web
curl -s http://localhost:3000/api/mobile/v1/openapi.json
```

---

## 8. Dívidas Técnicas e Pontos de Atenção

- Nenhuma dívida nova aberta; **36 dívidas abertas** mantidas.
- Próximo passo do roadmap: **Etapa 5** — criação/conexão do projeto cliente **Flutter** apontando para `/api/mobile/v1/openapi.json`.

---

## 9. Checklist de Aceite

- [x] `src/domain/mobile/mobile-openapi-spec.ts` gerando OpenAPI `3.1.0` válido com todas as 13 operações e `bearerAuth`
- [x] `GET /api/mobile/v1/openapi.json` operacional no Next.js e no container `web`
- [x] Catraca bidirecional Spec × Disco + invariantes de segurança (`f167`: 4 testes) 100% verdes
- [x] `AGENTS.md` (< 64.800 bytes), `README.md`, `docs/fases-historico.md` e `f79` sincronizados
