# FASE 153 — Pesquisa de Satisfação Pós-Evento (Parte 1): Modelo de Dados (RLS), Construtor de Perguntas, Resposta do Participante, Recompensa em XP e Integração com Certificados

## 1. Sumário Executivo

Esta fase entrega a fundação do módulo pós-evento de **Pesquisa de Satisfação** na Koveno, integrado ao grupo **Resultado** da gestão do evento:
1. **Tabelas `event_surveys` e `event_survey_responses`** sob RLS + FORCE (`67 → 69` tabelas de tenant), com 1 pesquisa por evento e unicidade por participante (`UNIQUE(surveyId, userId)`);
2. **Domínio puro** com modelo pronto pós-evento, cálculo de **NPS (-100..+100)**, zonas de qualidade, média em estrelas, taxa de resposta (`null !== 0`) e regra pura de política com certificados (`OPTIONAL`, `SOFT_PROMPT` padrão recomendado, `REQUIRED_FOR_DOWNLOAD`);
3. **Construtor administrativo** (`/administracao/eventos/[eventId]/pesquisa`), **formulário mobile-first do participante** (`/eventos/[eventSlug]/pesquisa`) com crédito idempotente de XP em falha-aberta e **integração em `/certificados`**.

### Tabela de Entregas

| Camada | Artefato | Responsabilidade |
|---|---|---|
| **Banco / RLS** | `prisma/schema.prisma`, `prisma/migrations/20261201145000_f153_event_surveys/migration.sql`, `src/lib/db/schema-contract.ts` | `event_surveys` e `event_survey_responses` sob RLS + FORCE (`67 → 69` tabelas de tenant) |
| **Domínio Puro** | `src/domain/surveys/survey-rules.ts` | Estados (`DRAFT`/`OPEN`/`CLOSED`), políticas de certificado (`OPTIONAL`/`SOFT_PROMPT`/`REQUIRED_FOR_DOWNLOAD`), template de 4 perguntas pós-evento, cálculo de NPS/zonas/média e `evaluateCertificateSurveyGate` |
| **Serviço & Actions** | `src/lib/surveys/survey-service.ts`, `src/app/actions/survey-actions.ts` | Carga do painel em 1 transação, salvamento auditado (`EVENT_UPDATE`), validação de inscrição do participante, registro idempotente de resposta + crédito opcional de XP via `awardForEvent` (falha-aberta) e consulta de portões para `/certificados` |
| **Interface & Rotas** | `src/components/surveys/survey-builder.tsx`, `survey-response-form.tsx`, `/administracao/eventos/[eventId]/pesquisa`, `/eventos/[eventSlug]/pesquisa`, `/certificados/page.tsx`, `event-areas.ts` | Cartão **Pesquisa de satisfação** em **Resultado**, construtor com KPIs de NPS, formulário rápido com escala 0–10 e estrelas 1–5 e banner/trava configurável em `/certificados` |
| **Testes** | `tests/unit/f153-pesquisa-satisfacao.test.ts`, `tests/e2e/f153-pesquisa-satisfacao.spec.ts` | **5 Vitest** de regras puras + **1 E2E** provando construtor, convite em `/certificados`, resposta NPS 10 + 5 estrelas, crédito real de `+50 XP` e painel com NPS `+100` |

### Números da Fase

- **Novas tabelas sob RLS + FORCE:** 2 (`event_surveys` e `event_survey_responses`, total `67 → 69`).
- **Migrações:** 1 (`20261201145000_f153_event_surveys`).
- **ADRs:** 3 (`ADR-555`, `ADR-556` e `ADR-557`).
- **Testes adicionados:** **5 Vitest** (5149 → **5154** em **340** arquivos) + **1 E2E** (592 → **593** + 1 skip).

---

## 2. O Problema Mais Difícil da Fase

Equilibrar **taxa de resposta alta** com **honestidade do feedback e respeito ao direito ao certificado**. Travar o download do certificado por padrão cria viés ("voto apressado") e desgaste de suporte, enquanto esconder a pesquisa num link solto gera baixa adesão.

A arquitetura resolve isso adotando **`SOFT_PROMPT` como padrão recomendado** (convite de 1 clique em `/certificados` + incentivo opcional em XP pela gamificação), ao mesmo tempo em que oferece `OPTIONAL` e `REQUIRED_FOR_DOWNLOAD` como escolhas explícitas do organizador — sempre preservando a emissão e a validação pública do certificado por QR Code (`/validar/[code]`).

---

## 3. Decisões Técnicas Explicadas

- **Unicidade e anonimato compatíveis:** `event_survey_responses` guarda `userId` sob `UNIQUE(surveyId, userId)` exclusivamente para impedir votos duplicados e destravar o portão de certificado; quando `anonymousResponses = true` (padrão), a camada analítica (F154) e as exportações nunca expõem identidade do respondente.
- **Recompensa em XP em falha-aberta (Invariante nº 8):** `submitEventSurveyResponse` dispara `awardForEvent` com `source: 'BONUS'` e `idempotencyKey: survey:<tenantId>:<surveyId>:<userId>` após o commit da resposta; qualquer falha na gamificação é logada e nunca impede o registro do feedback.
- **Envio controlado no construtor:** `SurveyBuilder` usa `onSubmit` + `FormData` derivado do estado React vivo + `router.refresh()`, evitando o `form.reset()` automático do React 19.

---

## 4. ADRs

