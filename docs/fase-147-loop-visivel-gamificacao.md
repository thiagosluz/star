# FASE 147 — Loop Visível de Gamificação (Progresso & Missões no `/dashboard` + Marcador de Recompensas)

## 1. Sumário Executivo

A plataforma já possuía um motor completo de gamificação (livro-razão append-only, 11 fontes de XP acopladas a fatos acadêmicos reais, 50 níveis, 10 prestígios, ofensiva, cartas e missões com resgate explícito), mas ele vivia silencioso dentro de `/conquistas`. Esta fase fecha o loop trazendo o progresso do participante para o `/dashboard` e sinalizando recompensas prontas para resgate no menu lateral e na barra inferior mobile.

### Entregas

| Área | Entrega | Arquivo |
|---|---|---|
| Domínio | Regras puras do loop visível (`shouldShowGamificationLoop`, `formatGamificationNavBadge`, `buildGamificationLoopSummary`) | `src/domain/gamification/dashboard-loop-rules.ts` |
| Domínio | Propagação opcional de `badge` no item `Conquistas` da barra inferior mobile | `src/domain/navigation/mobile-bottom-nav-rules.ts` |
| Aplicação | Leitor leve em `React.cache` (`readClaimableTasksCount`) com falha-aberta em `0` (invariante nº 8) | `src/lib/gamification/xp-service.ts` |
| Interface (Painel) | Server Component `<DashboardGamificationStrip />` (nível, XP, barra `role="progressbar"`, ofensiva, cartas e CTAs para `/conquistas` e `/cartas`) integrado a `/dashboard` | `src/components/gamification/dashboard-gamification-strip.tsx`, `src/app/t/[tenantSlug]/(app)/dashboard/page.tsx` |
| Interface (Shell) | Suporte a `badge` em `NavLink`, `AppShell`, `buildTenantNav` e `MobileBottomNav`, alimentado em paralelo em `(app)/layout.tsx` | `src/components/ui/navigation.tsx`, `src/components/shell/app-shell.tsx`, `src/components/shell/tenant-nav.tsx`, `src/components/shell/mobile-bottom-nav.tsx`, `src/app/t/[tenantSlug]/(app)/layout.tsx` |
| Testes | 4 testes unitários (`f147-gamification-loop-rules.test.ts`) + 1 teste E2E (`f147-loop-gamificacao.spec.ts`) | `tests/unit/f147-gamification-loop-rules.test.ts`, `tests/e2e/f147-loop-gamificacao.spec.ts` |

### Números da fase

- **Arquivos criados:** 4 (`dashboard-loop-rules.ts`, `dashboard-gamification-strip.tsx`, `f147-gamification-loop-rules.test.ts`, `f147-loop-gamificacao.spec.ts`)
- **Arquivos alterados:** 7 (`mobile-bottom-nav-rules.ts`, `xp-service.ts`, `navigation.tsx`, `app-shell.tsx`, `tenant-nav.tsx`, `mobile-bottom-nav.tsx`, `layout.tsx`, `dashboard/page.tsx`)
- **Migrações:** 0
- **Testes novos:** **4 Vitest** (`5113 → 5117`, 334 arquivos) + **1 E2E** (`586 → 587` + 1 skip)
- **ADRs:** `ADR-546`
- **Dívidas técnicas:** 36 abertas (sem alteração)

---

## 2. O Problema Mais Difícil da Fase

Tornar a gamificação visível no `/dashboard` e no shell **sem violar três contratos existentes**:

1. **Matriz de blocos do painel (FASE 84/112):** `dashboard-blocks.ts` mantém o teto de 5 atalhos operacionais por perfil (`OWNER`/`ADMIN`, `CHAIR`, `REVIEWER`, `PARTICIPANT`). Adicionar um bloco novo ali deslocaria atalhos de gestão. A solução foi renderizar `<DashboardGamificationStrip />` como seção complementar de progresso, sem alterar o teto dos 5 atalhos.
2. **Silêncio honesto para quem não tem sinal (e `0 px` de regressão visual):** um administrador sem participação (0 XP, 0 cartas, 0 ofensiva, 0 recompensas) não vê um cartão vazio competindo com a operação — `shouldShowGamificationLoop` só ativa a faixa quando há sinal real, preservando os 23 snapshots da `f62-regressao-visual.spec.ts` com `0 px` de diferença.
3. **Invariante nº 8 (gamificação nunca derruba o fluxo acadêmico/shell):** `readClaimableTasksCount` roda em paralelo no `Promise.all` do `TenantLayout` (apenas para quem tem `XP_READ_OWN`), deduplicado por `React.cache` e com `try/catch` retornando `0` em falha.

---

## 3. Decisões Técnicas

- **Server Component puro (`DashboardGamificationStrip`):** zero JavaScript adicional no cliente; barra de progresso acessível (`role="progressbar"`, `aria-valuenow`, `aria-valuetext`) e `<AppLink>` preservando a barra global de navegação.
- **Badge unificado (`formatGamificationNavBadge`):** teto `"9+"`, usando os tokens WCAG AA já verificados (`bg-warning-soft text-warning-strong`) e `text-xs` da escala tipográfica do Design System. No modo recolhido da sidebar (`ef_nav=rail`), o badge colapsa em um ponto discreto (`size-2 bg-warning`).
- **CTA adaptativo:** quando há recompensas concluídas aguardando resgate (`claimableTasks > 0`), o CTA primário muda para `Resgatar recompensas` (`variant="primary"`), levando direto a `/conquistas`; após o resgate, o marcador desaparece do painel, do menu lateral e da barra mobile.

