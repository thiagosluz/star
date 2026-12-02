# FASE 162 — Onda 3: Fatiamento SRP (`platform-forms` & `account-forms`), `<MediaImage />` Responsivo e Regressão de Web Vitals no E2E

## 1. Sumário Executivo

Esta fase entrega a **Onda 3 (Escala & Manutenibilidade Contínua)** do roadmap de React 19 / Next.js 16 e UX:

1. **Fatiamento SRP dos dois maiores monólitos de formulários cliente (`ADR-569`):**
   - `platform-forms.tsx` (`898 → 9` linhas) dividido em 5 submódulos coesos sob `src/components/platform/forms/` (`<= 254` linhas cada).
   - `account-forms.tsx` (`928 → 151` linhas, preservando `AccountSessionsList` + `<AppLink` exigidos por `f96`/`f109`) dividido em 6 submódulos coesos sob `src/components/account/forms/` (`<= 227` linhas cada).
2. **Primitivo `<MediaImage />` responsivo e seguro (`ADR-570`):**
   - Regras puras em `src/domain/ui/media-image-rules.ts` (`sanitizeMediaImageSrc` bloqueando `javascript:`, `//evil.com` e `data:text/html`; `resolveMediaImageLoading` distinguindo `priority` acima da dobra vs `lazy`).
   - Componente Server/Client-safe `src/components/ui/media-image.tsx` reexportado em `@/components/ui` e adotado no logotipo do `AppShell` (`width={40}` `height={40}` `priority`).
3. **Testes de Regressão de Core Web Vitals no Playwright (`ADR-571`):**
   - Budgets canônicos em `src/domain/performance/web-vitals-rules.ts` (`LCP <= 2500ms`, `CLS <= 0.10`, `TTFB <= 1500ms`).
   - Spec `tests/e2e/f162-web-vitals-regression.spec.ts` medindo `LCP`, `CLS` e `TTFB` reais via `PerformanceObserver` nas 3 rotas públicas críticas (`/`, `/para-instituicoes`, `/eventos`) contra o container `eventflow-web`.

### Entregas

| Área | Artefato | Finalidade |
|---|---|---|
| Refatoração SRP | `src/components/platform/forms/*` (5) + `src/components/platform/platform-forms.tsx` | Decomposição de `898 → 9` linhas + 5 submódulos `<= 254`L preservando todos os exports |
| Refatoração SRP | `src/components/account/forms/*` (6) + `src/components/account/account-forms.tsx` | Decomposição de `928 → 151` linhas + 6 submódulos `<= 227`L preservando `f96`/`f109` |
| Domínio (UI) | `src/domain/ui/media-image-rules.ts` | Sanitização de URL de imagem e resolução de atributos `loading`/`decoding`/`fetchPriority` |
| UI | `src/components/ui/media-image.tsx`, `src/components/ui/index.ts`, `src/components/shell/app-shell.tsx` | Primitivo `<MediaImage />` anti-CLS integrado ao `AppShell` |
| Domínio (Perf) | `src/domain/performance/web-vitals-rules.ts` | Budgets oficiais (`LCP <= 2500ms`, `CLS <= 0.10`, `TTFB <= 1500ms`) e `evaluateWebVitalsBudget` |
| Testes | `tests/unit/f162-srp-media-image-e-web-vitals.test.ts` (5), `tests/e2e/f162-web-vitals-regression.spec.ts` (1) | Regras puras, catraca SRP `<= 300`L (13 arquivos) e regressão real de Web Vitals no Chromium |

### Números da fase

- **Arquivos criados:** 16 (11 submódulos SRP, 2 domínios puros, 1 componente UI, 1 unitário, 1 E2E — além deste documento)
- **Arquivos alterados:** 4 (`platform-forms.tsx`, `account-forms.tsx`, `ui/index.ts`, `app-shell.tsx`) + índices (`AGENTS.md`, `README.md`, `docs/fases-historico.md`, `tests/unit/f79-fases-no-arquivo-certo.test.ts`)
- **Migrações Prisma:** 0
- **Testes adicionados:** +5 Vitest (unitários) + 1 Playwright E2E
- **ADRs:** `ADR-569` … `ADR-571`

---

## 2. O Problema Mais Difícil da Fase

Fatiar `account-forms.tsx` (`928` linhas) sem quebrar duas catracas históricas (`f96` que verifica `<time suppressHydrationWarning>` em `account-forms.tsx` e `f109` que verifica `<AppLink` no mesmo arquivo) nem criar exports ociosos que violariam a catraca `f118`. Manter `AccountSessionsList` e o `Feedback` local na fachada `account-forms.tsx` (`151` linhas) e extrair os 6 outros formulários para `src/components/account/forms/` satisfez todas as catracas sem precisar relaxar nenhum teste anterior.

---

## 3. Decisões Técnicas

- **Fachadas retrocompatíveis (`platform-forms.tsx` e `account-forms.tsx`):** nenhum consumidor externo precisou mudar seus imports, eliminando risco de quebra silenciosa.
- **`<MediaImage />` sem acoplamento a loader externo:** mantém 100% compatibilidade com MinIO/proxy local e evita custo de transformação em runtime no container standalone, garantindo `width`/`height`, `loading="lazy"` e sanitização de protocolo.
- **Warmup antes da medição no E2E de Web Vitals:** mede o desempenho real aquecido de `/`, `/para-instituicoes` e `/eventos` evitando falsos positivos por cold start do primeiro hit.

