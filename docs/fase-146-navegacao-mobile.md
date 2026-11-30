# FASE 146 — Navegação Mobile do Dia do Evento (Barra Inferior `lg:hidden` + Cartões Mobile em Inscritos)

## 1. Sumário Executivo

Esta fase transforma a experiência mobile no momento mais crítico do produto — o **dia do evento com o celular na mão** — eliminando a dependência de abrir a gaveta lateral para acessar a agenda ou o crachá, e substituindo a tabela com rolagem horizontal na listagem de inscritos da atividade por cartões empilhados em telas pequenas.

### Entregas

| Área | Entrega | Arquivo |
|---|---|---|
| Domínio | Regras puras da barra inferior mobile (`buildMobileBottomNavItems`, `isMobileBottomNavItemActive`) | `src/domain/navigation/mobile-bottom-nav-rules.ts` |
| Shell & UI | Componente `<MobileBottomNav />` fixo no rodapé (`lg:hidden`, `z-30`, alvos `min-h-14`, `safe-area-inset-bottom`, `<AppLink>`) | `src/components/shell/mobile-bottom-nav.tsx` |
| Shell & UI | Slot `mobileBottomNav` em `AppShell` (`pb-24 lg:pb-8`) e montagem no layout autenticado da instituição | `src/components/shell/app-shell.tsx`, `src/app/t/[tenantSlug]/(app)/layout.tsx` |
| Privacidade / UX | Deslocamento mobile `bottom-20 lg:bottom-4` no `CookieConsentBanner` para nunca cobrir a barra inferior no primeiro acesso | `src/components/privacy/cookie-consent-banner.tsx` |
| Operação Mobile | Cartões responsivos (`md:hidden`) + tabela desktop (`hidden md:block`) em `/programacao/[activityId]/inscritos` | `src/app/t/[tenantSlug]/(app)/administracao/eventos/[eventId]/programacao/[activityId]/inscritos/page.tsx` |
| Testes | 3 testes unitários (`f146-mobile-bottom-nav-rules.test.ts`) + 2 testes E2E (`f146-navegacao-mobile.spec.ts`) + 4 snapshots mobile atualizados em `f62` | `tests/unit/f146-mobile-bottom-nav-rules.test.ts`, `tests/e2e/f146-navegacao-mobile.spec.ts` |

### Números da fase

- **Arquivos criados:** 4 (`mobile-bottom-nav-rules.ts`, `mobile-bottom-nav.tsx`, `f146-mobile-bottom-nav-rules.test.ts`, `f146-navegacao-mobile.spec.ts`)
- **Arquivos alterados:** 4 (`app-shell.tsx`, `layout.tsx`, `cookie-consent-banner.tsx`, `inscritos/page.tsx`) + 4 snapshots mobile (`f62`)
- **Migrações:** 0
- **Testes novos:** **3 Vitest** (`5110 → 5113`, 333 arquivos) + **2 E2E** (`584 → 586` + 1 skip)
- **ADRs:** `ADR-545`
- **Dívidas técnicas:** 36 abertas (sem alteração)

---

## 2. O Problema Mais Difícil da Fase

No celular, o participante no dia do evento quer **duas telas em 1 toque**: `Minha agenda` (`/minha-agenda`, que sequer tinha destaque imediato fora do menu) e `Meu crachá` (`/meu-cracha`), além de `Painel`, `Eventos` e `Conquistas`. O desafio foi entregar uma barra inferior fixa (`position: fixed; bottom: 0`) **sem quebrar três contratos existentes**:

1. **Desktop intocado (`0 px` de diferença):** os 7 snapshots desktop e os demais 12 snapshots públicos/operacionais da `f62-regressao-visual.spec.ts` não podem sofrer qualquer deslocamento.
2. **Hierarquia de camadas (`z-index`) no mobile:** a barra inferior (`z-30`) precisa ficar **atrás** da gaveta lateral (`z-50`), mas **nunca ser bloqueada** pelo banner de consentimento de cookies (`sticky bottom-4 z-40`), que no primeiro acesso mobile interceptava cliques na barra inferior.
3. **Alvos de toque e área segura:** cada item precisa de alvo confortável (`min-h-14`, 56 px), `padding-bottom: env(safe-area-inset-bottom)` e compensação `pb-24 lg:pb-8` no `<main>` para que o último cartão da tela nunca fique escondido atrás da barra.

---

## 3. Decisões Técnicas

- **5 destinos fixos no domínio puro (`buildMobileBottomNavItems`):** `Painel` (`/dashboard`), `Agenda` (`/minha-agenda`), `Crachá` (`/meu-cracha`), `Eventos` (`/eventos`) e `Conquistas` (`/conquistas`). Manter a definição e a regra de rota ativa (`isMobileBottomNavItemActive`, com correspondência exata ou por sub-rota via `/`) em `src/domain/navigation/mobile-bottom-nav-rules.ts` permite testar todas as bordas (como `/eventos` não ativar `/evento-extra`) sem montar o DOM.
- **`<AppLink>` canônico em todos os itens:** preserva a barra global de progresso de navegação (`NavigationProgressBar`) e respeita a catraca AST que proíbe `next/link` direto em Client Components.
- **Cartões mobile em `inscritos/page.tsx` com as mesmas ações do desktop:** no mobile (`md:hidden`), cada inscrito vira um cartão com nome, e-mail mascarado, status, dias restantes para confirmação e botão `Confirmar vaga` (`min-h-11` e largura total), enquanto o desktop (`hidden md:block`) preserva a tabela compacta e todos os `data-testid` existentes.

