# FASE 144 — Convite Direto por Evento (`scope = 'EVENT'`)

## 1. Sumário Executivo

A FASE 142 entregou a concessão de papéis restritos a um único evento (`scope = 'EVENT'`) para quem **já é membro ativo** da instituição. A **FASE 144** fecha o ciclo para **pessoas externas** (voluntários de credenciamento, revisores convidados ou organizadores pontuais) que ainda não têm vínculo com a instituição: agora é possível convidá-las por e-mail diretamente na tela do evento, garantindo que o acesso nasça já confinado àquele evento.

| Entregável | Caminho |
|---|---|
| Migração Prisma (`eventId` + índice único com `COALESCE`) | `prisma/migrations/20261129211500_f144_event_scoped_invitations/migration.sql` |
| Schema Prisma (`TenantInvitation.eventId` + `Event.invitations`) | `prisma/schema.prisma` |
| Regras puras de convite por evento | `src/domain/communication/invitation-rules.ts` |
| Template de e-mail com escopo de evento | `src/domain/communication/email-templates.ts` |
| Serviço de convites (`inviteMember`, `reissueInvitation`, `revokeInvitation`, `listInvitations`, `findInvitationByToken`, `acceptInvitation`) | `src/lib/communication/invitation-service.ts` |
| Server Actions com `eventId` + revalidação de `/eventos/[id]/equipes` | `src/app/actions/communication-actions.ts` |
| UI de convite no evento + lista de convites do evento | `src/app/t/[tenantSlug]/(app)/administracao/eventos/[eventId]/equipes/page.tsx` |
| Formulário reutilizável com escopo opcional de evento | `src/components/communication/invite-member-form.tsx` |
| Badge de escopo (`Instituição` × `Evento · <título>`) na tabela de convites | `src/app/t/[tenantSlug]/(app)/administracao/equipe/page.tsx` |
| Página pública de aceite exibindo evento e consequência restrita | `src/app/t/[tenantSlug]/(public)/convite/page.tsx` |
| Testes unitários (4 cenários) | `tests/unit/f144-event-invitation-rules.test.ts` |
| Teste E2E ponta a ponta | `tests/e2e/f144-convite-por-evento.spec.ts` |

**Números da fase:** 1 migração SQL · 4 testes unitários novos (+1 em `f117` da Onda 1) · 1 teste E2E novo · **5.106** Vitest (331 arquivos) · **582** E2E (+1 skip) · **ADR-543**.

---

## 2. O Problema Mais Difícil

Permitir convidar voluntários externos para um evento específico **sem duplicar toda a infraestrutura de convites** (tabela paralela, rota de aceite paralela, fila de e-mail paralela) e sem quebrar o índice único parcial `tenant_invitations_live_email_key` — já que uma mesma pessoa pode ser convidada para o **Congresso A** e o **Simpósio B** simultaneamente.

Além disso, no aceite de um convite de evento:
- Quem **ainda não é membro ativo** da instituição precisa passar pela **quota de membros do plano** (`evaluateMemberQuota`) ao subir para `UserTenantProfile(kind = 'MEMBER', status = 'ACTIVE')`;
- Quem **já é membro ativo** da instituição não deve ser bloqueado por `ALREADY_MEMBER` nem consumir uma segunda vaga de quota — recebe apenas a concessão `RoleAssignment(scope = 'EVENT', eventId)`.

---

## 3. Decisões Técnicas e ADR

### ADR-543 — Unificação de convites por instituição e por evento em `TenantInvitation`
- **Contexto:** `TenantInvitation` já implementa hash SHA-256 do código, estado derivado na leitura (`invitationState`), outbox de e-mail, reenvio seguro e trilha de auditoria.
- **Decisão:** Adicionar `eventId UUID NULL` (FK `ON DELETE CASCADE` para `events.id`) em `tenant_invitations` e atualizar o índice único parcial `tenant_invitations_live_email_key` para `("tenantId", "email", COALESCE("eventId", '00000000-0000-0000-0000-000000000000'::uuid)) WHERE "status" = 'PENDING'`. Os papéis convidáveis no escopo de evento espelham `EVENT_ASSIGNABLE_ROLES` (`STAFF`, `ORGANIZER`, `CHAIR`, `REVIEWER`, `FINANCE`). Convidar exige `tenant:member:invite` no escopo da instituição por impactar a quota de membros.
- **Consequências:** Zero duplicação de rotas ou tabelas; `reissueInvitation` e `revokeInvitation` preservam e revalidam o evento automaticamente; a tabela de `/administracao/equipe` mantém visão consolidada de todos os convites (institucionais e de evento).

---

## 4. Lições Aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| `TypeError: Cannot read properties of undefined (reading 'brandName')` no unitário de `renderEmail` | `renderEmail` recebe 3 argumentos (`template`, `payload`, `{ brandName }`) e o teste omitiu o 3º parâmetro | Passado `{ brandName: 'UFBA Demo' }` na chamada de teste em `f144-event-invitation-rules.test.ts` |

---

## 5. Evidência de Verificação

- `npx prisma generate` + `npx prisma migrate deploy`: migração `20261129211500_f144_event_scoped_invitations` aplicada com sucesso.
- `npm run typecheck`: 0 erros.
- `npm run lint`: 0 erros, 0 warnings.
- `npx vitest run tests/unit/f144-event-invitation-rules.test.ts tests/unit/design-system-guard.test.ts`: **9/9 passando**.
- `npm run db:verify`: `Contrato íntegro.`
- `npm run db:verify:isolation`: `9/9 verificações passaram.`
- `docker compose --profile app up -d --build web`: build e recriação concluídos (`Compiled successfully`).
- `npx playwright test tests/e2e/f144-convite-por-evento.spec.ts tests/e2e/f142-papeis-por-evento.spec.ts tests/e2e/communication.spec.ts tests/e2e/member-lifecycle.spec.ts`: **8/8 passando**.

---

## 6. Comandos Operacionais

```bash
npx prisma migrate deploy
npm run db:verify
npm run db:verify:isolation
npx vitest run tests/unit/f144-event-invitation-rules.test.ts
npx playwright test tests/e2e/f144-convite-por-evento.spec.ts
```

---

## 7. Dívidas Técnicas

Nenhuma nova dívida aberta; **36 dívidas abertas** mantidas em `docs/dividas-tecnicas.md`.

---

## 8. Checklist de Aceite

- [x] Coluna `eventId` nulável e índice único parcial com `COALESCE` em `tenant_invitations`
- [x] Regras puras `invitableEventRoles` / `isInvitableEventRole` / `evaluateAcceptance` / `invitationConsequence`
- [x] Template de e-mail e página `/t/<slug>/convite` exibindo explicitamente o evento e a restrição de escopo
- [x] Aceite concedendo `RoleAssignment(scope = 'EVENT', eventId)` sem vazar papéis `TENANT` e respeitando quota
- [x] Formulário e lista de convites em `/administracao/eventos/[eventId]/equipes` + badge de escopo em `/administracao/equipe`
- [x] Testes unitários, E2E ponta a ponta, `db:verify` e `db:verify:isolation` verdes
