# FASE 145 — Fechamento de Jornadas (Sucessos Acionáveis, CTA Consciente e Empty States)

## 1. Sumário Executivo

A **FASE 145** elimina os becos sem saída após ações bem-sucedidas e em estados vazios das jornadas principais do participante e do organizador:

| Entregável | Caminho |
|---|---|
| Regras puras do CTA consciente de inscrição (`resolveEventHeroCta`) | `src/domain/events/journey-cta-rules.ts` |
| CTA consciente na página pública do evento (`Você já está inscrito` → `Ver meu crachá`) | `src/components/events/event-landing.tsx`, `src/app/t/[tenantSlug]/(public)/eventos/[eventSlug]/page.tsx` |
| Links acionáveis pós-inscrição (evento e atividade) | `src/components/events/event-registration-form.tsx`, `src/components/events/registration-form.tsx`, `src/app/t/[tenantSlug]/(public)/eventos/[eventSlug]/inscricao/page.tsx` |
| Próximo passo primário pós-criação de evento (`Configurar evento →`) | `src/components/admin/admin-form.tsx` (`nextStep`), `src/app/t/[tenantSlug]/(app)/administracao/eventos/novo/page.tsx` |
| CTAs de próximo passo em estados vazios do participante | `meu-cracha/page.tsx`, `cartas/page.tsx`, `minhas-mensagens/page.tsx`, `meus-compartilhamentos/page.tsx`, `conquistas/page.tsx` |
| Testes unitários (4 cenários) | `tests/unit/f145-journey-cta-rules.test.ts` |
| Testes E2E (2 cenários) | `tests/e2e/f145-fechamento-jornadas.spec.ts` |

**Números da fase:** 4 testes unitários novos · 2 testes E2E novos · **5.110** Vitest (332 arquivos) · **584** E2E (+1 skip) · **ADR-544**.

---

## 2. O Problema Mais Difícil

Estados de sucesso e estados vazios explicavam o que fazer em texto puro (*"Acompanhe em Minhas inscrições"*, *"Inscreva-se no evento para receber o seu crachá"*), mas deixavam o usuário sem link clicável — e a página pública do evento continuava dizendo *"Inscrever-se no evento"* para quem já estava inscrito.

Além disso, após criar um evento em `/administracao/eventos/novo`, o único destino oferecido era voltar para a listagem (`Ver eventos`), quando o próximo ato real do organizador é abrir `/administracao/eventos/<eventId>` para montar programação e salas.

---

## 3. Decisão Técnica e ADR

### ADR-544 — Regra pura `resolveEventHeroCta` e prop serializável `nextStep` no `AdminForm`
- **Contexto:** `EventLanding` é renderizado tanto na página pública quanto na prévia do rascunho; `AdminForm` é Client Component consumido por Server Components.
- **Decisão:**
  1. Concentrar a escolha do CTA do cabeçalho do evento em `resolveEventHeroCta` (`src/domain/events/journey-cta-rules.ts`), consultando o status de inscrição do `viewer` em `PublicEventPage` apenas quando há sessão autenticada (custo zero para visitante anônimo).
  2. Adicionar `nextStep?: { dataKey: string; hrefPrefix: string; label: string }` (objeto serializável, sem callbacks) em `AdminForm` para promover o destino direto do recurso recém-criado tanto no banner inline quanto no toast.
- **Consequências:** Zero custo adicional em tráfego anônimo; prévia do rascunho mantém CTA de visitante (`viewerStatus: null`); `AdminForm` permanece compatível com SSR e Server Components.

---

## 4. Lições Aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| `event-registration-success` não aparecia no E2E pós-clique em `/inscricao` | `registerForEventAction` revalida a rota `/inscricao`, que re-renderiza imediatamente o cartão server-side `event-registration-status` (`Sua inscrição no evento está ativa`), que tinha apenas 1 link | Adicionados `Ver meu crachá`, `Ver minhas inscrições` e `Ver minha agenda` também no cartão server-side em `inscricao/page.tsx` |
| `TS2339: Property 'message' does not exist on type 'WindowDecision'` | `evaluateRegistrationWindow` retorna união discriminada `{ open: true } \| { open: false; message: string }` | Estreitado com `window.open ? '' : window.message` em `event-landing.tsx` |

---

## 5. Evidência de Verificação

- `npm run typecheck`: **0 erros**.
- `npm run lint`: **0 erros** no projeto.
- `npx vitest run tests/unit/f145-journey-cta-rules.test.ts tests/unit/design-system-guard.test.ts tests/unit/f66-contraste-do-rotulo.test.ts`: **18/18 passando**.
- `docker compose --profile app up -d --build web`: build e recriação concluídos (`Compiled successfully`).
- `npx playwright test` (`f145-fechamento-jornadas`, `registration-journey`, `registration-confirmation`, `f97`): **20/20 passando**.

---

## 6. Comandos Operacionais

```bash
npx vitest run tests/unit/f145-journey-cta-rules.test.ts tests/unit/design-system-guard.test.ts
npx playwright test tests/e2e/f145-fechamento-jornadas.spec.ts tests/e2e/registration-journey.spec.ts
```

---

## 7. Dívidas Técnicas

Nenhuma nova dívida aberta; **36 dívidas abertas** mantidas em `docs/dividas-tecnicas.md`.

---

## 8. Checklist de Aceite

- [x] `resolveEventHeroCta` no domínio puro com cobertura unitária (`4/4`)
- [x] CTA da página pública adaptado para inscritos (`Ver meu crachá` / `Acompanhar confirmação` / `Acompanhar fila`)
- [x] Cartões de sucesso/inscrição ativa (evento e atividade) com links para `Meu crachá`, `Minhas inscrições` e `Minha agenda`
- [x] Pós-criação de evento oferecendo CTA primário `Configurar evento →`
- [x] Empty states de `meu-cracha`, `cartas`, `minhas-mensagens`, `meus-compartilhamentos` e `conquistas` com próximo passo clicável
- [x] Bateria E2E (`20/20`), `typecheck` e `design-system-guard` verdes
