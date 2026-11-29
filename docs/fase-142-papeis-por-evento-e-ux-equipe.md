# FASE 142 — Papéis por Evento (RBAC `EVENT`) e UX de Equipe / Equipes do Evento

## 1. Sumário executivo

Esta fase preenche a lacuna operacional descoberta na auditoria de `/administracao/equipe` e `/administracao/eventos/[eventId]/equipes`: o motor de RBAC já suportava `RoleAssignment` com `scope = 'EVENT'`, mas nenhuma tela permitia conceder ou revogar papéis restritos a um único evento (ex.: `STAFF` / *Equipe de operação* atuando em apenas um congresso). Agora a concessão/revogação por evento vive em `/administracao/eventos/[eventId]/equipes`, claramente separada dos grupos de trabalho do Kanban, e `/administracao/equipe` exibe explicitamente o escopo (nome do evento) em cada badge de papel.

| Entrega | Arquivo | Papel |
|---|---|---|
| Domínio puro | `src/domain/tenancy/event-role-rules.ts` | Lista canônica `EVENT_ASSIGNABLE_ROLES` (`STAFF`, `ORGANIZER`, `CHAIR`, `REVIEWER`, `FINANCE`), descrições em português e diff `evaluateEventRoleChange` (ADR-541) |
| Serviço de aplicação | `src/lib/admin/event-role-service.ts` | `listEventMemberRoles` e `updateEventMemberRoles` sob `withTenant`, com auditoria `PERMISSION_CHANGE` |
| Enriquecimento de leitura | `src/lib/admin/member-service.ts` | `getTeamOverview` inclui `eventId` e `eventTitle` nos `RoleAssignment` de evento |
| Server Action | `src/app/actions/member-actions.ts` | `updateEventMemberRolesAction` com guarda `tenant:role:assign` e `revalidatePath` nas duas telas |
| Painel de papéis por evento | `src/components/admin/event-member-roles-panel.tsx` | Listagem de quem possui papel exclusivo no evento + concessão/alteração/revogação inline |
| UX `/eventos/[id]/equipes` | `src/app/t/[tenantSlug]/(app)/administracao/eventos/[eventId]/equipes/page.tsx` | Separação clara entre *Acessos e papéis neste evento* e *Grupos de trabalho (Demandas e vitrine)*, trocando `<select multiple>` dos cartões existentes por checkboxes clicáveis |
| UX `/administracao/equipe` | `src/app/t/[tenantSlug]/(app)/administracao/equipe/page.tsx`, `src/components/admin/member-actions.tsx` | Badges distinguindo papéis da instituição vs evento (`Equipe de operação · Congresso 2026`), badge semântico em `Situação`, remoção de siglas em inglês (`STAFF`/`REVIEWER`) e fim do truncamento nos checkboxes |
| Testes unitários | `tests/unit/f142-event-role-rules.test.ts` | 5 testes cobrindo allowlist, diff, revogação total, idempotência e recusa de papéis de governança |
| Teste E2E | `tests/e2e/f142-papeis-por-evento.spec.ts` | Fluxo completo de concessão de `STAFF` por evento, verificação do escopo em `/administracao/equipe` e revogação sem afetar papéis de instituição |

**Números da fase:** 3 arquivos novos de produção · 4 arquivos de produção refinados · **5 testes unitários** novos · **1 teste E2E** novo · **0 migrações** · **1 ADR** (`ADR-541`).

---

## 2. O problema mais difícil

Separar sem ambiguidade três camadas que antes se confundiam na cabeça do organizador: (1) **acesso na instituição inteira** (`scope = 'TENANT'`), (2) **acesso restrito a um evento** (`scope = 'EVENT'`) e (3) **grupos de trabalho do Kanban/vitrine pública** (`EventTeam`) — preservando o contrato E2E de `demand-board.spec.ts` e `member-lifecycle.spec.ts`.

---

## 3. Decisões técnicas