### ADR-555 — `EventSurvey` e `EventSurveyResponse` sob RLS + FORCE com Perguntas Estruturadas em JSONB
- **Contexto:** Eventos precisam coletar NPS, avaliação geral, critérios personalizáveis e comentários abertos pós-evento sem vazar dados entre instituições.
- **Decisão:** Criar `event_surveys` (única por `(tenantId, eventId)`) e `event_survey_responses` (única por `(surveyId, userId)`), ambas sob RLS + FORCE e registradas em `TENANT_SCOPED_TABLES`.
- **Justificativa:** Mantém integridade relacional forte para métricas obrigatórias (`npsScore`, `overallRating`, `highlightsText`, `improvementsText`) e flexibilidade total nas perguntas extras (`questions`/`answers` JSONB).
- **Consequências:** Proteção multi-tenant verificada automaticamente em `db:verify` e `db:verify:isolation`.

### ADR-556 — Política Configurável de Certificado com `SOFT_PROMPT` como Padrão Recomendado
- **Contexto:** Havia dúvida entre travar a liberação do certificado até a resposta ou deixar opcional.
- **Decisão:** Adotar `certificateGate: 'OPTIONAL' | 'SOFT_PROMPT' | 'REQUIRED_FOR_DOWNLOAD'` (padrão `SOFT_PROMPT`) avaliado pela função pura `evaluateCertificateSurveyGate`, mantendo emissão e validação por QR Code sempre desbloqueadas.
- **Justificativa:** Captura o pico de atenção na página de certificados sem induzir avaliações apressadas nem gerar bloqueios indesejados, respeitando a autonomia da organização.
- **Consequências:** Participantes veem convite contextual com `+XP` em `/certificados`, e o bloqueio de download só entra quando explicitamente ativado.

### ADR-557 — Crédito de XP Pós-Pesquisa via `awardForEvent` Idempotente em Falha-Aberta
- **Contexto:** Recompensar o feedback pós-evento aumenta a adesão orgânica sem coerção.
- **Decisão:** Creditar `survey.xpReward` (`0..500`, padrão `50`) usando `awardForEvent` (`source: 'BONUS'`, `idempotencyKey: survey:<tenant>:<survey>:<user>`) fora da transação crítica da resposta.
- **Justificativa:** Reaproveita o livro-razão idempotente de gamificação e respeita o invariante de que recompensas nunca derrubam o fluxo principal.
- **Consequências:** Zero risco de crédito duplicado ou falha na gravação da resposta.

---

## 5. Lições Aprendidas

| Sintoma | Causa Raiz | Correção |
|---|---|---|
| Migração falhou com `relation "users" does not exist` | A tabela de usuários do Better Auth no PostgreSQL chama-se `"user"`, não `"users"` | Corrigida a FK para `REFERENCES "user"("id")` e marcada como `rolled-back` antes de reaplicar com sucesso |
| E2E não encontrou `survey-submit-success` após envio | `revalidatePath` na Server Action re-renderizou imediatamente o Server Component `/pesquisa` com `alreadyResponded = true` | Exibição clara de agradecimento + `(+N XP creditados)` também no estado `survey-already-responded` e verificação real de `xp_transactions` no E2E |

---

## 6. Evidência de Verificação

```text
npm run db:verify            → Contrato íntegro.
npm run db:verify:isolation  → 9/9 verificações passaram.
npm run typecheck            → 0 erros
npm run lint                 → 0 erros (1 aviso pré-existente em .dsh-analysis/forms.mjs)
npx vitest run tests/unit/f153-pesquisa-satisfacao.test.ts tests/unit/design-system-guard.test.ts tests/unit/f72-cartao-esconde-o-que-a-tela-recusa.test.ts
                             → 3 passed (15/15 tests)
docker compose --profile app up -d --build web
                             → eventflow/web:local Built · next build OK (rotas /pesquisa listadas)
npx playwright test tests/e2e/f153-pesquisa-satisfacao.spec.ts
                             → 1 passed (3.6s)
```

---

## 7. Comandos Operacionais

```bash
npx prisma migrate deploy
npm run db:verify
npm run db:verify:isolation
npx vitest run tests/unit/f153-pesquisa-satisfacao.test.ts
npx playwright test tests/e2e/f153-pesquisa-satisfacao.spec.ts
```

---

## 8. Dívidas Técnicas e Pontos de Atenção

- **Dívidas mantidas:** **36 dívidas abertas** (nenhuma nova dívida criada).
- **Próxima fase planejada (FASE 154):** painel analítico completo com gráficos SVG SSR (velocímetro/barra de NPS, distribuição 1–5 estrelas, médias por critério, curva diária de adesão), análise qualitativa de respostas abertas (filtro Promotores/Neutros/Detratores, temas recorrentes e síntese executiva) e exportação CSV + Relatório Executivo PDF.

---

## 9. Checklist de Aceite

- [x] Tabelas `event_surveys` e `event_survey_responses` sob RLS + FORCE validadas em `db:verify` e `db:verify:isolation`.
- [x] Domínio puro `src/domain/surveys/survey-rules.ts` com 5 testes unitários passando.
- [x] Cartão **Pesquisa de satisfação** adicionado em **Resultado** na raiz do evento.
- [x] Construtor administrativo, formulário mobile-first do participante, crédito idempotente de XP e integração em `/certificados` (`OPTIONAL` / `SOFT_PROMPT` / `REQUIRED_FOR_DOWNLOAD`).
- [x] Verificações estáticas, build Docker `web` e E2E (`1/1`) verdes.
