# FASE 165 — Etapa 2 da API Mobile (Flutter): Endpoints REST do Papel Participante

## 1. Sumário Executivo

Esta fase entrega a **Etapa 2 do roadmap do aplicativo Flutter**, expondo **8 endpoints REST versionados** sob `/api/mobile/v1/t/[tenantSlug]/...` dedicados à jornada completa do papel **Participante** (`eventos`, `minhas-inscricoes`, `minha-agenda`, `meu-cracha` com o verso giratório da FASE 163, `certificados`, `minhas-mensagens` + marcação de lida e `gamificacao`), sem duplicar regras de negócio nem migrar o banco de dados.

### Entregas

| Área | Artefato | Finalidade |
|---|---|---|
| Domínio | `src/domain/mobile/mobile-participant-rules.ts` | Parsers puros de query (`parseMobileEventIdParam`, `parseMobileRequiredEventIdParam`, `parseMobileLimitParam`, `parseMobilePageParam`), `mapCredentialErrorToMobileCode` e `buildMobileCertificateDownloadPath` |
| Eventos | `src/app/api/mobile/v1/t/[tenantSlug]/eventos/route.ts` | `GET` paginado de eventos públicos da instituição via `listPublicEvents`, enriquecido com `registered` e `registeredEventIds` |
| Inscrições | `src/app/api/mobile/v1/t/[tenantSlug]/minhas-inscricoes/route.ts` | `GET` das próprias inscrições (`PERMISSIONS.REGISTRATION_READ_OWN`) via `listMyRegistrations`, com filtro opcional `?evento=<uuid>` |
| Minha Agenda | `src/app/api/mobile/v1/t/[tenantSlug]/minha-agenda/route.ts` | `GET ?evento=<uuid>` (`PERMISSIONS.REGISTRATION_READ_OWN`) via `getMyAgenda`, omitindo `onlineRooms`/`eventOnlineUrl` brutos (`ADR-577`) |
| Meu Crachá | `src/app/api/mobile/v1/t/[tenantSlug]/meu-cracha/route.ts` | `GET ?evento=<uuid>` (`PERMISSIONS.REGISTRATION_READ_OWN`) via `getOwnCredential`, emitindo/retornando `code`, `qrPayload`, `category`, `theme` e `badgeBack` |
| Certificados | `src/app/api/mobile/v1/t/[tenantSlug]/certificados/route.ts` | `GET` (`PERMISSIONS.CERTIFICATE_READ_OWN`) via `listCertificates`, com `downloadPath` apontando para `/api/certificados/[code]/arquivo` |
| Mensagens | `src/app/api/mobile/v1/t/[tenantSlug]/minhas-mensagens/route.ts` e `[messageId]/ler/route.ts` | `GET` (`listOwnMessages`) e `POST` (`markMessageRead`) autorizados por posse do `userId` autenticado + validação UUID |
| Gamificação | `src/app/api/mobile/v1/t/[tenantSlug]/gamificacao/route.ts` | `GET` (`PERMISSIONS.XP_READ_OWN`) retornando `profile` (`getXpProfile`) e `missions` (`listMissions`) em paralelo |
| Testes | `tests/unit/f165-api-mobile-participante.test.ts` (14), `tests/integration/f165-mobile-api-participante.test.ts` (6) | Domínio puro, catracas estruturais das 8 rotas e integração real contra Postgres + `Authorization: Bearer` |

### Números da fase

- **Arquivos criados:** 11 (1 domínio, 8 rotas REST, 1 unitário, 1 integração — além deste documento)
- **Arquivos alterados:** índices (`AGENTS.md`, `README.md`, `docs/fases-historico.md`, `tests/unit/f79-fases-no-arquivo-certo.test.ts`)
- **Migrações Prisma:** 0
- **Testes adicionados:** +14 Vitest (unitários/catraca) + +6 Vitest (integração contra PostgreSQL real)
- **ADRs:** `ADR-576` … `ADR-577`

---

## 2. O Problema Mais Difícil da Fase

Expor toda a leitura da área do participante em uma API REST stateless **sem abrir uma segunda régua de negócio** e **sem vazar projeções pensadas apenas para Server Components**: o serviço `getMyAgenda` retorna intencionalmente `onlineRooms` e `eventOnlineUrl` brutos para a página SSR projetar a visibilidade da transmissão ao vivo, de modo que repassar `...agenda` direto no JSON exporia links privados para qualquer usuário com a rota aberta.

---

## 3. Decisões Técnicas

- **Adaptadores finos sobre `src/lib/**`:** todas as 8 rotas apenas autenticam/autorizam via `guardMobileTenantRoute`, validam UUIDs e paginação/limite no domínio (`mobile-participant-rules.ts`) e delegam aos mesmos serviços das páginas Next.js (`listPublicEvents`, `listMyRegistrations`, `getMyAgenda`, `getOwnCredential`, `listCertificates`, `listOwnMessages`, `markMessageRead`, `getXpProfile`, `listMissions`).
- **Download seguro de certificados:** em vez de gerar URLs públicas anônimas no MinIO ou duplicar streaming de PDF, a rota `/certificados` devolve `downloadPath: /api/certificados/<código>/arquivo` apenas quando `hasFile === true`.

