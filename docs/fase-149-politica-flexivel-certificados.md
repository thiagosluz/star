# FASE 149 — Política Flexível de Presença e Gráfico "Prévia de Contemplados"

> **Status:** Concluída e verificada · **ADR:** ADR-548 · **Migrações:** 0 (persiste em `Event.settings.certificatePolicy`)

---

## 1. Sumário Executivo

| Entrega | Arquivo(s) | O que entrega |
|---|---|---|
| **Domínio da política flexível** | [`src/domain/certificates/certificate-policy-rules.ts`](../src/domain/certificates/certificate-policy-rules.ts) | Novos campos `mode` (`FREQUENCY` \| `ALL_REGISTERED`), `requireCheckOut` (`true` \| `false`), `aggregateBy` (`ACTIVITY` \| `EVENT`) e `defaultWorkloadMinutes` (`15..6000` min), com retrocompatibilidade total para eventos já gravados |
| **Agregação e carga horária** | [`src/domain/certificates/attendance-aggregate.ts`](../src/domain/certificates/attendance-aggregate.ts), [`src/domain/certificates/certificate-rules.ts`](../src/domain/certificates/certificate-rules.ts) | `requireCheckOut: false` credita a carga declarada no check-in sem saída; `aggregateBy: 'EVENT'` soma todas as atividades contra a carga total declarada; `mode: 'ALL_REGISTERED'` contempla inscritos confirmados usando `defaultWorkloadMinutes` sem afetar papéis específicos (`SPEAKER`, `AUTHOR`, `REVIEWER`) |
| **Projeção visual do funil** | [`src/domain/certificates/certificate-preview-rules.ts`](../src/domain/certificates/certificate-preview-rules.ts) | `computeContemplatedPreviewSummary` (Total de inscritos · Com presença · Contemplados pela regra ativa) com percentuais `null` quando não há inscritos (nunca `0 %` inventado) e alturas proporcionais seguras |
| **Serviço e Server Action** | [`src/lib/certificates/certificate-service.ts`](../src/lib/certificates/certificate-service.ts), [`src/app/actions/certificate-actions.ts`](../src/app/actions/certificate-actions.ts) | `loadEventFacts` mantém a régua de **6 chamadas Prisma** (catraca F85 intacta), devolve `contemplatedPreview` e `policy`, e `requestEventCertificates` sincroniza o escopo com inscritos confirmados no modo `ALL_REGISTERED` |
| **Interface progressiva e gráfico** | [`src/components/certificates/certificate-policy-panel.tsx`](../src/components/certificates/certificate-policy-panel.tsx), [`src/components/certificates/contemplated-preview-chart.tsx`](../src/components/certificates/contemplated-preview-chart.tsx), [`src/app/t/[tenantSlug]/(app)/administracao/eventos/[eventId]/certificados/page.tsx`](../src/app/t/[tenantSlug]/(app)/administracao/eventos/[eventId]/certificados/page.tsx) | Seletor de modo com revelação progressiva (`Por frequência mínima` × `Todos os inscritos confirmados`), escolhas reais para `Check-out` e `Soma da presença`, e gráfico SSR de 3 barras **Prévia de contemplados** com tokens semânticos do Design System |
| **Testes** | [`tests/unit/f149-politica-flexivel-e-grafico.test.ts`](../tests/unit/f149-politica-flexivel-e-grafico.test.ts), [`tests/e2e/f149-politica-certificados-e-grafico.spec.ts`](../tests/e2e/f149-politica-certificados-e-grafico.spec.ts) | **12 testes unitários** + **1 cenário E2E** completo (além da atualização de contrato em F86) |

### Números da fase

- **Arquivos criados:** 3 (`contemplated-preview-chart.tsx`, `f149-politica-flexivel-e-grafico.test.ts`, `f149-politica-certificados-e-grafico.spec.ts`)
- **Arquivos modificados:** 9
- **Migrações Prisma:** 0
- **Testes novos:** +12 Vitest (total **5133**, 336 arquivos) + 1 E2E (total **589** + 1 skip)

---

## 2. O Problema Mais Difícil

Evoluir a política de presença (`CertificatePolicy`) sem:
1. quebrar a régua de **6 chamadas Prisma** na projeção em lote (`loadEventFacts`, presa pela catraca `f85-simulacao-da-emissao.test.ts`);
2. divergir entre simulação (`previewEventCertificates`) e emissão real (`requestEventCertificates`);
3. sobrecarregar a tela de configuração com controles irrelevantes quando o organizador escolhe emitir para todos os inscritos.

A solução reaproveitou a consulta `tx.registration.findMany` já existente em `loadEventFacts` (apenas acrescentando `status` e `user.name` ao `select`), mantendo exatamente 6 chamadas Prisma e alimentando simultaneamente o modo `ALL_REGISTERED` e o gráfico de 3 barras.

---

## 3. Decisões Técnicas (ADR-548)

### ADR-548 — Política Flexível de Presença com Revelação Progressiva e Funil Visual SSR

