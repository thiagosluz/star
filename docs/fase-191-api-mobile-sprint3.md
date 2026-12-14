# FASE 191 — API Mobile v1 (Sprint 3: Busca no Balcão, Álbum/Resgate e Programação)

## 1. Sumário Executivo

Esta fase expande a **API Mobile v1** (`/api/mobile/v1`) para fechar o ciclo completo da Sprint 3 do aplicativo Flutter (`koveno-mobile`), permitindo que a equipe busque participantes por nome, e-mail ou código sem depender do QR Code, e que o participante explore a programação completa do evento, favorite atividades, visualize sua coleção de cartas e resgate missões diretamente no celular.

| Entrega | Como ficou |
|---|---|
| Busca de participantes no balcão | `GET /api/mobile/v1/t/[tenantSlug]/credenciamento/buscar?evento=&q=&limite=` validando `q` (`parseMobileCheckinSearchQuery`, mínimo 2 caracteres) e reutilizando `listCredentialRoster` |
| Álbum de cartas em Gamificação | `GET /api/mobile/v1/t/[tenantSlug]/gamificacao` passa a incluir `album` (`summary`, `hiddenSecrets`, `cards`) via `getAlbum` em paralelo com `getXpProfile` e `listMissions` |
| Resgate de missões no app | `POST /api/mobile/v1/t/[tenantSlug]/gamificacao/missoes/[taskDefinitionId]/resgatar` usando `claimMission` com guarda `XP_READ_OWN` e tradução de erro `NOT_CLAIMABLE → CONFLICT` |
| Programação completa e favoritos | `GET /api/mobile/v1/t/[tenantSlug]/eventos/[eventId]/atividades` (somente eventos públicos e atividades não-`DRAFT`, sem expor URLs de sala online) + `POST` e `DELETE /api/mobile/v1/t/[tenantSlug]/minha-agenda/favoritos/[activityId]` usando `favoriteActivity`/`unfavoriteActivity` |
| Contrato OpenAPI 3.1 e catracas | `mobile-openapi-spec.ts` atualizado para **18 operações** em **17 rotas operacionais**, acompanhado pelas catracas `f167` (Spec × Disco) e `f76` (`ROTAS_MOVEIS`) |

### Números da fase

| Medida | Antes | Depois |
|---|---|---|
| Operações OpenAPI Mobile v1 | 13 | **18** (`17` rotas operacionais em disco) |
| Testes novos | — | **+3** unitários em `tests/unit/f191-api-mobile-sprint3.test.ts` + cobertura em `f167` e `f76` |
| ADRs | 689 | **690** (`ADR-690`) |

---

## 2. O problema mais difícil e o que ele definiu

Todas as novas rotas da API Mobile precisam manter **três catracas simultâneas**: (a) o contrato bidirecional Spec × Disco da FASE 167 (`f167-api-mobile-openapi-e-contrato.test.ts`), (b) a validação pré-consulta de UUIDs da FASE 76 (`f76-catalogo-de-ids.test.ts` em `ROTAS_MOVEIS`) e (c) a regra de domínio de não vazar URLs brutas de transmissão (`onlineUrl`) fora da projeção autorizada (ADR-577).

Centralizar a validação de UUIDs de caminho em `parseMobileRequiredUuidParam` e os mapeamentos de erro (`mapTaskErrorToMobileCode`, `mapFavoriteErrorToMobileCode`) em `src/domain/mobile/mobile-participant-rules.ts` manteve os handlers finos, auditáveis pela catraca `ROTAS_MOVEIS` e coerentes com o envelope `v1`.

---

## 3. Decisões técnicas (ADR-690)

### ADR-690 — Expansão da API Mobile v1 por reuso estrito dos serviços canônicos

- **Contexto:** O aplicativo Flutter (`koveno-mobile`) precisava de busca por nome/e-mail no balcão, coleção de cartas, resgate de missões e exploração/favorito de programação sem duplicar regras de negócio já existentes no painel Web.
- **Decisão:** Expor exatamente 5 operações REST finas em `/api/mobile/v1/t/[tenantSlug]/**` delegando 100% da lógica a `listCredentialRoster`, `getAlbum`, `claimMission`, `favoriteActivity` e `unfavoriteActivity`, com omissão explícita de `onlineUrl` em `eventos/[eventId]/atividades`.
- **Justificativa:** Evita divergência entre regras Web e Mobile (idempotência de favoritos, trava de resgate de missão, filtros de crachá e isolamento `withTenant`/RLS).
- **Consequências:** O contrato OpenAPI passa a 18 operações (`f167`) e as 4 novas rotas entram na lista positiva `ROTAS_MOVEIS` (`f76`).

---

## 4. Lições aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| `tsc --noEmit` acusou `Property 'album' does not exist` e `Property 'id' does not exist on CardView` | `getAlbum` retorna `{ ok: true } & AlbumView` (campos na raiz) e `CardView` expõe `templateId` / `earnedFrom` | Ajuste direto para `albumRes.summary`/`cards` e `card.templateId` |
| `f76-catalogo-de-ids.test.ts` bloqueou as 4 rotas novas | Rotas com `[eventId]`/`[activityId]`/`[taskDefinitionId]`/`?evento=` precisam estar declaradas em `ROTAS_MOVEIS` | Registro das 4 rotas em `ROTAS_MOVEIS` com `parseMobileRequiredUuidParam` / `parseMobileRequiredEventIdParam` |

---

## 5. Evidência de verificação

- `npm run lint` → 0 erros, 0 warnings
- `npm run typecheck` → 0 erros
- `npm test` → 6143/6143 (445 arquivos Vitest)
- `npm run build` → `Compiled successfully` com todas as 5 novas rotas `/api/mobile/v1/...` listadas
- `npm run db:verify` → `Contrato íntegro.`
- `npm run db:verify:isolation` → `9/9 verificações passaram.`
- `npm run db:partitions` → partições em dia

---

## 6. Checklist de aceite

- [x] `GET .../credenciamento/buscar` com busca por nome, e-mail ou código
- [x] `GET .../gamificacao` retornando `album` de cartas + `POST .../missoes/[taskDefinitionId]/resgatar`
- [x] `GET .../eventos/[eventId]/atividades` + `POST`/`DELETE .../minha-agenda/favoritos/[activityId]`
- [x] OpenAPI 3.1.0 atualizado e catracas `f167` / `f76` verdes
- [x] `npm run lint`, `npm run typecheck`, `npm run build`, `db:verify`, `db:verify:isolation` e `db:partitions` aprovados
