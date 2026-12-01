# FASE 154 — Pesquisa de Satisfação Pós-Evento (Parte 2): Painel Analítico com Gráficos, Análise de Feedbacks (Temas & Síntese), CSV Anonimizado e Relatório Executivo em PDF

## 1. Sumário Executivo

Esta fase completa o módulo pós-evento de **Pesquisa de Satisfação** entregando o cockpit analítico na aba **Resultados e análises** (`/administracao/eventos/[eventId]/pesquisa?aba=resultados`), com:
1. **Gráficos vetoriais** (100% sobre tokens semânticos do design system): barra segmentada de **NPS** (Promotores × Neutros × Detratores), **histograma de 1 a 5 estrelas**, **média por critério avaliado** (`RATING_5`), distribuição de múltipla escolha e **curva diária de adesão**;
2. **Análise qualitativa das respostas abertas:** extração determinística de **temas recorrentes** em português (*Onde acertamos* × *Oportunidades de melhoria*), **síntese executiva automática** e lista filtrável por perfil de NPS (`Todos`, `Promotores`, `Neutros`, `Detratores`) + busca por palavra-chave, respeitando estritamente o anonimato;
3. **Exportações auditadas (`EXPORT`):** **CSV UTF-8 BOM** (omitindo colunas de nome e e-mail quando `anonymousResponses = true` e neutralizando fórmulas contra CSV Injection) e **Relatório Executivo Pós-Evento em PDF** vetorial A4 pronto para diretoria e patrocinadores.

### Tabela de Entregas

| Camada | Artefato | Responsabilidade |
|---|---|---|
| **Domínio Puro** | `src/domain/surveys/survey-analytics-rules.ts` | `computeSurveyAnalytics`, `extractTopThemes` (stopwords `pt-BR`), `buildExecutiveSurveySummary` e `buildSurveyResponsesCsv` (UTF-8 BOM, proteção contra CSV Injection e anonimização estrita) |
| **Relatório PDF** | `src/lib/surveys/survey-report-pdf.ts` | Gerador PDF 1.4 vetorial A4 (`assemblePdf`, `WinAnsiEncoding`) com KPIs, síntese executiva, barra de NPS, histograma de estrelas, médias por critério, temas recorrentes e amostra de feedbacks |
| **Serviços & API** | `src/lib/surveys/survey-service.ts`, `/api/t/[tenantSlug]/pesquisa/exportar/route.ts`, `/api/t/[tenantSlug]/pesquisa/relatorio-pdf/route.ts` | Carga analítica em 1 transação (só consulta `user` quando `anonymousResponses === false`), exportação CSV e PDF com `guardAction(EVENT_UPDATE)`, `isUuid` (`tenantApiError`, F76) e auditoria `EXPORT` |
| **Interface** | `src/components/surveys/survey-analytics-panel.tsx`, `/administracao/eventos/[eventId]/pesquisa/page.tsx` | Abas por URL (`?aba=configurar` × `?aba=resultados`), gráficos vetoriais sem cor crua, filtros de segmento/busca e botões de download CSV e PDF |
| **Testes** | `tests/unit/f154-pesquisa-analise-e-relatorio.test.ts`, `tests/e2e/f154-pesquisa-analise-e-relatorio.spec.ts` | **5 Vitest** (agregação, temas/síntese, anonimato CSV, CSV Injection, PDF determinístico) + **1 E2E** completo (painel, filtro de detratores, CSV anônimo, PDF `%PDF-1.4` e guarda 400) |

### Números da Fase

- **Migrações:** 0 (reutiliza `event_surveys` e `event_survey_responses` da F153).
- **ADRs:** 3 (`ADR-558`, `ADR-559` e `ADR-560`).
- **Testes adicionados:** **5 Vitest** (5154 → **5159** em **341** arquivos) + **1 E2E** (593 → **594** + 1 skip).

---

## 2. O Problema Mais Difícil da Fase

Garantir **anonimato real de ponta a ponta** sem sacrificar a profundidade da análise qualitativa: quando a organização marca `anonymousResponses = true` (padrão), o serviço **sequer projeta `user.name`/`user.email` na query Prisma**, o painel rotula apenas `Participante anônimo #N`, o CSV **omite as colunas de identificação** e o PDF nunca imprime dados pessoais — ao mesmo tempo em que entrega NPS, médias por critério, temas recorrentes e síntese executiva acionável.

---

## 3. Decisões Técnicas Explicadas

- **Extrator de temas e síntese determinísticos no domínio puro:** `extractTopThemes` e `buildExecutiveSurveySummary` operam sem chamadas externas, com custo zero, latência sub-1ms e total reprodutibilidade em testes.
- **Namespace `/api/t/[tenantSlug]/pesquisa/*`:** evita conflito de rota dinâmica com `/api/t/[tenantSlug]/eventos/[eventSlug]` no Next.js e adota `isUuid` + `tenantApiError` (F76).
- **Abas por URL mantendo `configurar` como padrão:** preserva 100% dos seletores e fluxos da F153 enquanto torna `?aba=resultados` acessível em 1 clique e compartilhável por link direto.

---

## 4. ADRs