- **Contexto:** Na FASE 86, `requireCheckOut` era travado em `true` e `aggregateBy` em `'ACTIVITY'`, e não existia modo para eventos que emitem certificado a todos os inscritos confirmados (como palestras abertas ou encontros sem controle de saída). Além disso, o organizador ajustava a porcentagem sem visualizar o funil completo (`Total de inscritos → Com presença → Contemplados`).
- **Decisão:**
  1. Expandir `CertificatePolicy` em `Event.settings.certificatePolicy` (sem migração) com `mode: 'FREQUENCY' | 'ALL_REGISTERED'`, `requireCheckOut: boolean`, `aggregateBy: 'ACTIVITY' | 'EVENT'` e `defaultWorkloadMinutes: number` (`15..6000` min), preservando os valores padrão da FASE 86 quando omitidos.
  2. Aplicar revelação progressiva no `CertificatePolicyPanel`: ao escolher `Todos os inscritos confirmados`, ocultar os 4 controles de frequência e exibir apenas `Carga horária padrão (horas)`; manter fallback seguro no servidor quando campos ocultos não são enviados.
  3. Renderizar `<ContemplatedPreviewChart />` em SSR dentro de `EventCertificatesIssueSection`, reutilizando o retorno de `previewEventCertificates` (zero consultas extras) e usando exclusivamente tokens semânticos do Design System (`bg-muted-foreground/45`, `bg-warning`, `bg-brand`).
- **Alternativas descartadas:**
  - *Permitir `minRatio = 0` para emitir a todos:* descartado porque mascara a intenção real e ainda deixaria de fora inscritos sem linha em `attendances`.
  - *Biblioteca externa de gráficos no cliente:* descartado para evitar peso no bundle e manter funcionamento SSR/No-JS instantâneo.
- **Consequências:** Organizadores controlam com clareza eventos com ou sem check-out, soma por atividade ou no evento inteiro, e emissão geral para inscritos confirmados, vendo o impacto imediato no gráfico de 3 barras antes de disparar o lote. A emissão em lote dedicada para equipe e papéis acadêmicos sem check-in segue planejada para a **FASE 150**.

---

## 4. Lições Aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| `tsc` reportou `Property 'mode' does not exist` em `CertificatePolicyPanel` | `CertificateActionState['values']` declarava apenas `minRatioPercent` e `minMinutes` | Expandida a tipagem de `values` em `src/app/actions/certificate-actions.ts` para todos os novos campos preservados pós-erro |
| 5 asserções em `f86-politica-de-presenca.test.ts` falharam após a evolução | O teste antigo comparava o objeto exato sem `mode`/`defaultWorkloadMinutes` e exigia recusa de `requireCheckOut: false` | Atualizadas as 5 asserções de contrato na F86 para refletir a evolução deliberada do ADR-548, mantendo a recusa de `aggregateBy: 'ROW'` (E92) |

---

## 5. Evidência de Verificação

```text
npm run typecheck
→ 0 erros

npm run lint
→ 0 erros (1 warning pré-existente em .dsh-analysis/forms.mjs)

npx vitest run tests/unit/f149-politica-flexivel-e-grafico.test.ts tests/unit/f86-politica-de-presenca.test.ts tests/unit/f85-simulacao-da-emissao.test.ts tests/unit/design-system-guard.test.ts
→ Test Files  4 passed (4)
→ Tests       64 passed (64)

docker compose --profile app up -d --build web
→ Compiled successfully in 15.6s · Image eventflow/web:local Built · Container eventflow-web Started

npx playwright test tests/e2e/f149-politica-certificados-e-grafico.spec.ts tests/e2e/f86-politica-de-presenca.spec.ts
→ 3 passed (14.3s)
```

---

## 6. Comandos Operacionais

```bash
npm run typecheck
npm run lint
npx vitest run tests/unit/f149-politica-flexivel-e-grafico.test.ts tests/unit/f86-politica-de-presenca.test.ts tests/unit/f85-simulacao-da-emissao.test.ts tests/unit/design-system-guard.test.ts
docker compose --profile app up -d --build web
npx playwright test tests/e2e/f149-politica-certificados-e-grafico.spec.ts tests/e2e/f86-politica-de-presenca.spec.ts
```

---

## 7. Dívidas Técnicas e Pontos de Atenção

- Nenhuma dívida nova aberta (**36 dívidas abertas** mantidas).
- A emissão em lote dedicada para **Equipe e Papéis Acadêmicos** (Organização/Monitores, Palestrantes, Avaliadores, Autores) sem exigência de check-in e com carga horária configurável por papel foi separada na **FASE 150**.

---

## 8. Checklist de Aceite

- [x] Modo `Por frequência mínima` vs `Todos os inscritos confirmados` com carga horária padrão configurável
- [x] `Check-out` configurável (`Obrigatório` × `Apenas check-in`)
- [x] `Soma da presença` configurável (`Por atividade` × `Total no evento`)
- [x] Gráfico SSR de 3 barras **Prévia de contemplados** (Total de inscritos · Com presença · Pela regra ativa) com tokens semânticos
- [x] Projeção em lote mantida em 6 chamadas Prisma (`f85` verde) e sincronizada com emissão em lote
- [x] `typecheck`, `lint`, Vitest (`64/64`), build Docker e Playwright E2E (`3/3`) verdes
