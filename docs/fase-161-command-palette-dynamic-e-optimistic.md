# FASE 161 — Onda 2 (Sem PWA): Command Palette (`Ctrl+K`), Code-Splitting (`next/dynamic`) e UI Otimista

## 1. Sumário Executivo

Esta fase entrega a **Onda 2** do roadmap de React 19 / Next.js 16 e UX (sem PWA por decisão do produto), focada em produtividade do organizador e leveza no carregamento de editores pesados:

1. **Command Palette Global (`Ctrl+K` / `Cmd+K`):** busca instantânea sem acento sobre os destinos já filtrados por RBAC no `AppShell` + 12 atalhos contextuais automáticos quando o operador está dentro de um evento (`/t/<slug>/administracao/eventos/<uuid>`), com `<dialog>` nativo (`showModal()`), navegação por teclado (`↑`/`↓`/`Enter`/`Esc`) e **0 px de regressão visual** no estado fechado.
2. **Code-Splitting com `next/dynamic` (`0 → ativo`):** carregamento dinâmico com `<PageSkeleton />` de fallback para os editores/painéis pesados de Mídia Kit (`MediaKitEditor`) e Pesquisa Pós-Evento (`SurveyBuilder` e `SurveyAnalyticsPanel`).
3. **UI Otimista (`useOptimistic`) + Toast Global:** atualização de `EventModulesPanel` para aplicar estado otimista imediato nos módulos/perfis durante a Server Action e emitir feedback via `toast.success`/`toast.error` sem perder o banner inline (`f158`).

### Entregas

| Área | Artefato | Finalidade |
|---|---|---|
| Domínio | `src/domain/shell/command-palette-rules.ts` | `flattenNavGroupsToCommands`, `buildEventContextCommands`, `filterCommandPaletteItems` (sem acento + multi-termo + score) e `nextCommandIndex` |
| Shell (Client) | `src/components/shell/command-palette.tsx` | `<CommandPalette />` acessível (`Ctrl+K`/`Cmd+K`, `<dialog>`, `role="listbox"`, `startNavigationProgress`) + `openCommandPalette()` |
| Shell (Server) | `src/components/shell/app-shell.tsx` | Montagem de `<CommandPalette items={flattenNavGroupsToCommands(navGroups)} />` reutilizando a filtragem RBAC do servidor |
| Code-Splitting | `src/app/t/[tenantSlug]/(app)/administracao/eventos/[eventId]/{midiakit,pesquisa}/page.tsx` | `next/dynamic` com `<PageSkeleton />` para `MediaKitEditor`, `SurveyBuilder` e `SurveyAnalyticsPanel` |
| UI Otimista | `src/components/admin/event-modules-panel.tsx` | `useOptimistic` (React 19) + `toast.success`/`toast.error` preservando `event-modules-feedback` |
| Testes | `tests/unit/f161-command-palette-dynamic-e-optimistic.test.ts` (5), `tests/e2e/f161-command-palette.spec.ts` (1) | Regras puras, catracas estruturais e E2E real abrindo `Ctrl+K`, filtrando `"midia kit"` e navegando até `/midiakit` |

### Números da fase

- **Arquivos criados:** 4 (1 domínio, 1 componente client, 1 unitário, 1 E2E — além deste documento)
- **Arquivos alterados:** 4 (`app-shell.tsx`, `midiakit/page.tsx`, `pesquisa/page.tsx`, `event-modules-panel.tsx`) + índices (`AGENTS.md`, `README.md`, `docs/fases-historico.md`, `tests/unit/f79-fases-no-arquivo-certo.test.ts`)
- **Migrações Prisma:** 0
- **Testes adicionados:** +5 Vitest (unitários) + 1 Playwright E2E
- **ADRs:** `ADR-567` … `ADR-568`

---

## 2. O Problema Mais Difícil da Fase

Garantir que o **Command Palette (`Ctrl+K`)** fosse simultaneamente:
1. **100% fiel ao RBAC** sem disparar nenhuma consulta extra ao banco em todas as rotas autenticadas;
2. **Contextualmente útil dentro de um evento** (onde o organizador alterna entre 12 módulos sem voltar à raiz);
3. **Invisível no layout fechado** (`return null`), preservando `0 px` de regressão nas 23 capturas visuais da suíte `f62`.

A solução foi derivar a lista base diretamente de `navGroups` já filtrados no `AppShell` (servidor) e complementar no cliente apenas com `buildEventContextCommands(pathname)` quando a URL ativa já está dentro de `/administracao/eventos/<uuid>`.

---

## 3. Decisões Técnicas

