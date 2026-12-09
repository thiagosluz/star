# FASE 190 — Prontidão de Piloto

## 1. Sumário Executivo

Esta fase fecha seis frentes objetivas de **prontidão para o piloto em ambiente real** apontadas na auditoria pré-piloto, eliminando atritos de divulgação, operação de suporte, tráfego desnecessário no painel e perda silenciosa de cliques em rede móvel congestionada (`4G` lento). Além disso, quita integralmente as dívidas técnicas **E76** (removendo o último `test.fixme` da suíte E2E) e **E96**, e quita a metade de suporte administrativo da **E68**.

| Entrega | Como ficou |
|---|---|
| Cartões OpenGraph / WhatsApp (`metadataBase`) | `resolveMetadataBase(process.env.APP_URL)` em `src/domain/shared/site-url-rules.ts` aplicada no `RootLayout` (`src/app/layout.tsx`). Qualquer imagem relativa de metadados/OpenGraph passa a resolver contra a URL pública configurada (caindo em `http://localhost:3000` apenas quando ausente ou inválida) |
| Resgate auditado de 2FA (E68 · suporte) | Tela em `/superadmin/governanca` (`<TwoFactorRecoveryForm />` com diálogo de confirmação e motivo obrigatório de 10 a 500 caracteres), `npm run auth:reset-2fa` (dry-run por padrão; aplica somente com `--confirmar`) e serviço único `resetUserTwoFactorBySupport` com auto-reset bloqueado (`SELF_RESET_FORBIDDEN`), remoção de `two_factor`, revogação de todas as sessões, trilha `TWO_FACTOR_RESET_BY_SUPPORT` (`CRITICAL`) em `identity_audit_logs` e aviso por e-mail |
| Sino de notificações via `GET` + store compartilhado | `GET /api/t/[tenantSlug]/notificacoes` (`Cache-Control: private, no-store`, `guardAction` com `TENANT_READ` em escopos `TENANT`/`EVENT`) + `notification-bell-store.ts` com `useSyncExternalStore`. As duas instâncias no DOM (`sidebar` e `mobile`) compartilham requisição, timer, listener de foco e estado de lido/rollback (`markNotificationsSeenAction`); respostas não-OK cancelam `response.body` para não prender conexões |
| Painel `?` no celular e busca `Enter` | `<HelpContextButton />` reposicionado na pílula minimizada (`bottom-20 lg:bottom-4 right-4`) acima da `MobileBottomNav`, e envio por `Enter`/lupa só interceptado quando existe resultado local (`results[0]`) ou busca vazia — deixando termos presentes apenas no corpo seguirem pela navegação nativa `GET /t/<slug>/ajuda?busca=...` |
| Paginação real em `/administracao/certificados` (E96) | `listCertificatesPaginatedForAdmin` e regras puras em `certificate-admin-filter-rules.ts` (`ADMIN_CERTIFICATES_PAGE_SIZE = 50`), trazendo `total`, `failedTotal` e fatia da página na mesma transação `withTenant`, com `<nav data-testid="certificates-pagination">` preservando `?q=` e `?situacao=` |
| Proteção pré-hidratação em botões críticos (E76) | Rotas `POST /api/t/[tenantSlug]/confirmacoes/item`, `/credenciamento/acao` e `/inscricoes/acao` com guarda same-origin (`assertSameOriginPost`), redirecionamento HTTP `303` relativo (`redirectSeeOther`, nunca usando host de bind) e fallback seguro em `safeTenantReturnPath`. `<ConfirmationItemsChecklist />`, `<QueueRow />`, `<EventRegistrationForm />` e `<RegistrationForm />` enviam `POST` nativo antes da hidratação e mantêm `useOptimistic`/`useActionState`/`useFormStatus` depois que o cliente assume |

### Números da fase