---

## 4. ADRs

### ADR-576 — Rotas REST do Participante (`/api/mobile/v1/t/[tenantSlug]/...`) como Adaptadores Finos sobre Serviços Existentes

- **Contexto:** O cliente Flutter precisa ler eventos, inscrições, agenda, crachá virtual (frente QR + verso `badgeBack`), certificados, recados e gamificação com token Bearer e envelope JSON uniforme.
- **Decisão:** Implementar os 8 Route Handlers delegando integralmente para os serviços existentes em `src/lib/**`, todos protegidos por `guardMobileTenantRoute` (`401 → 404 → 403`) e validados com `isUuid` antes de consultar o banco.
- **Consequências:** Zero divergência entre web e mobile, zero duplicação de SQL/regras de RLS e zero migração de schema.

### ADR-577 — Omissão Deliberada de `onlineRooms` e `eventOnlineUrl` Brutos em `GET /minha-agenda`

- **Contexto:** `getMyAgenda` (`src/lib/events/agenda-service.ts`) inclui `onlineRooms` e `eventOnlineUrl` brutos no objeto retornado para a página SSR aplicar `online-room-rules.ts` por tipo de inscrição/equipe.
- **Decisão:** Extrair explicitamente apenas `{ eventId, eventSlug, eventTitle, timezone, entries, clashes, counts }` no payload JSON da API Mobile v1, mantendo essa invariante travada na catraca `f165` e no teste de integração.
- **Consequências:** Nenhum link restrito de transmissão ao vivo vaza em clientes REST antes de um endpoint dedicado de sala online avaliar a elegibilidade do participante.

---

## 5. Lições Aprendidas

| Sintoma | Causa Raiz | Correção |
|---|---|---|
| Asserção inicial em `f165` leu `badgeBack.foil` / `wifiSsid` como `undefined` | Os campos reais de `BadgeBackConfig` (`badge-back-rules.ts`, FASE 163) são `style: 'THEME_GRADIENT'`, `foilEffect`, `wifiNetwork` e `infoNote` | Ajuste da fixture e asserções na suíte de integração contra o contrato real de `BadgeBackConfig` |

---

## 6. Evidência de Verificação

- `npm run typecheck`: **0 erros**
- `npm run lint`: **0 erros** (1 warning pré-existente em `.dsh-analysis/forms.mjs`)
- `npx vitest run tests/unit/f165-api-mobile-participante.test.ts tests/unit/f83-fixtures-sem-residuo.test.ts tests/unit/f96-arquitetura-pool-payload-hidratacao-e-fronteira.test.ts`: **27/27 passando** (3 arquivos)
- `npx vitest run tests/integration/f165-mobile-api-participante.test.ts`: **6/6 passando** (Postgres real + Bearer Auth + isolamento B)
- `docker compose --profile app up -d --build web`: build Next.js 16 listando todas as 8 novas rotas `/api/mobile/v1/t/[tenantSlug]/*` e container saudável
- Probe HTTP real `GET http://localhost:3000/api/mobile/v1/t/ufba-demo/meu-cracha` sem credencial: **HTTP 401** com payload JSON `{"ok":false,"version":"v1","error":{"code":"UNAUTHORIZED",...}}`

---

## 7. Comandos Operacionais

```bash
npm run typecheck
npm run lint
npx vitest run tests/unit/f165-api-mobile-participante.test.ts tests/unit/f83-fixtures-sem-residuo.test.ts tests/unit/f96-arquitetura-pool-payload-hidratacao-e-fronteira.test.ts
npx vitest run tests/integration/f165-mobile-api-participante.test.ts
docker compose --profile app up -d --build web
```

---

## 8. Dívidas Técnicas e Pontos de Atenção

- Nenhuma dívida nova aberta; **36 dívidas abertas** mantidas.
- Próximo passo do roadmap Flutter: **Etapa 3 (FASE 166)** — endpoints REST de **Credenciamento & Frequência** (`/credenciamento/contexto`, `/credenciamento/ler`, `/credenciamento/sync` em lote offline e `/credenciamento/fechar-sessoes`).

---

## 9. Checklist de Aceite

- [x] Regras puras em `src/domain/mobile/mobile-participant-rules.ts` sem imports de Next/Prisma
- [x] 8 endpoints REST operacionais sob `/api/mobile/v1/t/[tenantSlug]/...` com `force-dynamic`, `guardMobileTenantRoute` e envelope `v1`
- [x] `GET /minha-agenda` omite `onlineRooms` / `eventOnlineUrl` brutos (`ADR-577`)
- [x] `GET /meu-cracha` expõe QR Code + `badgeBack` completo da FASE 163
- [x] Testes unitários/catraca (`f165`: 14) e integração Postgres real (`f165`: 6) verdes sem resíduo (`f83` OK)
- [x] Container `eventflow-web` reconstruído e probe HTTP real `401` confirmado
- [x] `AGENTS.md` (< 64.800 bytes), `README.md`, `docs/fases-historico.md` e `f79` sincronizados