- **Reaproveitamento da lista RBAC do `AppShell`:** evita qualquer duplicação de lógica de permissão ou endpoint extra; os comandos refletem exatamente o que o usuário já pode acessar.
- **`<dialog>` nativo (`showModal()`):** entrega focus trap, `Esc`, backdrop inerte e devolução de foco ao elemento anterior sem adicionar biblioteca de portal/modal.
- **`next/dynamic` em Server Components com `<PageSkeleton />`:** reduz o chunk JS inicial das páginas de edição pesada mantendo SSR completo e fallback visual consistente com a FASE 160.

---

## 4. ADRs

### ADR-567 — Command Palette Global (`Ctrl+K`) Derivado dos `navGroups` do `AppShell` + Contexto do Evento Ativo

- **Contexto:** O painel da Koveno possui dezenas de rotas por instituição e por evento, exigindo 3–4 cliques repetitivos para saltar entre módulos operacionais.
- **Decisão:** Implementar `<CommandPalette />` no `AppShell` alimentado por `flattenNavGroupsToCommands(navGroups)` (RBAC do servidor) e enriquecido em tempo real por `buildEventContextCommands(pathname)` em rotas `/administracao/eventos/<uuid>`, com busca sem acento (`stripDiacritics`) e `<dialog>` nativo.
- **Justificativa:** Zero custo de banco por render, zero risco de vazar rota não autorizada, zero impacto visual quando fechado (`0 px` em `f62`) e produtividade imediata por teclado.
- **Consequências:** Novos itens adicionados ao menu lateral aparecem automaticamente no `Ctrl+K`.

### ADR-568 — Code-Splitting com `next/dynamic` em Editores Pesados e Feedback Otimista (`useOptimistic`) + Toast

- **Contexto:** A auditoria de React 19 / Next.js 16 apontou `0` usos de `next/dynamic` e baixa adoção de `useOptimistic` em controles de configuração frequentes.
- **Decisão:** Adotar `next/dynamic` com `<PageSkeleton />` em `midiakit/page.tsx` e `pesquisa/page.tsx`, e evoluir `EventModulesPanel` com `useOptimistic` + `toast.success`/`toast.error` preservando o feedback inline.
- **Justificativa:** Isola bundles pesados de editores em chunks próprios e dá resposta imediata ao usuário sem quebrar contratos de acessibilidade ou E2E existentes.
- **Consequências:** Padrão estabelecido para expandir `next/dynamic` e `useOptimistic` para outros editores/toggles nas próximas rodadas.

---

## 5. Lições Aprendidas

| Sintoma | Causa Raiz | Correção |
|---|---|---|
| Classe `text-[11px]` no rascunho inicial do `CommandPalette` | `design-system-guard.test.ts` proíbe tamanhos arbitrários fora da escala tipográfica | Substituído por `text-xs` antes da bateria de verificação (`design-system-guard` passou 5/5) |

---

## 6. Evidência de Verificação

- `npm run typecheck`: **0 erros**
- `npm run lint`: **0 erros** (1 warning pré-existente em `.dsh-analysis/forms.mjs`)
- `npx vitest run f161 + design-system-guard + f96 + f107 + f79 + f119`: **100% verde**
- `docker compose --profile app up -d --build web`: build Next.js 16 + container `eventflow-web` saudáveis
- `npx playwright test tests/e2e/f161-command-palette.spec.ts`: **1/1 passando** (Ctrl+K → busca `"midia kit"` → Enter → `/midiakit` carregado via `next/dynamic`)

---

## 7. Comandos Operacionais

```bash
npm run typecheck
npm run lint
npx vitest run tests/unit/f161-command-palette-dynamic-e-optimistic.test.ts tests/unit/f79-fases-no-arquivo-certo.test.ts tests/unit/f119-previa-api-paginacao-midia-modularizacao-e-dividas.test.ts
docker compose --profile app up -d --build web
npx playwright test tests/e2e/f161-command-palette.spec.ts tests/e2e/f158-modulos-ativaveis-evento.spec.ts
```

---

## 8. Dívidas Técnicas e Pontos de Atenção

- Nenhuma dívida nova aberta; **36 dívidas abertas** mantidas.
- PWA / fila offline do credenciamento ficou explicitamente fora desta fase por decisão do usuário (o balcão já possui fila offline em IndexedDB desde a FASE 35).

---

## 9. Checklist de Aceite

- [x] `src/domain/shell/command-palette-rules.ts` puro com dedupe, contexto do evento e busca sem acento
- [x] `<CommandPalette />` acessível (`Ctrl+K`/`Cmd+K`) montado no `AppShell` com `0 px` de regressão visual
- [x] `next/dynamic` com `<PageSkeleton />` em `midiakit/page.tsx` e `pesquisa/page.tsx`
- [x] `EventModulesPanel` com `useOptimistic` + `toast.success`/`toast.error`
- [x] Testes unitários (`f161`: 5) e E2E (`f161`: 1) verdes contra o container `web` reconstruído
- [x] `AGENTS.md` (< 64.800 bytes), `README.md`, `docs/fases-historico.md` e `f79` sincronizados