| Medida | Antes | Depois |
|---|---|---|
| Vitest (aprovados/total) | 6087/6087 (434 arquivos) | **6102/6102 (437 arquivos)** |
| Playwright E2E | 641 + 1 skip | **644/644 (0 skips)** |
| ADRs | 685 | **689** (`ADR-686` … `ADR-689`) |
| Dívidas abertas | 38 | **36** (**E76** e **E96** quitadas; metade de suporte da **E68** entregue) |
| Migrações | — | **1** (`20261209010000_f190_two_factor_reset_audit`) |
| Testes novos/atualizados | — | +5 unitários (`f190`), +1 cobertura de evento em `export-and-identity-audit`, +2 componentes (`f190`), +2 no sino (`sino-de-notificacoes`), +5 integração (`f190`), +2 E2E (`f190-prontidao-piloto`) + 1 `test.fixme` promovido a ativo (`inline-action-without-js`) |

---

## 2. O problema mais difícil e o que ele definiu

O ponto mais delicado da fase foi fechar a dívida **E76** (cliques perdidos antes da hidratação do bundle JavaScript em confirmação de vaga, credenciamento no balcão e inscrição) **sem abrir mão do otimismo do React 19** após a hidratação, e fazê-lo passar contra o contêiner Docker real.

Formulários com `useActionState`/`onSubmit` dependem do runtime do React já hidratado no cliente; durante o carregamento em rede 4G instável, o HTML SSR já está visível, mas um `<form>` cujo `action` seja uma função React intercepta ou perde a interação pré-hidratação. A solução adotada separa os dois momentos de ciclo de vida sem bifurcar a lógica de negócio:

1. **Antes da hidratação (`useIsInteractive() === false`)** — `<form>` carrega `action="/api/t/<slug>/..."` e `method="post"`. Qualquer clique enquanto o bundle baixa dispara um `POST` HTTP tradicional do próprio navegador, executado pela mesma Server Action no servidor, com resposta `303 See Other` para o caminho sanitizado da instituição.
2. **Depois da hidratação (`useIsInteractive() === true`)** — React assume o comando progressivamente, executando `useOptimistic`, `useActionState` e feedback inline sem recarregar a página.

Nos testes contra o contêiner `eventflow/web`, esse desenho revelou dois comportamentos reais invisíveis no unitário:
- Dentro de `next start` escutando em `0.0.0.0:3000`, `request.url` carrega host `0.0.0.0`, fazendo `NextResponse.redirect(new URL(..., request.url))` devolver `Location: http://0.0.0.0:3000/...` — abortado pelo Chromium (`net::ERR_ABORTED`). Emitir `Location` **relativa** (`/t/...`) no status `303` eliminou a dependência do host interno e de proxies reversos.
- No sino em `GET /api/t/[slug]/notificacoes`, exigir `registration:read:own` bloqueava perfis de operação sem inscrição (`STAFF` / `ORGANIZER` no balcão) com HTTP `403`, e o `fetch` que retornava cedo em `!response.ok` sem consumir/cancelar `response.body` deixava o stream aberto no Chromium travando `networkidle` por 60 s.

---

## 3. Decisões técnicas explicadas

- **`metadataBase` por função pura (`resolveMetadataBase`)**: em vez de fazer `new URL(process.env.APP_URL)` direto no `layout.tsx` (que derrubaria toda a árvore SSR caso `APP_URL` viesse malformada ou vazia no `.env`), validamos protocolo `http:`/`https:` com fallback explícito para `http://localhost:3000`.
- **Resgate de 2FA centralizado em `two-factor-recovery-service.ts`**: em vez de ter uma lógica no painel `/superadmin/governanca` e outra no script CLI, ambos chamam o mesmo serviço (`resetUserTwoFactorBySupport`) que executa a alteração atômica em `adminPrisma.$transaction` (`twoFactor.deleteMany`, `user.update({ twoFactorEnabled: false })`, `session.deleteMany`), bloqueia auto-reset (`SELF_RESET_FORBIDDEN`), grava `IdentityAuditLog` e notifica por e-mail de forma não-bloqueante.
- **Sino em `GET` + `useSyncExternalStore` por `tenantSlug`**: Server Actions são serializadas em fila no Next.js e usam `POST`. Como `AppShell` renderiza duas instâncias de `<NotificationBell />` (`sidebar` e `mobile`), o store externo garante no máximo uma requisição `GET` em voo, um timer de 60 s e um listener de foco para ambas. Alternativa descartada: elevar o feed para o `TenantLayout` (adicionaria consultas em todas as navegações SSR, contrariando a decisão original da F176).
- **Paginação de certificados com `?pagina=` (`50`/página)**: em vez de paginação no cliente (que continuaria transferindo milhares de linhas do Postgres e aumentando o HTML), `listCertificatesPaginatedForAdmin` executa `count` (total e falhas) e `findMany` com `skip`/`take` na mesma transação `withTenant`.

