# FASE 151 — Mídia Kit de Patrocínio: Modelo de Dados (RLS), Editor Split-Screen com 3 Layouts, Link Público, Contador de Visualizações e Formulário de Proposta

## 1. Sumário Executivo

Esta fase entrega a fundação completa de **Mídia Kit de Patrocínio** na Koveno: cada evento passa a ter um dossiê comercial interativo montado em um **editor Split-Screen com prévia ao vivo**, **3 templates visuais** (`Corporativo`, `Minimalista` e `Criativo`), **6 blocos estruturados** (Perfil, Métricas & Redes, Demografia, Portfólio & Parceiros, Tabela Comercial e Contato/CTA), **link público exclusivo** com contador de visualizações e **formulário de proposta de patrocínio** integrado.

### Tabela de Entregas

| Camada | Artefato | Responsabilidade |
|---|---|---|
| **Banco / RLS** | `prisma/schema.prisma`, `prisma/migrations/20261201100500_f151_event_media_kits/migration.sql`, `src/lib/db/schema-contract.ts` | Tabelas `event_media_kits` (1 por evento via `UNIQUE(tenantId, eventId)`) e `media_kit_inquiries` sob RLS + FORCE (`65 → 67` tabelas de tenant) |
| **Domínio Puro** | `src/domain/sponsors/media-kit-rules.ts` | Schema tipado dos 6 blocos, 3 layouts (`CORPORATE`/`MINIMAL`/`CREATIVE`), sanitização segura de cores hex e URLs (`http/https` ou `/`), normalização de gráficos demográficos, gerador de URL do WhatsApp e formatação compacta `pt-BR` |
| **Aplicação** | `src/lib/sponsors/media-kit-service.ts` | Carga em transação única do editor (com importação em 1 clique das cotas reais `SponsorTier` e marcas `Sponsor`), `upsertEventMediaKit` auditado, leitura pública com incremento atômico de `viewCount` (ignorando visitas da equipe) e `submitMediaKitInquiry` com IP mascarado (LGPD) |
| **Server Actions** | `src/app/actions/media-kit-actions.ts` | `saveEventMediaKitAction` (guarda `SPONSOR_MANAGE` + `revalidatePath`) e `submitMediaKitInquiryAction` (pública com honeypot anti-spam) |
| **Interface** | `src/components/sponsors/media-kit-preview.tsx`, `media-kit-editor.tsx`, `media-kit-inquiry-form.tsx` | Renderizador compartilhado entre prévia ao vivo e página pública, editor Split-Screen com 6 abas e formulário de proposta |
| **Rotas** | `/t/[tenantSlug]/administracao/eventos/[eventId]/midiakit`, `/t/[tenantSlug]/eventos/[eventSlug]/midiakit`, atalho em `/patrocinadores` | Editor administrativo protegido (`SPONSOR_MANAGE`), vitrine pública responsiva e botão `Mídia Kit` (`btn-midiakit`) no cockpit de patrocinadores |
| **Testes** | `tests/unit/f151-midiakit-patrocinio.test.ts`, `tests/e2e/f151-midiakit-patrocinio.spec.ts` | **5 Vitest** de regras puras + **1 E2E** cobrindo editor Split-Screen, troca de template, publicação, contador de visualizações e envio de proposta |

### Números da Fase

- **Novas tabelas sob RLS + FORCE:** 2 (`event_media_kits` e `media_kit_inquiries`, total `65 → 67`).
- **Migrações:** 1 (`20261201100500_f151_event_media_kits`).
- **ADRs:** 2 (`ADR-550` e `ADR-551`).
- **Testes adicionados:** **5 Vitest** (5139 → **5144** em **338** arquivos) + **1 E2E** (590 → **591** + 1 skip).

---

## 2. O Problema Mais Difícil da Fase

Garantir **fidelidade visual 1:1** entre a prévia em tempo real do editor Split-Screen e a página pública compartilhada com patrocinadores, sem duplicar lógica de layout, sem permitir XSS/SSRF em URLs ou cores livres e mantendo o reaproveitamento real dos dados que a instituição já cadastrou no evento (`SponsorTier`, `Sponsor`, inscritos e carga horária da programação).

A solução adota o componente puro **`<MediaKitPreview />`** como única fonte de renderização para ambos os contextos — no editor ele recebe o estado reativo em memória com `compact={true}` e um indicador de prévia no slot do formulário; na rota pública ele recebe o snapshot salvo do banco e injeta `<MediaKitInquiryForm />` no mesmo `inquirySlot`.

---

## 3. Decisões Técnicas Explicadas

- **JSON estruturado e validado no domínio (`content Json`):** evita proliferar 6+ tabelas satélites para listas pequenas (redes sociais, faixas etárias, cases, entregáveis de pacotes) enquanto mantém schema fortemente tipado e resiliente em `readMediaKitContent`/`parseMediaKitContent` (campos ausentes ou corrompidos caem em defaults seguros).
- **Importação em 1 clique sem acoplamento rígido:** o Mídia Kit pode copiar as cotas reais (`SponsorTier`) e marcas parceiras (`Sponsor`) cadastradas no evento para o editor, permitindo ajustar texto comercial e destaques sem alterar contratos ativos de patrocínio.
- **Contador de visualizações honesto:** na rota pública, visitas autenticadas de membros com permissão `SPONSOR_MANAGE` abrem a prévia mesmo em rascunho (`allowDraft: true`) e **não incrementam** `viewCount` (`recordView: !canManage`).
- **Divisão em 2 fases (F151 → F152):** a fundação de dados, editor Split-Screen, link público e captura de propostas entra completa e testada agora; exportação vetorial em PDF (A4 / Apresentação 16:9 com QR Code), assistente de texto e caixa de entrada de propostas ficam isolados para a **FASE 152**.