- **Sem migração de banco**: `role_assignments` já possui `scope = 'EVENT'` e `eventId`; apenas faltavam domínio, serviço, action e interface.
- **Zerar papéis de evento é permitido**: diferente de `/administracao/equipe` (onde retirar todos os papéis de instituição exige rebaixamento ou remoção), remover todos os papéis de um evento apenas encerra o acesso específico àquele evento.
- **Preservação do `<select multiple>` apenas em `Nova equipe`**: `demand-board.spec.ts` usa `.selectOption` no formulário de criação; nos cartões de equipes existentes a seleção migrou para checkboxes clicáveis (enviando o mesmo `memberIds` no `FormData`).

---

## 4. ADRs

### ADR-541 — Gestão de papéis operacionais por evento (`scope = 'EVENT'`) na tela de equipes do evento
- **Contexto:** Organizadores precisam conceder acesso temporário (como `Equipe de operação` para credenciamento ou `Revisor(a)` para um único congresso) sem conceder acesso global à instituição inteira, e a tela de equipe mencionava essa capacidade sem que existisse UI para executá-la.
- **Decisão:** Criar `event-role-rules.ts` (allowlist dos 5 papéis operacionais: `STAFF`, `ORGANIZER`, `CHAIR`, `REVIEWER`, `FINANCE`), `event-role-service.ts`, `updateEventMemberRolesAction` (guarda `tenant:role:assign`, auditoria `PERMISSION_CHANGE`) e expor o painel `EventMemberRolesPanel` em `/administracao/eventos/[eventId]/equipes`, destacando o escopo com o título do evento também na coluna `Papéis` de `/administracao/equipe`.
- **Justificativa:** Reaproveita 100% do motor RBAC e das guardas `allowedScopes: ['TENANT', 'EVENT']` já existentes, elimina a promessa quebrada na UI e diferencia papéis de acesso de grupos de demandas.
- **Consequências:** Membros ativos da instituição podem receber e perder papéis em eventos específicos com rastreabilidade completa e sem risco de alterar suas permissões institucionais.

---

## 5. Lições aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| Badge `COORDENAÇÃO CIENTÍFICA` visível em `/administracao/equipe` com checkbox desmarcado | A tabela listava `member.roles` (todos os escopos) sem indicar o escopo, enquanto o editor só marcava `member.tenantRoles` | Incluído `eventId`/`eventTitle` em `getTeamOverview` e exibido badge `info` com o nome do evento (`Papel · Nome do Evento`) |
| Risco de quebrar `demand-board.spec.ts:381` ao trocar `<select multiple>` por checkboxes | O teste chama `teamForm.getByTestId('team-members').selectOption(...)` na criação | Mantido `<select multiple>` no formulário de criação e migrados os cartões de equipes existentes para checkboxes |

---

## 6. Evidência de verificação

```text
npx vitest run tests/unit/f142-event-role-rules.test.ts tests/unit/design-system-guard.test.ts
  → 2 passed (2) · 10 passed (10)

npm run lint && npx tsc --noEmit --noUnusedLocals
  → 0 erros, 0 warnings

docker compose --profile app up -d --build web
  → Build concluído e container eventflow-web recriado (exit code 0)

npx playwright test tests/e2e/f142-papeis-por-evento.spec.ts tests/e2e/member-lifecycle.spec.ts tests/e2e/demand-board.spec.ts --reporter=list
  → 11 passed (18.1s)
```

---

## 7. Comandos operacionais

```bash
npx vitest run tests/unit/f142-event-role-rules.test.ts
npx playwright test tests/e2e/f142-papeis-por-evento.spec.ts --reporter=list
```

---

## 8. Dívidas técnicas e pontos de atenção

- Nenhuma dívida nova aberta; contagem permanece em **36 dívidas abertas**.

---

## 9. Checklist de aceite

- [x] Concessão e revogação de papéis por evento (`STAFF`, `ORGANIZER`, `CHAIR`, `REVIEWER`, `FINANCE`) em `/administracao/eventos/[eventId]/equipes`
- [x] Auditoria `PERMISSION_CHANGE` e guarda `tenant:role:assign` no servidor
- [x] Diferenciação visual entre papéis de instituição e papéis de evento em `/administracao/equipe`
- [x] Checkboxes clicáveis para membros nos cartões de grupos de trabalho do evento
- [x] Testes unitários (5) + E2E (11 no recorte) + `lint` + `tsc` + Docker build verdes
