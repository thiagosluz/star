# FASE 160 — Streaming Skeletons em Rotas-Folha (`loading.tsx`) e Toast Global Acessível (`<Toaster />`)

## 1. Sumário Executivo

Esta fase inicia a **Onda 1 (Sensação Instantânea & Performance Percebida)** no App Router do Next.js 16 + React 19, atacando dois pontos reais identificados na auditoria de UX e arquitetura:

1. **Streaming & Skeletons em rotas-folha (`loading.tsx`):** criação do primitivo Server Component puro `<PageSkeleton />` (`src/components/ui/page-skeleton.tsx`) e de 5 arquivos `loading.tsx` em rotas-folha de alto tráfego (`/eventos`, `/t/[slug]/dashboard`, `/t/[slug]/panorama`, `/t/[slug]/minhas-inscricoes` e `/t/[slug]/minha-agenda`), preservando estritamente `ADR-410` / Armadilha 107 (nenhum `loading.tsx` em layouts pais para não mascarar HTTP 404 de rotas filhas como HTTP 200).
2. **Sistema de Toast global acessível (`<Toaster />`):** domínio puro de fila (`src/domain/ui/toast-rules.ts`), store leve de módulo sem Context Provider (`src/components/ui/toast.tsx`), montagem única no `RootLayout` (`src/app/layout.tsx`) e integração imediata no `<CopyButton />` (`src/components/ui/copy-button.tsx`).

### Entregas

| Área | Artefato | Finalidade |
|---|---|---|
| Domínio | `src/domain/ui/toast-rules.ts` | Fila pura de toasts: deduplicação (`1.5s`), limite simultâneo FIFO (`4`), duração por tom (`4s`/`5.5s`/`6.5s`) e clamp seguro |
| UI (Client) | `src/components/ui/toast.tsx` | Store imperativo (`toast.success/error/warning/info`, `dismissToast`, `clearToasts`) + `<Toaster />` (`aria-live="polite"`, `role="status"`/`"alert"`, pausa no hover) |
| UI (Server) | `src/components/ui/page-skeleton.tsx` | `<PageSkeleton />` Server Component puro (`dashboard`, `event`, `catalog`, `public-event`, `table`) com `role="status"` e `aria-busy="true"` |
| UI (Integração) | `src/components/ui/copy-button.tsx`, `src/components/ui/index.ts`, `src/app/layout.tsx` | Montagem de `<Toaster />` no `RootLayout`, reexportação no barrel `@/components/ui` e feedback Toast automático ao copiar |
| App Router | `src/app/(public)/eventos/loading.tsx`, `src/app/t/[tenantSlug]/(app)/{dashboard,panorama,minhas-inscricoes,minha-agenda}/loading.tsx` | 5 `loading.tsx` em rotas-folha sem sub-rotas `[id]` |
| Testes | `tests/unit/f160-streaming-skeletons-e-toast-global.test.ts` (6), `tests/e2e/f160-toast-global-e-copy.spec.ts` (1) | Regras puras, store imperativo, catraca estrutural (`ADR-410`) e prova E2E de ponta a ponta com `CopyButton` |

### Números da fase

- **Arquivos criados:** 9 (1 domínio, 2 componentes UI, 5 `loading.tsx`, 1 unitário, 1 E2E — além deste documento)
- **Arquivos alterados:** 3 (`copy-button.tsx`, `ui/index.ts`, `src/app/layout.tsx`) + índices (`AGENTS.md`, `README.md`, `docs/fases-historico.md`, `tests/unit/f79-fases-no-arquivo-certo.test.ts`)
- **Migrações Prisma:** 0
- **Testes adicionados:** +6 Vitest (unitários) + 1 Playwright E2E
- **ADRs:** `ADR-566`

---

## 2. O Problema Mais Difícil da Fase

Equilibrar **streaming instantâneo de skeletons (`loading.tsx`)** com a **integridade de status HTTP 404** no Next.js 16 App Router (**Armadilha 107 / ADR-410**).

Colocar `loading.tsx` em um layout pai (como `src/app/t/[tenantSlug]/(app)/loading.tsx` ou `src/app/superadmin/loading.tsx`) faz o Next.js envolver todas as rotas filhas em `<Suspense>` e iniciar a resposta HTTP com `200 OK` antes que a página filha chame `notFound()`. A catraca `f108` acusou imediatamente quando tentamos colocar `loading.tsx` nos layouts pais — confirmando que a fronteira segura para `loading.tsx` são exclusivamente **rotas-folha** (sem sub-rotas dinâmicas `[id]` que precisem retornar HTTP 404).

---

## 3. Decisões Técnicas

- **Store de módulo + `useSyncExternalStore` em vez de React Context Provider:** evita envolver `children` no `RootLayout` em um Client Provider desnecessário, mantém o mesmo padrão arquitetural de `NavigationProgressBar` e `UnsavedChangesDialog`, e permite disparar `toast.success(...)` de qualquer componente cliente sem prop drilling.
- **`<PageSkeleton />` como Server Component puro:** zero `'use client'`, zero JS adicional no bundle do navegador durante transições de rota.
- **Deduplicação e teto FIFO no domínio (`toast-rules.ts`):** impede poluição visual se o usuário clicar 5 vezes seguidas em "Copiar link" e garante leitura previsível por leitores de tela (`aria-live="polite"`).