---

## 4. ADRs

### ADR-569 — Fatiamento SRP de `platform-forms.tsx` e `account-forms.tsx` com Fachadas Retrocompatíveis e Catraca `<= 300`L

- **Contexto:** `account-forms.tsx` (928L) e `platform-forms.tsx` (898L) concentravam 7 formulários independentes cada, dificultando leitura, revisão e manutenção.
- **Decisão:** Extrair 11 submódulos temáticos sob `src/components/{platform,account}/forms/` (todos `<= 254` linhas) mantendo as fachadas públicas e travando o teto de 300 linhas em `f162`.
- **Consequências:** Zero alteração nos consumidores; futuras edições isolam o diff ao formulário específico.

### ADR-570 — Primitivo `<MediaImage />` Server-Safe com Sanitização de URL e Atributos Anti-CLS

- **Contexto:** O codebase tinha 32 tags `<img>` sem padronização de `loading`/`decoding`/`fetchPriority` ou fallback seguro.
- **Decisão:** Criar `<MediaImage />` (`src/components/ui/media-image.tsx`) sobre `media-image-rules.ts` (sanitização estrita + `priority`) e exportá-lo em `@/components/ui`.
- **Consequências:** Ponto único para padronizar imagens responsivas e prevenir CLS em toda a UI.

### ADR-571 — Regressão Automatizada de Core Web Vitals (`LCP`, `CLS`, `TTFB`) no Playwright

- **Contexto:** Regressões de layout shift ou tempo de pintura em rotas públicas frequentemente passam despercebidas em testes funcionais.
- **Decisão:** Formalizar budgets em `web-vitals-rules.ts` e travar `/`, `/para-instituicoes` e `/eventos` no Playwright (`f162-web-vitals-regression.spec.ts`).
- **Consequências:** Qualquer regressão que ultrapasse `LCP > 2500ms`, `CLS > 0.10` ou `TTFB > 1500ms` falha o E2E antes de ir a produção.

---

## 5. Lições Aprendidas

| Sintoma | Causa Raiz | Correção |
|---|---|---|
| `f109` falhou exigindo `<AppLink` em `account-forms.tsx` após extração do helper `Feedback` | A catraca `f109` inspeciona diretamente o texto de `account-forms.tsx` | Mantido `Feedback` (com `<AppLink`) junto a `AccountSessionsList` na fachada (`151`L), mantendo `f96` e `f109` 100% verdes sem alterar testes antigos |
| Comentário `/**` aberto no rodapé de `tenant-status-profile-forms.tsx` após fatiamento por linha | O bloco de comentário do próximo formulário começava 13 linhas antes da assinatura da função | Removido o cabeçalho órfão do rodapé do submódulo |

---

## 6. Evidência de Verificação

- `npm run typecheck`: **0 erros**
- `npm run lint`: **0 erros** (1 warning pré-existente em `.dsh-analysis/forms.mjs`)
- `npx vitest run f162 + f96 + f109 + f79 + f119`: **100% verde**
- `docker compose --profile app up -d --build web`: build Next.js 16 + container `eventflow-web` saudáveis
- `npx playwright test tests/e2e/f162-web-vitals-regression.spec.ts`: **1/1 passando** (`/`, `/para-instituicoes` e `/eventos` dentro dos budgets `LCP <= 2500ms`, `CLS <= 0.10`, `TTFB <= 1500ms`)

---

## 7. Comandos Operacionais

```bash
npm run typecheck
npm run lint
npx vitest run tests/unit/f162-srp-media-image-e-web-vitals.test.ts tests/unit/f79-fases-no-arquivo-certo.test.ts tests/unit/f119-previa-api-paginacao-midia-modularizacao-e-dividas.test.ts
docker compose --profile app up -d --build web
npx playwright test tests/e2e/f162-web-vitals-regression.spec.ts
```

---

## 8. Dívidas Técnicas e Pontos de Atenção

- Nenhuma dívida nova aberta; **36 dívidas abertas** mantidas.
- Os 4 monólitos restantes acima de 650 linhas (`raffle-console.tsx`, `portal-forms.tsx`, `admin-speaker-panel.tsx`, `badge-roster.tsx`) podem seguir exatamente o mesmo padrão de fatiamento SRP em rodadas futuras.

---

## 9. Checklist de Aceite

- [x] `platform-forms.tsx` (`898 → 9`L) e `account-forms.tsx` (`928 → 151`L) fatiados em 11 submódulos `<= 300`L
- [x] `<MediaImage />` + `media-image-rules.ts` criados, exportados e aplicados no `AppShell`
- [x] `web-vitals-rules.ts` + `f162-web-vitals-regression.spec.ts` verdes contra o container `web` reconstruído
- [x] `AGENTS.md` (< 64.800 bytes), `README.md`, `docs/fases-historico.md` e `f79` sincronizados
