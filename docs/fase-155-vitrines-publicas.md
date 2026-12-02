# FASE 155 — Atualização das Vitrines Públicas (`/` e `/para-instituicoes`)

## 1. Sumário Executivo

As vitrines públicas `/` e `/para-instituicoes` haviam sido estruturadas na FASE 71 e não refletiam as entregas acumuladas até a FASE 154 (Mídia Kit de Patrocínio, Finanças e Fomento, Anais Científicos com ABNT/BibTeX/OAI-PMH, Credenciamento Offline-First e Autocredenciamento QR, Estúdio de Certificados e Pesquisa Pós-Evento com NPS). Além disso, o banner institucional e os diferenciais ainda usavam jargão técnico de infraestrutura (*"PostgreSQL Row-Level Security"*) em vez de comunicar valor institucional e conformidade LGPD.

| Entregável | Arquivo | Status |
|---|---|---|
| Catálogo declarativo de domínio das vitrines públicas | `src/domain/platform/public-showcase-content.ts` | ✅ |
| Atualização da Jornada do Participante e Banner Institucional em `/` | `src/app/page.tsx` | ✅ |
| Grade 3×3 (9 diferenciais), seção Antes·Durante·Depois e planos em `/para-instituicoes` | `src/app/(public)/para-instituicoes/page.tsx` | ✅ |
| Suíte unitária da FASE 155 (5 testes) | `tests/unit/f155-vitrines-publicas.test.ts` | ✅ |
| Suíte E2E Playwright da FASE 155 (1 cenário ponta a ponta) | `tests/e2e/f155-vitrines-publicas.spec.ts` | ✅ |

**Números da fase:** 3 arquivos novos · 2 páginas atualizadas · 0 migrações · +5 testes Vitest · +1 cenário Playwright E2E · 1 ADR (`ADR-561`).

---

## 2. O Problema Mais Difícil

Atualizar o posicionamento das duas vitrines públicas sem quebrar:
1. A compatibilidade com testes existentes (`tests/e2e/auth-tenancy.spec.ts` valida `/toda a jornada do evento/i` em `/` e `tests/e2e/f71-vitrine-e-leads.spec.ts` valida `data-testid="differentials-section"`, `plans-section`, `para-instituicoes-page` e `institution-lead-form`).
2. A geometria fixa da seção `featured-events-section` em `/` (`min-h-[498px]`, FASE 81) e a conformidade estrita de tokens semânticos (`design-system-guard.test.ts`).

---

## 3. Decisões Técnicas

- **Catálogo em domínio puro (`src/domain/platform/public-showcase-content.ts`):** concentra os 4 pilares da home, os 6 destaques institucionais, os 9 diferenciais (grade simétrica 3×3), as 3 etapas do ciclo do evento (*Antes · Durante · Depois*) e os 4 planos, permitindo testes unitários diretos sobre cobertura de módulos e ausência de jargão sem montar JSX.
- **Preservação de âncoras e contratos E2E:** o título da jornada em `/` foi atualizado para *"Toda a jornada do evento: da inscrição ao pós-evento"*, mantendo compatibilidade com o seletor `/toda a jornada do evento/i` de `auth-tenancy.spec.ts`.
- **Linguagem orientada a valor:** substituição de *"Row-Level Security"* por *"Dados 100% isolados por instituição e prontos para LGPD"*, aproximando o texto do público de reitorias, coordenações e patrocinadores.

---

## 4. ADRs

### ADR-561 — Catálogo Declarativo de Domínio para Vitrines Públicas (`/` e `/para-instituicoes`)

- **Contexto:** As páginas `/` e `/para-instituicoes` mantinham copy e arrays literais inline datados da FASE 71, o que dificultava garantir cobertura dos novos módulos (Mídia Kit, Finanças/Fomento, Anais, Credenciamento Offline, Estúdio de Certificados e Pesquisa NPS) e manter linguagem orientada a valor.
- **Decisão:** Extrair a estrutura textual e semântica das vitrines para `src/domain/platform/public-showcase-content.ts` (domínio puro, sem imports de Next/Prisma), organizar `/para-instituicoes#diferenciais` em grade simétrica 3×3 (9 cartões com badges de categoria) e adicionar a faixa `lifecycle-section` (*Antes · Durante · Depois*) antes dos planos.
- **Justificativa:** Permite verificar por testes unitários a presença de todos os módulos-chave, a simetria da grade e a ausência de jargão técnico, mantendo os Server Components enxutos e preservando `featured-events-section` e todos os `data-testid` existentes.
- **Consequências:** Novas capacidades de destaque passam a ser atualizadas em um único módulo de domínio com cobertura automática em Vitest e Playwright.

---

## 5. Lições Aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| Risco de regressão no E2E `auth-tenancy.spec.ts:73` ao renomear o título da jornada em `/` | O teste busca `getByRole('heading', { name: /toda a jornada do evento/i })` | Mantivemos o prefixo *"Toda a jornada do evento: da inscrição ao pós-evento"* e travamos o invariante em `f155-vitrines-publicas.test.ts` |

---

## 6. Evidência de Verificação

```text
npm run typecheck
  → 0 erros

npm run lint
  → 0 erros (1 warning pré-existente fora do escopo em .dsh-analysis/forms.mjs)

npx vitest run tests/unit/f155-vitrines-publicas.test.ts tests/unit/design-system-guard.test.ts tests/unit/f78-fatia4-publicas.test.ts
  → 26 passed (3 test files: f155=5, design-system-guard=5, f78-fatia4-publicas=16)

docker compose --profile app up -d --build web
  → Image eventflow/web:local Built · Container eventflow-web Started

npx playwright test tests/e2e/f155-vitrines-publicas.spec.ts tests/e2e/f71-vitrine-e-leads.spec.ts
  → 5 passed (6.7s)
```

---

## 7. Comandos Operacionais

```bash
npm run typecheck
npm run lint
npx vitest run tests/unit/f155-vitrines-publicas.test.ts tests/unit/design-system-guard.test.ts
docker compose --profile app up -d --build web
npx playwright test tests/e2e/f155-vitrines-publicas.spec.ts tests/e2e/f71-vitrine-e-leads.spec.ts
```

---

## 8. Dívidas Técnicas

Nenhuma dívida criada nem quitada nesta fase (**36 dívidas abertas** mantidas).

---

## 9. Checklist de Aceite

- [x] Jornada do participante em `/` atualizada com 4 pilares cobrindo agenda, credenciamento offline/QR, trabalhos/Anais/gamificação e certificados/pós-evento NPS.
- [x] Banner institucional em `/` atualizado sem jargão técnico e com 6 destaques de valor.
- [x] `/para-instituicoes` atualizado com hero ponta a ponta, grade 3×3 (9 diferenciais), faixa *Antes · Durante · Depois* e planos revisados.
- [x] Conformidade estrita com tokens semânticos (`design-system-guard.test.ts` verde) e zero regressões em `f71-vitrine-e-leads.spec.ts`.
- [x] Testes unitários (5) e E2E (1) passando após rebuild do container `web`.
- [x] Documentação, `AGENTS.md` (< 64.800 bytes), `README.md` e catraca `f79` atualizados.