---

## 4. Registros de Decisão (ADRs)

### ADR-686 — `metadataBase` seguro no `RootLayout` via `resolveMetadataBase`
- **Contexto:** links colados em WhatsApp e redes sociais resolviam imagens OpenGraph relativas contra `localhost:3000` quando `metadataBase` não estava definido no `RootLayout`.
- **Decisão:** definir `metadataBase: resolveMetadataBase(process.env.APP_URL)` em `src/app/layout.tsx`, aceitando apenas origens `http:`/`https:` válidas e caindo de volta em `http://localhost:3000` quando ausente ou inválida.
- **Consequências:** cartões de divulgação em produção apontam para a origem pública real sem risco de exceção na renderização por variável de ambiente inválida.

### ADR-687 — Resgate auditado de 2FA por suporte (`/superadmin/governanca` e `auth:reset-2fa`)
- **Contexto:** quem perdia celular e códigos de recuperação ficava bloqueado sem procedimento auditado de suporte (parte da dívida **E68**).
- **Decisão:** introduzir `TWO_FACTOR_RESET_BY_SUPPORT` no enum `IdentityAuditEvent`, expor `resetUserTwoFactorBySupport` sob `superadmin` (`/superadmin/governanca`) e CLI (`npm run auth:reset-2fa` em dry-run por padrão, exigindo `--confirmar` + motivo de 10–500 caracteres), revogar sessões ativas e enviar e-mail informativo. Auto-reset continua proibido na regra pura.
- **Consequências:** suporte recupera contas com rastreabilidade completa; apenas `trustDevice` por 30 dias permanece em aberto em **E68**.

### ADR-688 — Deduplicação do sino via `GET` + store externo e paginação em `/administracao/certificados`
- **Contexto:** dois `<NotificationBell />` disparavam polling duplicado via Server Action `POST` concorrendo com ações reais de inscrição/balcão; `/administracao/certificados` truncava ou carregava acervo grande sem paginação (**E96**).
- **Decisão:** substituir a leitura do sino por `GET /api/t/[tenantSlug]/notificacoes` (`Cache-Control: private, no-store`, `PERMISSIONS.TENANT_READ` em escopos `TENANT`/`EVENT`) coordenado por `notification-bell-store.ts` (`useSyncExternalStore` + cancelamento explícito de stream em erro); paginar `/administracao/certificados` via `?pagina=` em lotes de 50 documentos na mesma transação `withTenant`.
- **Consequências:** metade das leituras do sino eliminada, fila de Server Actions livre para mutações e dívida **E96** quitada.

### ADR-689 — Rotas `POST` pré-hidratação com `Location` relativa e ajustes do painel `?`
- **Contexto:** em 4G lento com JS ligado e bundle em download, cliques nos botões críticos de confirmação (**E76**), credenciamento e inscrição podiam se perder antes da hidratação; no celular o minimizado do `?` sobrepunha a barra inferior e o `Enter` sem acerto local ficava mudo.
- **Decisão:** criar `/api/t/[tenantSlug]/{confirmacoes/item,credenciamento/acao,inscricoes/acao}` com guarda same-origin, redirecionamento `303` usando cabeçalho `Location` relativo (`/t/...` sem depender de `request.url`) e transição progressiva via `useIsInteractive` nos componentes cliente; mover pílula minimizada do `?` para `bottom-20 lg:bottom-4` e interceptar `submit` apenas quando houver item local ou consulta vazia.
- **Consequências:** cliques pré-hidratação produzem efeito real no banco, o único `test.fixme` da suíte E2E passa a ativo e **E76** fica quitada.

---

## 5. Lições aprendidas