---

## 4. ADRs

### ADR-550 — `EventMediaKit` e `MediaKitInquiry` como Tabelas de Tenant sob RLS + FORCE com Conteúdo JSON Estruturado
- **Contexto:** Instituições precisam montar e publicar um Mídia Kit comercial por evento e receber propostas de patrocinadores interessados.
- **Decisão:** Criar `event_media_kits` (único por `(tenantId, eventId)`) com `layout`, cores, capa/avatar, `content` JSON validado em `media-kit-rules.ts`, `isPublished` e `viewCount`, além de `media_kit_inquiries` com IP mascarado (`/24` ou `/48`), ambas sob RLS + FORCE e registradas em `TENANT_SCOPED_TABLES`.
- **Justificativa:** Isola completamente os dados comerciais e leads de patrocínio entre instituições no banco e evita explosão de joins para os 6 blocos editáveis.
- **Consequências:** O contrato `db:verify` e o isolamento `db:verify:isolation` protegem automaticamente ambas as tabelas; evoluções futuras de blocos não exigem novas migrações.

### ADR-551 — Renderizador Único `<MediaKitPreview />` para Editor Split-Screen e Rota Pública
- **Contexto:** Manter dois renderizadores separados para a prévia do editor e para a página pública cria divergência visual a cada ajuste de template.
- **Decisão:** Compartilhar `<MediaKitPreview />` entre `MediaKitEditor` (Client Component, tempo real) e `PublicEventMediaKitPage` (Server Component), com 3 layouts (`CORPORATE`, `MINIMAL`, `CREATIVE`), variáveis CSS escopadas (`--mk-primary`, `--mk-secondary`) e `inquirySlot` injetável.
- **Justificativa:** O que o organizador vê à direita no editor é exatamente o que o patrocinador recebe no link público.
- **Consequências:** Toda sanitização de cor/URL acontece no domínio puro antes de chegar ao renderizador; o mesmo modelo de dados alimentará o gerador de PDF na FASE 152.

---

## 5. Lições Aprendidas

| Sintoma | Causa Raiz | Correção |
|---|---|---|
| `npm run db:verify` reprovou logo após a migração | As novas tabelas `event_media_kits` e `media_kit_inquiries` ainda não estavam declaradas em `src/lib/db/schema-contract.ts` | Adicionadas em `TENANT_SCOPED_TABLES`; `db:verify` e `db:verify:isolation` passaram (`9/9`) |
| `tsc --noEmit` reportou erro em `event.venue` e `tenant.id` | No schema Prisma o modelo `Event` usa `venueName`/`city`/`state` e `TenantContext` expõe `tenantId` (e `loadPrincipal` requer `membershipStatus`) | Composição de `locationLabel` via `[venueName, city, state]`, troca para `tenant.tenantId` e leitura via `getRequestContext()` na página pública |
| `tsc --noEmit` reportou `isMinimal` usado antes da declaração em `media-kit-preview.tsx` | `themeStyle` referenciava `isMinimal` algumas linhas acima da `const isMinimal = layout === 'MINIMAL'` | Movida a declaração de `isCreative`/`isMinimal` para antes de `themeStyle` |

---

## 6. Evidência de Verificação

```text
npm run db:verify            → Contrato íntegro.
npm run db:verify:isolation  → 9/9 verificações passaram.
npm run typecheck            → 0 erros
npm run lint                 → 0 erros (1 aviso pré-existente em .dsh-analysis/forms.mjs)
npx vitest run tests/unit/f151-midiakit-patrocinio.test.ts tests/unit/design-system-guard.test.ts
                             → 2 passed (10/10 tests)
docker compose --profile app up -d --build web
                             → eventflow/web:local Built · next build OK (rotas /midiakit listadas)
npx playwright test tests/e2e/f151-midiakit-patrocinio.spec.ts
                             → 1 passed (4.0s)
```

---

## 7. Comandos Operacionais

```bash
npx prisma migrate deploy
npm run db:verify
npm run db:verify:isolation
npx vitest run tests/unit/f151-midiakit-patrocinio.test.ts
npx playwright test tests/e2e/f151-midiakit-patrocinio.spec.ts
```

---

## 8. Dívidas Técnicas e Pontos de Atenção

- **Dívidas mantidas:** **36 dívidas abertas** (nenhuma nova dívida estrutural criada).
- **Próxima etapa planejada (FASE 152):** exportação em PDF de alta qualidade (A4 retrato e Apresentação 16:9 paisagem com QR Code), botão "Melhorar texto" na bio e caixa de entrada de propostas recebidas (`MediaKitInquiry`) com conversão em 1 clique para `Sponsor`.

---

## 9. Checklist de Aceite

- [x] Tabelas `event_media_kits` e `media_kit_inquiries` criadas sob RLS + FORCE e validadas em `db:verify` e `db:verify:isolation`.
- [x] Domínio puro `src/domain/sponsors/media-kit-rules.ts` sem imports de Prisma/Next e com testes unitários (`5/5`).
- [x] Editor Split-Screen com 6 abas, prévia ao vivo, 3 templates (`Corporativo`, `Minimalista`, `Criativo`), seletor de cores e importação em 1 clique de cotas/parceiros.
- [x] Link público responsivo `/t/[slug]/eventos/[eventSlug]/midiakit` com contador de visualizações e formulário de proposta comercial.
- [x] Verificações estáticas (`typecheck` 0, `lint` 0), build Docker `web` e E2E (`1/1`) verdes.
