# FASE 157 — Rodada de Higiene Global (`npm test` 100% Verde) e Fatiamento SRP do `MediaKitEditor`

## 1. Sumário Executivo

A execução diagnóstica da suíte unitária completa (`npm run test:unit`) revelou **17 falhas acumuladas em 11 arquivos de catracas** entre as FASES 140 e 156, além do crescimento de `src/components/sponsors/media-kit-editor.tsx` para **1.419 linhas**. Esta fase zera todas as 17 falhas corrigindo os defeitos reais de código e fatiando o editor de Mídia Kit em 8 subcomponentes SRP (`<= 300` linhas cada).

| Entregável | Arquivo | Status |
|---|---|---|
| Remoção de `withTenant` direto da página pública do evento (`f72`) | `src/lib/events/event-repository.ts`, `src/app/t/[tenantSlug]/(public)/eventos/[eventSlug]/page.tsx` | ✅ |
| Migração de `pesquisa/page.tsx` para `<PageHeader>` (`f78`) | `src/app/t/[tenantSlug]/(public)/eventos/[eventSlug]/pesquisa/page.tsx` | ✅ |
| Validação UUID explícita por parâmetro em `lista-presenca` (`f76`) | `src/app/api/t/[tenantSlug]/programacao/lista-presenca/route.ts` | ✅ |
| Extração de `SegmentConfirmationCard` reduzindo `segments-panel.tsx` para `<= 520`L (`f121`) | `src/components/communication/segment-confirmation-card.tsx`, `src/components/communication/segments-panel.tsx` | ✅ |
| Higiene de `certificate-service.ts` (`< 1650`L) + sincronia documental `I8` (`f119`) | `src/lib/certificates/certificate-service.ts`, `README.md` | ✅ |
| Atualização das âncoras legítimas das catracas (`f61`, `f76`, `f77`, `f78`, `f97`, `f107`, `f109`, `f131`) | `tests/unit/f*.test.ts` | ✅ |
| Fatiamento SRP de `MediaKitEditor` (`1419 → 342`L) em 8 subcomponentes `<= 300`L | `src/components/sponsors/media-kit/*.tsx`, `src/components/sponsors/media-kit-editor.tsx` | ✅ |
| Catraca SRP da FASE 157 (3 testes) | `tests/unit/f157-higiene-e-midiakit-srp.test.ts` | ✅ |

**Números da fase:** 10 arquivos novos (8 subcomponentes + `segment-confirmation-card.tsx` + catraca F157) · 0 migrações · +3 testes Vitest · 17 falhas unitárias zeradas · 1 ADR (`ADR-563`).

---

## 2. O Problema Mais Difícil

Distinguir, entre as 17 falhas encontradas no `npm run test:unit`, o que era **defeito real de código** (como `withTenant` aberto direto em `eventos/[eventSlug]/page.tsx`, `<h1>` próprio em `pesquisa/page.tsx`, `segments-panel.tsx` estourando 520 linhas e `README.md` §10/§12 desatualizado na catraca `I8`) do que era **âncora legítima de crescimento** (ex.: `EVENT_AREAS` `19 → 21`, `PAGINAS` `123 → 134`, `f76` `41 → 47` páginas e `12 → 16` rotas), sem afrouxar nenhuma proteção estrutural.

---

## 3. Decisões Técnicas

- **Correção na raiz antes de atualizar catraca:** movemos `getViewerEventRegistrationStatus` para `event-repository.ts`, migramos `pesquisa/page.tsx` para `<PageHeader>`, separamos as guardas `isUuid(eventId)` e `isUuid(activityId)` em `lista-presenca/route.ts` e extraímos `SegmentConfirmationCard` de `segments-panel.tsx`.
- **Fatiamento SRP do `MediaKitEditor`:** os 6 formulários de abas + barra superior + rodapé fixo migraram para `src/components/sponsors/media-kit/`, reduzindo `media-kit-editor.tsx` de **1.419 para ~340 linhas** e mantendo todos os 8 subcomponentes abaixo de **300 linhas**, com catraca dedicada em `f157-higiene-e-midiakit-srp.test.ts`.

---

## 4. ADRs

### ADR-563 — Fatiamento SRP do `MediaKitEditor` e Reconciliação de Catracas Globais

- **Contexto:** O editor Split-Screen do Mídia Kit atingiu 1.419 linhas após as FASES 151, 152 e 156, enquanto execuções direcionadas de testes deixaram 17 falhas acumularem em 11 catracas estruturais.
- **Decisão:** Decompor `media-kit-editor.tsx` em 8 subcomponentes focados (`media-kit-top-bar`, `media-kit-sticky-bar` e `media-kit-tab-{profile,metrics,demographics,portfolio,commercial,contact}`) sob `src/components/sponsors/media-kit/`, travando o teto de 300 linhas por submódulo em `f157-higiene-e-midiakit-srp.test.ts`, e zerar todas as 17 falhas da suíte unitária completa.
- **Justificativa:** Reduz o custo cognitivo e de manutenção do editor comercial, restaura o sinal verde da bateria global `npm run test:unit` e preserva integralmente todos os `data-testid` e fluxos E2E das FASES 151, 152 e 156.
- **Consequências:** Toda evolução futura de uma aba do Mídia Kit fica isolada em um arquivo curto e testável, e as catracas `f61`/`f72`/`f76`/`f77`/`f78`/`f119`/`f121` voltam a proteger a árvore sem ruído.

---

## 5. Lições Aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| 17 falhas em 11 catracas descobertas ao rodar `npm run test:unit` completo | Execuções apenas direcionadas por fase deixaram *drift* em catracas globais (`f76`, `f78`, `f119/I8`, `f121`) | Todas as 17 falhas corrigidas na raiz e bateria `npm run test:unit` completa revalidada 100% verde |

---

## 6. Evidência de Verificação

```text
npm run typecheck          → 0 erros
npm run lint               → 0 erros
npm run test:unit          → 229 arquivos · 3770 testes passando (0 falhas)
docker compose --profile app up -d --build web → eventflow/web:local reconstruída
npx playwright test tests/e2e/f151-midiakit-patrocinio.spec.ts tests/e2e/f152-midiakit-pdf-e-propostas.spec.ts tests/e2e/f156-midiakit-ux-salvamento.spec.ts
  → 3 passed
```

---

## 7. Comandos Operacionais

```bash
npm run typecheck
npm run lint
npm run test:unit
docker compose --profile app up -d --build web
npx playwright test tests/e2e/f151-midiakit-patrocinio.spec.ts tests/e2e/f152-midiakit-pdf-e-propostas.spec.ts tests/e2e/f156-midiakit-ux-salvamento.spec.ts
```

---

## 8. Dívidas Técnicas

Nenhuma dívida criada nem quitada nesta fase (**36 dívidas abertas** mantidas).

---

## 9. Checklist de Aceite

- [x] Todas as 17 falhas nos 11 arquivos de catraca corrigidas na raiz.
- [x] `media-kit-editor.tsx` fatiado em 8 subcomponentes SRP (`<= 300` linhas cada) com catraca em `f157-higiene-e-midiakit-srp.test.ts`.
- [x] `npm run typecheck`, `npm run lint` e `npm run test:unit` completo 100% verdes.
- [x] Rebuild Docker `web` e regressão E2E Playwright (`f151`, `f152`, `f156`) 100% verdes.
- [x] Documentação, `AGENTS.md` (< 64.800 bytes), `README.md` (incluindo sincronia `I8`) e `f79` atualizados.