---

## 4. ADRs

### ADR-566 — Streaming Skeletons Exclusivos em Rotas-Folha (`loading.tsx`) e Toast Global Acessível via `useSyncExternalStore`

- **Contexto:** A auditoria de App Router e UX evidenciou 0 arquivos `loading.tsx` e ausência de um sistema global de Toast para ações rápidas em páginas longas (como `CopyButton`). Ao mesmo tempo, `ADR-410` proíbe `loading.tsx` em layouts pais para preservar HTTP 404 real em rotas filhas dinâmicas.
- **Decisão:**
  1. Adotar `<PageSkeleton />` (Server Component puro) em `loading.tsx` **somente em rotas-folha** (`/eventos`, `/dashboard`, `/panorama`, `/minhas-inscricoes`, `/minha-agenda`), travando por catraca (`f160`) a ausência de `loading.tsx` nos layouts pais.
  2. Implementar o sistema global de Toast sobre regras puras (`toast-rules.ts`: dedupe `1.5s`, teto FIFO `4`, duração por severidade) + store leve via `useSyncExternalStore` (`toast.tsx`) montado no `RootLayout`, conectado ao `<CopyButton />`.
- **Justificativa:** Entrega resposta visual imediata tanto na navegação de rotas densas quanto em ações rápidas de clipboard sem quebrar `ADR-410`, sem adicionar dependências externas e sem ampliar a fronteira `'use client'` do layout raiz.
- **Consequências:** Novas rotas-folha densas podem reutilizar `<PageSkeleton variant="..." />` em 3 linhas; qualquer novo componente cliente pode emitir `toast.success/error/warning/info` sem configuração extra.

---

## 5. Lições Aprendidas

| Sintoma | Causa Raiz | Correção |
|---|---|---|
| `f108` falhou ao detectar `src/app/t/[tenantSlug]/(app)/loading.tsx` e `src/app/superadmin/loading.tsx` | Layouts pais com `loading.tsx` violam `ADR-410` (Armadilha 107), convertendo HTTP 404 de sub-rotas em HTTP 200 em streaming | Removidos os `loading.tsx` de layouts pais e movidos para 5 rotas-folha puras (`/eventos`, `/dashboard`, `/panorama`, `/minhas-inscricoes`, `/minha-agenda`), com catraca dupla em `f160` |
| `Remove-Item` no PowerShell não apagou arquivos em diretórios com `[tenantSlug]` | Colchetes `[...]` são interpretados como wildcard pelo parâmetro `-Path` do PowerShell | Usar sempre `Remove-Item -LiteralPath` ao manipular rotas dinâmicas do Next.js no Windows |

---

## 6. Evidência de Verificação

- `npm run typecheck`: **0 erros**
- `npm run lint`: **0 erros** (apenas 1 warning pré-existente em `.dsh-analysis/forms.mjs`)
- `npm run test:unit`: suíte unitária completa verde (incluindo `f108`, `f96`, `f78`, `f79`, `f119` e `f160` com 6/6)
- `docker compose --profile app up -d --build web`: build Next.js 16 + container `eventflow-web` saudáveis
- `npx playwright test tests/e2e/f160-toast-global-e-copy.spec.ts`: **1/1 passando** (Toaster montado no `RootLayout`, `CopyButton` exibindo `[data-testid="koveno-toast"]` com `role="status"` e fechamento via `[data-testid="koveno-toast-close"]`)

---

## 7. Comandos Operacionais

```bash
npm run typecheck
npm run lint
npm run test:unit
docker compose --profile app up -d --build web
npx playwright test tests/e2e/f160-toast-global-e-copy.spec.ts
```

---

## 8. Dívidas Técnicas e Pontos de Atenção

- Nenhuma dívida nova aberta; **36 dívidas abertas** mantidas.
- Próximos candidatos naturais para a Onda 2: Command Palette (`Ctrl+K`) para salto entre módulos do evento e expansão de `useOptimistic` para toggles frequentes.

---

## 9. Checklist de Aceite

- [x] `src/domain/ui/toast-rules.ts` puro (sem React/DOM) com dedupe, FIFO e duração por severidade
- [x] `src/components/ui/toast.tsx` (`<Toaster />` acessível + API imperativa) montado no `RootLayout`
- [x] `<CopyButton />` integrado ao Toast global com prop `silent` opcional
- [x] `<PageSkeleton />` Server Component puro + 5 `loading.tsx` em rotas-folha respeitando `ADR-410`
- [x] Testes unitários (`f160`: 6 testes) e E2E (`f160`: 1 teste) verdes
- [x] `AGENTS.md` (< 64.800 bytes), `README.md`, `docs/fases-historico.md` e `f79` sincronizados