| Defeito real encontrado | Sintoma | Causa raiz | Correção |
|---|---|---|---|
| Enum `IdentityAuditEvent` sem migração | Tipo TypeScript aceitava `TWO_FACTOR_RESET_BY_SUPPORT`, mas PostgreSQL recusaria inserção | Enum no Postgres precisa de `ALTER TYPE ... ADD VALUE IF NOT EXISTS` explícito | Migração `20261209010000_f190_two_factor_reset_audit` aplicada via `db:migrate:deploy` + verificação de contrato |
| Botão `receive-item-*` sem CSS no E2E | `COM JS e SEM bundle` em `inline-action-without-js.spec.ts` expirava sem alterar o banco | O `data-testid="receive-item-..."` fica no `<form>` (bloco largura 100% sem CSS); clicar no centro do `<form>` acertava espaço vazio fora do `<button>` | Mirar `.getByTestId('receive-item-...').getByTestId('inline-submit')` preservando o `data-testid` esperado pelos unitários/componentes |
| Redirect `303` apontando para `0.0.0.0:3000` | `POST /api/t/.../inscricoes/acao` gravava `CONFIRMED`, mas Chromium abortava com `net::ERR_ABORTED` e não mostrava confirmação | `NextResponse.redirect(new URL(base, request.url))` lia `request.url` como `http://0.0.0.0:3000` dentro do `next start` no Docker | `redirectSeeOther` passou a emitir `Location` relativo via `new NextResponse(null, { status: 303, headers: { Location } })` após sanitização |
| Setup E2E sem papel em `f190-prontidao-piloto.spec.ts` | Participante recém-criado via `linkUser` via "Seu perfil não tem permissão para se inscrever" | `linkUser` cria apenas vínculo `UserTenantProfile` sem conceder `PARTICIPANT` em role assignment | Adicionar `grantRole({ role: 'PARTICIPANT' })` no fixture do participante |
| 4 falhas em `/credenciamento` na suíte E2E completa (`f102`, `f103`, `f104`) | `waitForLoadState('networkidle')` estourava 60 s apenas em `/credenciamento` após a troca do sino | `STAFF`/`ORGANIZER` recebiam `403` em `/notificacoes` (`REGISTRATION_READ_OWN`) e `loadNotificationFeed` retornava em `!response.ok` sem cancelar `response.body` | Trocar permissão do sino para `TENANT_READ` (`['TENANT', 'EVENT']`) e chamar `await response.body?.cancel()` em erro HTTP |

---

## 6. Evidência de verificação

Comandos executados após os ajustes finais da fase:

```text
npm run db:migrate:deploy      -> 20261209010000_f190_two_factor_reset_audit aplicada · Prisma Client 7.10.1
npm run db:verify              -> Contrato íntegro.
npm run db:verify:isolation    -> 9/9 verificações passaram.
npm run db:partitions          -> OK (424861 linhas mantidas em partições)
npm run auth:reset-2fa -- --email nao-existe@exemplo.test
                               -> [simulação] Nenhuma conta ativa encontrada para nao-existe@exemplo.test.

curl -i -X POST http://localhost:3000/api/t/ufba-demo/inscricoes/acao ...
                               -> HTTP/1.1 303 See Other · location: /login?redirectTo=%2Ft%2Fufba-demo%2Feventos%2Fdemo

npm run lint                   -> 0 erros, 0 warnings
npm run typecheck              -> 0 erros
npm run build                  -> Compiled successfully (rotas /api/t/[tenantSlug]/{notificacoes,confirmacoes/item,credenciamento/acao,inscricoes/acao} listadas)
npm run test:e2e               -> 644 passed (12.4m), 0 failed, 0 skipped
npm test                       -> 6102/6102 aprovados (437 arquivos)
```

---

## 7. Runbook operacional — Resgate de 2FA e comandos da fase

### Resgate de 2FA quando o titular perdeu o celular e os códigos reservas