### ADR-558 — Agregação Analítica, Extração de Temas em Português e Síntese Executiva no Domínio Puro
- **Contexto:** Organizadores precisam enxergar rapidamente "onde acertaram e onde erraram" sem ler dezenas de linhas manualmente ou depender de serviços externos.
- **Decisão:** Centralizar histograma 1–5 estrelas, médias por critério, série diária, extração de temas recorrentes (`PT_STOPWORDS`) e síntese executiva em `src/domain/surveys/survey-analytics-rules.ts`.
- **Justificativa:** Permite reaproveitar exatamente os mesmos números na UI, no CSV e no Relatório Executivo PDF, com cobertura unitária determinística.
- **Consequências:** Zero divergência entre o que aparece na tela e o que sai no relatório PDF.

### ADR-559 — Exportação CSV UTF-8 BOM com Anonimização Estrita e Proteção contra CSV Injection
- **Contexto:** Equipes acadêmicas costumam abrir resultados no Excel para prestação de contas.
- **Decisão:** Expor `GET /api/t/[tenantSlug]/pesquisa/exportar?eventId=<uuid>` com `buildSurveyResponsesCsv` (separador `;`, BOM UTF-8, neutralização de células iniciadas por `= + - @`, omissão de nome/e-mail quando `anonymousResponses = true` e auditoria `EXPORT`).
- **Justificativa:** Abre corretamente acentuação em Excel pt-BR, protege contra fórmulas maliciosas em comentários abertos e honra o anonimato prometido ao participante.
- **Consequências:** Toda exportação fica registrada na trilha de auditoria do tenant.

### ADR-560 — Relatório Executivo Pós-Evento em PDF Vetorial A4 sobre `pdf-text.ts`
- **Contexto:** Diretorias, coordenações e patrocinadores pedem um resumo executivo consolidado após o término do evento.
- **Decisão:** Renderizar `GET /api/t/[tenantSlug]/pesquisa/relatorio-pdf?eventId=<uuid>` via `renderSurveyReportPdf` (PDF 1.4 `WinAnsiEncoding` sem Chromium/Puppeteer), incluindo KPIs, síntese, barra de NPS, histograma de estrelas, médias por critério, temas e amostra de feedbacks.
- **Justificativa:** Mantém a imagem Docker enxuta, geração instantânea e saída 100% vetorial.
- **Consequências:** PDF determinístico testado em Vitest e validado contra o container real no Playwright.

---

## 5. Lições Aprendidas

| Sintoma | Causa Raiz | Correção |
|---|---|---|
| Nenhuma regressão ou falha de compilação/lint/design-system encontrada nesta fase | Aplicação prévia das regras de tokens semânticos (`design-system-guard`), `isUuid` + `tenantApiError` (F76) e `recordAudit(input, tx)` já consolidadas nas fases anteriores | Suíte unitária (`15/15`), build Docker e E2E (`2/2`) passaram verdes na primeira execução |

---

## 6. Evidência de Verificação

```text
npm run typecheck            → 0 erros
npm run lint                 → 0 erros (1 aviso pré-existente em .dsh-analysis/forms.mjs)
npx vitest run tests/unit/f154-pesquisa-analise-e-relatorio.test.ts tests/unit/f153-pesquisa-satisfacao.test.ts tests/unit/design-system-guard.test.ts
                             → 3 passed (15/15 tests)
docker compose --profile app up -d --build web
                             → eventflow/web:local Built · next build OK (/api/t/[tenantSlug]/pesquisa/* listadas)
npx playwright test tests/e2e/f154-pesquisa-analise-e-relatorio.spec.ts tests/e2e/f153-pesquisa-satisfacao.spec.ts
                             → 2 passed (11.8s)
```

---

## 7. Comandos Operacionais

```bash
npx vitest run tests/unit/f154-pesquisa-analise-e-relatorio.test.ts
npx playwright test tests/e2e/f154-pesquisa-analise-e-relatorio.spec.ts tests/e2e/f153-pesquisa-satisfacao.spec.ts
```

---

## 8. Dívidas Técnicas e Pontos de Atenção

- **Dívidas mantidas:** **36 dívidas abertas** (nenhuma nova dívida criada).
- **Ponto de atenção:** a extração de temas recorrentes usa tokenização léxica determinística em português (ideal para 10–500 respostas sem custo externo); eventos com milhares de respostas abertas podem opcionalmente plugar sumarização por LLM no futuro usando o mesmo padrão da F152.

---

## 9. Checklist de Aceite

- [x] Painel analítico (`?aba=resultados`) com barra segmentada de NPS, histograma 1–5 estrelas, médias por critério e curva diária de adesão.
- [x] Extrator de temas recorrentes (*Onde acertamos* × *Oportunidades de melhoria*), síntese executiva e filtro por perfil de NPS + busca.
- [x] Exportação CSV anonimizada com proteção contra CSV Injection e trilha `EXPORT`.
- [x] Relatório Executivo Pós-Evento em PDF vetorial A4 com trilha `EXPORT` e validação `isUuid` (400).
- [x] Verificações estáticas (`typecheck` 0, `lint` 0), Vitest (`15/15`), build Docker `web` e E2E (`2/2`) verdes.
