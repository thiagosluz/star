# FASE 193 — API Mobile v1 (Álbum de Cartas: Destaque, Troca de Repetidas e Compartilhamento)

## 1. Sumário Executivo

Esta fase expande a **API Mobile v1** (`/api/mobile/v1`) para dar paridade funcional completa ao álbum de cartas colecionáveis no `koveno-mobile` (Sprint 5), expondo arte/foil/destaque/verso em `GET .../gamificacao` e três operações dedicadas sobre cartas conquistadas (`destacar`, `trocar` e `compartilhar`) reaproveitando 100% os serviços canônicos de gamificação.

| Entrega | Como ficou |
|---|---|
| Álbum enriquecido em `GET .../gamificacao` | `album.cards` passa a incluir `userCardId`, `lore`, `imageUrl`, `backUrl`, `isFoil`, `isHolo`, `isPinned`, `plainQuantity`, `howToEarn`, `earnedFrom` e `grantedAt` |
| Destacar carta (`POST .../cartas/[userCardId]/destacar`) | Chama `setCardPinned` com validação de UUID e limite máximo de 3 destaques (`PIN_LIMIT → CONFLICT`) |
| Trocar repetidas (`POST .../cartas/[userCardId]/trocar`) | Chama `tradeDuplicates` aceitando `mode: 'XP' \| 'FOIL'` (`NOT_ENOUGH → CONFLICT`) |
| Compartilhar carta (`POST .../cartas/[userCardId]/compartilhar`) | Chama `ensureCardShareLink` devolvendo a URL pública da carta |
| OpenAPI 3.1.0 e catracas | `mobile-openapi-spec.ts` atualizado para **22 operações** em **21 rotas operacionais**, verificado por `f167`, `f76` (`ROTAS_MOVEIS`) e `f193` |

### Números da fase

| Medida | Antes | Depois |
|---|---|---|
| Operações OpenAPI Mobile v1 | 19 | **22** (`21` rotas operacionais em disco) |
| Testes novos | — | **+2** unitários em `tests/unit/f193-api-mobile-cartas.test.ts` + cobertura em `f167` e `f76` |
| ADRs | 691 | **692** (`ADR-692`) |

---

## 2. Decisão técnica (ADR-692)

### ADR-692 — Ações do álbum mobile endereçadas por `userCardId` sobre os serviços canônicos

- **Contexto:** O álbum mobile só recebia metadados básicos e não permitia destacar, trocar cópias repetidas ou compartilhar o link público da carta.
- **Decisão:** Expor `userCardId` no payload do álbum e endereçar `destacar`, `trocar` e `compartilhar` diretamente por `[userCardId]` com `parseMobileRequiredUuidParam` + `guardMobileTenantRoute` (`XP_READ_OWN`), delegando integralmente a `setCardPinned`, `tradeDuplicates` e `ensureCardShareLink`.
- **Justificativa:** Evita duplicação de regras (teto de 3 destaques, custo de 3 repetidas e geração/reuso de link público).
- **Consequências:** Contrato OpenAPI passa para 22 operações (`f167`) e as 3 rotas entram em `ROTAS_MOVEIS` (`f76`).

---

## 3. Evidência de verificação

- `npm run lint` → 0 erros, 0 warnings
- `npm run typecheck` → 0 erros
- `npm run build` → `Compiled successfully` com as 3 novas rotas `/api/mobile/v1/.../cartas/...`
- `npm run db:verify` → `Contrato íntegro.`
- `npm run db:verify:isolation` → `9/9 verificações passaram.`
- `npm run db:partitions` → partições em dia

---

## 4. Checklist de aceite

- [x] `GET .../gamificacao` com `userCardId`, `imageUrl`, `isFoil`, `isPinned`, `plainQuantity`, `howToEarn`, `earnedFrom` e `lore`
- [x] `POST .../gamificacao/cartas/[userCardId]/destacar`, `trocar` e `compartilhar`
- [x] OpenAPI 3.1.0 (22 operações / 21 rotas), `f167`, `f76` e `f193` verdes
- [x] Álbum colecionável 3D no `koveno-mobile` (Sprint 5) integrado e testado