1. **Confirmar identidade do titular fora da plataforma** (chamado institucional, e-mail corporativo verificado ou presença no balcão do credenciamento). Nunca executar por solicitação anônima ou auto-reset.
2. **Via painel (caminho preferencial):** acessar `/superadmin/governanca` autenticado como `SUPERADMIN`, preencher o e-mail da conta alvo e o motivo detalhado (mínimo 10 caracteres, ex.: *"Titular confirmou identidade na secretaria após perda do aparelho"*) no bloco **"Resgate de segundo fator (2FA)"** e confirmar no diálogo.
3. **Via CLI (quando o suporte estiver sem navegador ou em atendimento de terminal):**
   ```bash
   # 1. Simular primeiro (dry-run — padrão seguro, não grava nada):
   npm run auth:reset-2fa -- --email organizador@instituicao.br --motivo "Perda do celular confirmada pela secretaria" --autor superadmin@plataforma.br

   # 2. Aplicar somente após conferir usuário, status de 2FA e dados do atendimento:
   npm run auth:reset-2fa -- --email organizador@instituicao.br --motivo "Perda do celular confirmada pela secretaria" --autor superadmin@plataforma.br --confirmar
   ```
4. **Efeitos garantidos:** remove os segredos da tabela `two_factor`, zera `twoFactorEnabled`, revoga todas as sessões ativas do usuário (forçando novo login), grava `IdentityAuditLog` com evento `TWO_FACTOR_RESET_BY_SUPPORT` (ator, motivo, origem e IP/user-agent quando disponíveis) e envia notificação por e-mail ao endereço da conta.
5. **Conferência na trilha:** consultar `/superadmin/auditoria` filtrando pelo evento `Segundo fator redefinido pelo suporte` ou via `psql` em `identity_audit_logs`.

### Comandos úteis desta fase

```bash
npm run auth:reset-2fa -- --email <email> --motivo "<texto>" [--autor <email>] [--confirmar]
npx vitest run tests/unit/f190-prontidao-piloto.test.ts tests/componentes/f190-prontidao-piloto.test.tsx tests/integration/f190-prontidao-piloto.test.ts
npx playwright test tests/e2e/f190-prontidao-piloto.spec.ts tests/e2e/inline-action-without-js.spec.ts
```

---

## 8. Dívidas técnicas

- **Quitada — E76:** ações pré-hidratação em confirmações, balcão e inscrição protegidas por rotas `POST` nativas `same-origin` e `test.fixme` convertido em teste ativo passando.
- **Quitada — E96:** `/administracao/certificados` paginado em blocos de 50 registros via `?pagina=`.
- **Atualizada — E68:** metade administrativa (resgate auditado em `/superadmin/governanca`, CLI `auth:reset-2fa` e runbook) entregue; segue em aberto apenas a opção *"confiar neste dispositivo por 30 dias"* (`trustDevice`) no desafio de 2FA.
- **Total consolidado em [`docs/dividas-tecnicas.md`](dividas-tecnicas.md):** **36 itens abertos** (de 38).

---

## 9. Checklist de aceite

- [x] `metadataBase` configurado em `src/app/layout.tsx` via `resolveMetadataBase(process.env.APP_URL)`
- [x] Resgate auditado de 2FA em `/superadmin/governanca` + CLI `npm run auth:reset-2fa` (com `--confirmar`) + runbook operacional + e-mail de aviso + migração `IdentityAuditEvent`
- [x] `NotificationBell` migrado para `GET /api/t/[tenantSlug]/notificacoes` + store único `useSyncExternalStore` compartilhado entre desktop e mobile
- [x] Painel `?` com pílula minimizada em `bottom-20 lg:bottom-4 right-4` no celular e fallback para `/t/<slug>/ajuda?busca=...` no `Enter` sem resultado local
- [x] Paginação real (`?pagina=`, 50/página) em `/t/[tenantSlug]/administracao/certificados`
- [x] Proteção pré-hidratação (`E76`) em confirmação de itens, credenciamento e inscrição em evento/atividade, fechando o último `test.fixme` E2E
- [x] Guias da central atualizados (`conteudo/ajuda/emitir-certificados.md` e `conteudo/ajuda/trocar-de-instituicao-e-conta.md`)
- [x] Bateria completa de verificação verde (`lint`, `typecheck`, `build`, `db:verify`, `db:verify:isolation`, `db:partitions`, `npm test`, `npm run test:e2e`)