---

## 4. ADRs

### ADR-545 — Barra inferior mobile (`lg:hidden`) com 5 atalhos do dia do evento e convivência de camadas

- **Contexto:** Em telas `< lg`, a navegação dependia exclusivamente da gaveta lateral (`MobileNav`), escondendo `/minha-agenda` e `/meu-cracha` atrás de múltiplos toques, enquanto tabelas operacionais exigiam rolagem horizontal.
- **Decisão:**
  1. Introduzir `MobileBottomNav` (`fixed inset-x-0 bottom-0 z-30 lg:hidden`) alimentado por `buildMobileBottomNavItems(tenantSlug)` no domínio puro, montado via slot `mobileBottomNav` do `AppShell` (que aplica `pb-24 lg:pb-8` no `<main>`).
  2. Elevar o `CookieConsentBanner` no mobile para `bottom-20 lg:bottom-4`, mantendo `z-40` sem interceptar toques na barra inferior em sessões sem consentimento prévio.
  3. Renderizar a lista de inscritos de atividade como cartões empilhados em `< md` (`md:hidden`) e tabela em `>= md` (`hidden md:block`).
- **Alternativas descartadas:**
  - *Esconder a barra quando o banner de cookies estiver visível:* exigiria estado compartilhado entre `RootLayout` e `(app)/layout.tsx` e privaria o usuário da navegação principal até decidir cookies.
  - *Manter `overflow-x-auto` na tabela de inscritos:* exige rolagem bidirecional no balcão mobile para alcançar o botão de confirmação de vaga.
- **Consequências:**
  - 1 toque para `Painel`, `Agenda`, `Crachá`, `Eventos` e `Conquistas` em `< lg`, com `0 px` de impacto no desktop.
  - Os 4 snapshots mobile autenticados de `f62-regressao-visual.spec.ts` (`painel-celular-{claro,escuro}`, `participantes-celular-{claro,escuro}`) foram atualizados para refletir a barra inferior.

---

## 5. Lições Aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| Timeout no clique de `mobile-nav-agenda` no E2E `f146-navegacao-mobile.spec.ts` (`<aside data-testid="cookie-consent-banner"> intercepts pointer events`) | Em uma sessão mobile nova (sem cookie de consentimento), o `CookieConsentBanner` tinha `sticky bottom-4 z-40`, pousando exatamente sobre a `MobileBottomNav` (`fixed bottom-0 z-30`) | Alterado `CookieConsentBanner` para `bottom-20 lg:bottom-4`, flutuando acima da barra inferior no mobile e preservando `bottom-4` no desktop. O E2E passou em 1,5s |

---

## 6. Evidência de Verificação

```text
npm run typecheck
→ exit 0 (0 erros)

npm run lint
→ exit 0 (0 erros no projeto; 1 warning pré-existente em .dsh-analysis/forms.mjs)

npx vitest run tests/unit/f146-mobile-bottom-nav-rules.test.ts tests/unit/design-system-guard.test.ts
→ Test Files  2 passed (2)
→ Tests       8 passed (8)

docker compose --profile app up -d --build web
→ Image eventflow/web:local Built · Container eventflow-web Started

npx playwright test tests/e2e/f146-navegacao-mobile.spec.ts tests/e2e/f141-inscritos-atividade.spec.ts
→ 3 passed (11.7s)

npx playwright test tests/e2e/f62-regressao-visual.spec.ts
→ 23 passed (36.7s)
```

---

## 7. Comandos Operacionais

```bash
npm run typecheck
npm run lint
npx vitest run tests/unit/f146-mobile-bottom-nav-rules.test.ts tests/unit/design-system-guard.test.ts
docker compose --profile app up -d --build web
npx playwright test tests/e2e/f146-navegacao-mobile.spec.ts tests/e2e/f141-inscritos-atividade.spec.ts
npx playwright test tests/e2e/f62-regressao-visual.spec.ts
```

---

## 8. Dívidas Técnicas e Pontos de Atenção

- As demais tabelas administrativas (`overflow-x-auto`) continuam funcionais em telas médias/grandes; a conversão em cartões mobile priorizou a tela operacional de dia de evento (`/programacao/[activityId]/inscritos`) e pode ser expandida incrementalmente conforme demanda.

---

## 9. Checklist de Aceite

- [x] Domínio puro `src/domain/navigation/mobile-bottom-nav-rules.ts` com 5 destinos e detecção de rota ativa
- [x] `MobileBottomNav` (`lg:hidden`, `<AppLink>`, `aria-current="page"`, alvos `min-h-14`, `safe-area-inset-bottom`) montado no layout autenticado via `AppShell`
- [x] `CookieConsentBanner` posicionado acima da barra inferior no mobile (`bottom-20 lg:bottom-4`)
- [x] Cartões mobile (`md:hidden`) + tabela desktop (`hidden md:block`) em `/programacao/[activityId]/inscritos`
- [x] Testes unitários (3/3), E2E F146 + F141 (3/3) e regressão visual `f62` (23/23) passando
- [x] Documentação atualizada (`docs/fase-146-navegacao-mobile.md`, `README.md`, `AGENTS.md`, `docs/fases-historico.md`)
