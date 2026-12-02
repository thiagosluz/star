# FASE 158 — Módulos Ativáveis por Evento (Perfis de Complexidade)

## 1. Sumário Executivo

Com 21 áreas de gestão na raiz do evento (`/administracao/eventos/[eventId]`), eventos simples (como workshops ou encontros de 1 dia) sofriam carga cognitiva excessiva ao exibir módulos avançados não utilizados (Trabalhos/Anais, Patrocínio/Mídia Kit, Finanças/Fomento, Kanban, Sorteios, API v1). Esta fase introduz módulos ativáveis por evento em `Event.settings.modules` (sem migração de schema), com 3 perfis prontos em 1 clique e comportamento *fail-open* para eventos legados.

| Entregável | Arquivo | Status |
|---|---|---|
| Domínio puro: 8 módulos opcionais, 3 perfis prontos e leitor *fail-open* | `src/domain/events/event-modules-rules.ts` | ✅ |
| Serviço `saveEventModules` (`Event.settings.modules` + auditoria `UPDATE`) | `src/lib/events/event-modules-service.ts` | ✅ |
| Exposição de `modules` em `getAdminEvent` sem consulta extra | `src/lib/admin/catalog-service.ts` | ✅ |
| Server Action `saveEventModulesAction` (`EVENT_UPDATE`) | `src/app/actions/event-modules-actions.ts` | ✅ |
| Painel `<EventModulesPanel />` em `/administracao/eventos/[eventId]/dados#modulos` | `src/components/admin/event-modules-panel.tsx`, `.../dados/page.tsx` | ✅ |
| Filtragem da raiz do evento + banner discreto de módulos ocultos | `src/app/t/[tenantSlug]/(app)/administracao/eventos/[eventId]/page.tsx` | ✅ |
| Suíte unitária da FASE 158 (5 testes) | `tests/unit/f158-modulos-ativaveis-evento.test.ts` | ✅ |
| Suíte E2E Playwright da FASE 158 (1 cenário ponta a ponta) | `tests/e2e/f158-modulos-ativaveis-evento.spec.ts` | ✅ |

**Números da fase:** 6 arquivos novos · 3 arquivos atualizados · 0 migrações · +5 testes Vitest · +1 cenário Playwright E2E · 1 ADR (`ADR-564`).

---

## 2. O Problema Mais Difícil

Reduzir drasticamente a carga cognitiva da raiz do evento para eventos simples **sem**:
1. Quebrar nenhum evento existente, seed ou suíte E2E (*fail-open* obrigatório);
2. Adicionar uma 6ª `<section>` na raiz do evento (catraca `f77` trava exatamente 2 declarações `<section>`);
3. Apagar ou bloquear acesso a dados já cadastrados caso o organizador desative um módulo temporariamente.

---

## 3. Decisões Técnicas

- **Persistência em `Event.settings.modules` (sem migração):** `getAdminEvent` já selecionava `settings: true`; `readEventModules(event.settings)` aplica *fail-open* (qualquer chave ausente ou inválida assume `true`), mantendo 100% de compatibilidade com todos os eventos existentes.
- **Núcleo essencial protegido por construção:** as 9 áreas nucleares (`dados`, `formulario`, `programacao`, `salas`, `pagina`, `publico`, `crachas`, `confirmacoes`, `certificados`) nunca são ocultadas; apenas os 8 módulos opcionais podem ser ligados/desligados.
- **3 Perfis Prontos (`SIMPLE`, `SYMPOSIUM`, `FULL`):** permitem configurar o painel inteiro em 1 clique em `/dados#modulos`, com ajustes granulares livres logo abaixo e link direto *"Gerenciar módulos"* no banner discreto (`<div>`, não `<section>`) da raiz quando há módulos ocultos.

---

## 4. ADRs

### ADR-564 — Módulos Ativáveis por Evento em `Event.settings.modules` com Fail-Open e 3 Perfis Prontos

- **Contexto:** A raiz do evento cresceu para 21 cartões; eventos simples não utilizam módulos como Finanças/Fomento, Anais, Mídia Kit, Kanban, Sorteios ou API v1.
- **Decisão:** Armazenar um mapa booleano de 8 módulos opcionais em `Event.settings.modules` lido em modo *fail-open* (`readEventModules`), oferecer 3 perfis prontos (*Workshop / Evento Simples*, *Simpósio / Encontro*, *Congresso Completo*) em `/dados#modulos` e filtrar `EVENT_AREAS` na raiz do evento exibindo um aviso discreto em `<div>` quando houver módulos ocultos.
- **Justificativa:** Zero custo de migração ou consulta adicional, zero regressão em eventos legados e catracas (`f53`/`f77`), e redução imediata de ruído visual para organizadores de eventos menores sem destruir dados.
- **Consequências:** Novos cartões opcionais adicionados futuramente a `EVENT_AREAS` podem ser vinculados a um módulo existente ou novo em `EVENT_MODULE_CATALOG`.

---

## 5. Lições Aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| `tsc` rejeitou `changes` em `recordAudit` com campos soltos | O contrato de `AuditInput.changes` exige pares `{ from, to }` por chave | Enviado `changes: { modules: { from: beforeModules, to: sanitized } }`, que também melhora a leitura em `/administracao/auditoria` |

---

## 6. Evidência de Verificação

```text
npm run typecheck → 0 erros
npm run lint      → 0 erros
npx vitest run tests/unit/f158-modulos-ativaveis-evento.test.ts tests/unit/f77-exportacao-do-evento.test.ts tests/unit/design-system-guard.test.ts tests/unit/f61-varredura-escuro.test.ts
  → 31 passed (4 test files)
docker compose --profile app up -d --build web → eventflow/web:local reconstruída
npx playwright test tests/e2e/f158-modulos-ativaveis-evento.spec.ts → 1 passed
```

---

## 7. Comandos Operacionais

```bash
npm run typecheck
npm run lint
npx vitest run tests/unit/f158-modulos-ativaveis-evento.test.ts tests/unit/f77-exportacao-do-evento.test.ts
docker compose --profile app up -d --build web
npx playwright test tests/e2e/f158-modulos-ativaveis-evento.spec.ts
```

---

## 8. Dívidas Técnicas

Nenhuma dívida criada nem quitada nesta fase (**36 dívidas abertas** mantidas).

---

## 9. Checklist de Aceite

- [x] Domínio puro `event-modules-rules.ts` com 8 módulos, 3 perfis prontos e *fail-open*.
- [x] Persistência em `Event.settings.modules` com auditoria `UPDATE` e sem sobrescrever outras chaves.
- [x] Painel `<EventModulesPanel />` em `/dados#modulos` e filtragem dos cartões na raiz do evento preservando a catraca `f77`.
- [x] Testes unitários (5) e E2E (1) passando após rebuild do container `web`.
- [x] Documentação, `AGENTS.md` (< 64.800 bytes), `README.md` (incluindo `I8`) e `f79` atualizados.