---

## 4. ADRs

### ADR-546 — Loop visível de gamificação no `/dashboard` e marcador de recompensas resgatáveis no shell

- **Contexto:** Todo o motor de XP, níveis, ofensiva e missões só era visível ao abrir `/conquistas`, deixando o participante sem retorno imediato no `/dashboard` nem sinalização de recompensas concluídas prontas para resgate.
- **Decisão:**
  1. Criar `dashboard-loop-rules.ts` (`shouldShowGamificationLoop`, `formatGamificationNavBadge`, `buildGamificationLoopSummary`) e renderizar `<DashboardGamificationStrip />` em `/dashboard` quando houver qualquer sinal ativo (`totalXp > 0 || claimableTasks > 0 || cardsCollected > 0 || currentStreak > 0`).
  2. Adicionar `readClaimableTasksCount` (`React.cache`, falha-aberta em `0`) ao `Promise.all` do `TenantLayout` para exibir o badge numérico (`1..9`, `9+`) em `Conquistas` no menu lateral (`NavLink`), na gaveta mobile e na barra inferior (`MobileBottomNav`).
- **Alternativas descartadas:**
  - *Inserir um 11º bloco em `dashboard-blocks.ts`:* competiria pelo teto de 5 atalhos operacionais e quebraria o contrato de perfis de gestão.
  - *Exibir a faixa mesmo com 0 XP/0 missões:* poluiria o painel de gestores que não participam como público e alteraria snapshots de painel sem valor informacional.
- **Consequências:**
  - Participantes com atividade ou recompensas pendentes veem nível, barra de XP, ofensiva, cartas e botão de resgate imediatamente ao abrir `/dashboard`, com marcador sincronizado no menu e na barra mobile.
  - Zero regressão visual (`23/23` em `f62`) e zero custo extra de JS no cliente para a faixa do painel.

---

## 5. Lições Aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| `design-system-guard.test.ts` reprovou `text-[11px]` em `navigation.tsx` e `text-[10px]` em `mobile-bottom-nav.tsx` | A catraca tipográfica exige uso exclusivo de tokens da escala (`text-xs`, `text-sm`, …) sem tamanhos arbitrários | Substituídos por `text-xs leading-none`, zerando a catraca `design-system-guard` (`5/5`) |

---

## 6. Evidência de Verificação

```text
npm run typecheck
→ exit 0 (0 erros)

npm run lint
→ exit 0 (0 erros no projeto; 1 warning pré-existente em .dsh-analysis/forms.mjs)

npx vitest run tests/unit/f147-gamification-loop-rules.test.ts tests/unit/f146-mobile-bottom-nav-rules.test.ts tests/unit/design-system-guard.test.ts
→ Test Files  3 passed (3)
→ Tests       12 passed (12)

docker compose --profile app up -d --build web
→ Image eventflow/web:local Built · Container eventflow-web Started

npx playwright test tests/e2e/f147-loop-gamificacao.spec.ts tests/e2e/f146-navegacao-mobile.spec.ts tests/e2e/f62-regressao-visual.spec.ts
→ 26 passed (43.4s)
```

---

## 7. Comandos Operacionais

```bash
npm run typecheck
npm run lint
npx vitest run tests/unit/f147-gamification-loop-rules.test.ts tests/unit/f146-mobile-bottom-nav-rules.test.ts tests/unit/f79-fases-no-arquivo-certo.test.ts tests/unit/design-system-guard.test.ts
docker compose --profile app up -d --build web
npx playwright test tests/e2e/f147-loop-gamificacao.spec.ts tests/e2e/f146-navegacao-mobile.spec.ts tests/e2e/f62-regressao-visual.spec.ts
```

---

## 8. Dívidas Técnicas e Pontos de Atenção

- Sem novas dívidas declaradas (mantidas 36 abertas). O ciclo de 3 fases proposto a partir da análise de UX (F145 fechamento de jornadas → F146 navegação mobile do dia do evento → F147 loop visível de gamificação) fica concluído.

---

## 9. Checklist de Aceite

- [x] Domínio puro `src/domain/gamification/dashboard-loop-rules.ts` com exibição condicional, formatação `9+` e resumo de progresso
- [x] Leitor leve `readClaimableTasksCount` (`React.cache`, falha-aberta em `0`) no `TenantLayout`
- [x] `<DashboardGamificationStrip />` no `/dashboard` com nível, barra de XP acessível, ofensiva, cartas e CTAs para `/conquistas` e `/cartas`
- [x] Badge de recompensas resgatáveis no menu lateral (`NavLink`), gaveta mobile e barra inferior (`MobileBottomNav`)
- [x] Testes unitários (4/4), E2E F147 (1/1), E2E F146 (2/2) e regressão visual `f62` (23/23, 0 px diff) passando
- [x] Documentação atualizada (`docs/fase-147-loop-visivel-gamificacao.md`, `README.md`, `AGENTS.md`, `docs/fases-historico.md`)
