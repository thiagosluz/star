# FASE 143 — Página Dedicada de Auditoria (`/administracao/auditoria`), Tradução Humana e Exportação CSV

## 1. Sumário executivo

A Trilha de Auditoria saiu do rodapé técnico de `/administracao` para ganhar **página própria** (`/t/[tenantSlug]/administracao/auditoria`) e **entrada dedicada no menu lateral (`OPERAÇÃO → Auditoria`)** protegida por `tenant:audit:read`. Toda a trilha passa a ser exibida em português humano (ações, módulos e nomes de campos traduzidos), com **4 cards KPI** (incluindo acessos/exportações LGPD e mudanças de permissão), **filtros combináveis** (busca, ação, módulo e intervalo de datas), **inspeção expansível `Antes → Depois`** (`from → to`, ID e IP), **paginação** (25 por página) e **exportação CSV** auditada.

| Entrega | Arquivo | Papel |
|---|---|---|
| Domínio puro | `src/domain/admin/audit-presentation-rules.ts` | Tradução de ações (`auditActionLabel`/`auditActionTone`), módulos (`auditEntityLabel`), campos (`auditFieldLabel`), formatação de diff (`formatAuditValue`), validação de filtros e gerador CSV (`buildAuditCsv`, ADR-542) |
| Consulta paginada | `src/lib/admin/audit-query-service.ts` | `queryTenantAuditLog` sob `withTenant` com filtros por ação, módulo, autor/ID, período, contadores agregados e lista dinâmica de módulos |
| Exportação CSV | `src/app/api/t/[tenantSlug]/administracao/auditoria/exportar/route.ts` | `GET` guardado por `tenant:audit:read`, respeitando os filtros ativos e registrando `AuditAction.EXPORT` na própria trilha |
| Página dedicada | `src/app/t/[tenantSlug]/(app)/administracao/auditoria/page.tsx` | KPIs, barra de filtros por URL (`GetSearchForm`), lista traduzida com `<details> Ver detalhes` (`Antes → Depois`), paginação e download CSV |
| Menu e resumo | `src/components/shell/tenant-nav.tsx`, `src/app/t/[tenantSlug]/(app)/administracao/page.tsx` | Item `Auditoria` em `OPERAÇÃO` (`tenant:audit:read`), cartão em `Áreas de gestão` e resumo traduzido das 5 últimas entradas em `/administracao` com link `Ver auditoria completa →` |
| Testes unitários | `tests/unit/f143-audit-presentation-rules.test.ts` | 5 testes cobrindo traduções, tons, filtros de data e CSV |
| Teste E2E | `tests/e2e/f143-auditoria-dedicada.spec.ts` | Menu `Auditoria`, tradução, filtro por ação, exportação CSV (`200 text/csv`) e bloqueio para `PARTICIPANT` |

**Números da fase:** 4 arquivos novos de produção · 2 arquivos de produção refinados · **5 testes unitários** novos · **1 teste E2E** novo · **0 migrações** · **1 ADR** (`ADR-542`).

---

## 2. O problema mais difícil

Transformar uma tabela de log particionada (`audit_logs`) — antes exibida com rótulos crus (`EXPORT`, `Activity`, `attendanceSheetPdf`) e sem qualquer filtro — numa ferramenta útil de governança e conformidade LGPD, mantendo compatibilidade com os testes existentes de `/administracao` e da barra lateral (`f62`).

---

## 3. Decisões técnicas

- **Permissão dedicada `tenant:audit:read`**: já existia no RBAC e passa a governar tanto o item `Auditoria` no menu lateral quanto a página e a rota de exportação CSV.
- **Resumo mantido em `/administracao`**: mantém `data-testid="audit-log"` com as 5 últimas entradas já traduzidas + botão `Ver auditoria completa →`, preservando o fluxo de `platform-journey.spec.ts`.
- **Exportação da auditoria é auditada**: baixar o CSV da trilha grava um registro `EXPORT` em `AuditLog` com o total de linhas exportadas.

---

## 4. ADRs

### ADR-542 — Página dedicada de Auditoria com tradução de domínio, diff `Antes → Depois` e exportação CSV auditada
- **Contexto:** O bloco de trilha de auditoria no rodapé de `/administracao` exibia identificadores crus em inglês (`EXPORT`, `READ`, `Activity`, `card_share_link`), não oferecia filtros/paginação e ocultava os valores alterados (`from → to`).
- **Decisão:** Criar `audit-presentation-rules.ts` para tradução canônica de ações, entidades e campos; `queryTenantAuditLog` com filtros combináveis e paginação; a página `/administracao/auditoria` com entrada `Auditoria` no grupo `OPERAÇÃO` (guardada por `tenant:audit:read`); e o endpoint CSV `/api/t/[slug]/administracao/auditoria/exportar` com registro de auditoria próprio.
- **Justificativa:** Dá visibilidade real de governança e LGPD para gestores da instituição sem depender de acesso ao banco, reduzindo drasticamente a carga cognitiva ao substituir termos técnicos por português claro.
- **Consequências:** Toda nova entidade auditada ganha fallback humanizado automaticamente e pode ser adicionada ao mapa canônico em um único arquivo de domínio.

---

## 5. Lições aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| `platform-journey.spec.ts:316` falhou esperando `'activity'` e `'track'` em `audit-log` | O teste antigo conferia o nome técnico cru em inglês, que passou a ser exibido como `'Atividade'` e `'Trilha'` | Atualizadas as asserções em `platform-journey.spec.ts` para `/Atividade\|activity/i` e `/Trilha\|track/i` |

---

## 6. Evidência de verificação

```text
npx vitest run tests/unit/f143-audit-presentation-rules.test.ts tests/unit/design-system-guard.test.ts
  → 2 passed (2) · 10 passed (10)

npm run lint && npx tsc --noEmit --noUnusedLocals
  → 0 erros, 0 warnings

docker compose --profile app up -d --build web
  → Build concluído e container eventflow-web recriado (exit code 0)

npx playwright test tests/e2e/f143-auditoria-dedicada.spec.ts --reporter=list
  → 1 passed (4.6s)
```

---

## 7. Comandos operacionais

```bash
npx vitest run tests/unit/f143-audit-presentation-rules.test.ts
npx playwright test tests/e2e/f143-auditoria-dedicada.spec.ts --reporter=list
```

---

## 8. Dívidas técnicas e pontos de atenção

- Nenhuma dívida nova aberta; contagem permanece em **36 dívidas abertas**.

---

## 9. Checklist de aceite

- [x] Página dedicada `/administracao/auditoria` com KPIs, filtros, `Antes → Depois`, paginação e CSV
- [x] Item `Auditoria` no menu lateral `OPERAÇÃO` (`tenant:audit:read`) + atalho e resumo traduzido em `/administracao`
- [x] Tradução completa de ações, módulos e campos sem termos crus em inglês
- [x] Testes unitários (5) + E2E (`f143`, `platform-journey`, `f62`) + `lint` + `tsc` + Docker build verdes
