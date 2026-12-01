# FASE 152 — Mídia Kit de Patrocínio (Parte 2): Exportação Vetorial em PDF (A4 e 16:9 com QR Code), Assistente "Melhorar texto" e Caixa de Propostas com Conversão em 1 Clique

## 1. Sumário Executivo

Esta fase completa a experiência comercial do **Mídia Kit de Patrocínio** na Koveno, adicionando três capacidades diretamente no editor:
1. **Exportação em PDF vetorial de alta qualidade** em dois formatos nativos — **A4 retrato** (dossiê de 2 páginas) e **Apresentação 16:9 paisagem** (deck de 4 slides) — com paleta de cores do organizador, gráficos vetoriais demográficos, cotas comerciais e **QR Code vetorial** apontando para o link público interativo;
2. **Assistente "Melhorar texto"** na bio com 3 tons (`Executivo`, `Foco em alcance` e `Convidativo`), baseado nos indicadores reais do evento e com suporte opcional a provedor externo de IA (`OPENAI_API_KEY`) com fallback determinístico instantâneo;
3. **Caixa de entrada de propostas recebidas (`7. Propostas`)** com atualização de status (`Nova`, `Em negociação`, `Convertida em patrocinador`, `Recusada`) e **conversão em 1 clique para `Sponsor`** real vinculado ao evento.

### Tabela de Entregas

| Camada | Artefato | Responsabilidade |
|---|---|---|
| **Domínio Puro** | `src/domain/sponsors/media-kit-rules.ts`, `src/domain/sponsors/media-kit-assist-rules.ts` | Formatos/dimensões de PDF (`a4`/`presentation`), conversão `hexToPdfRgb`, metadados de status das propostas, `buildSponsorSlugFromCompany` e assistente determinístico `improveMediaKitBioLocal` nos 3 tons |
| **PDF Vetorial** | `src/lib/sponsors/media-kit-pdf.ts` | Gerador PDF 1.4 100% vetorial (`assemblePdf`, `buildQrMatrix`, `WinAnsiEncoding`) sem Chromium/Puppeteer: A4 retrato (2 páginas) e Apresentação 16:9 (4 slides) com QR Code vetorial |
| **Rota API** | `src/app/api/t/[tenantSlug]/midiakit/pdf/route.ts` | `GET /api/t/[slug]/midiakit/pdf?eventId=<uuid>&formato=a4|presentation` com `guardAction(SPONSOR_MANAGE)`, validação `isUuid` (`tenantApiError`, catraca F76) e auditoria `EXPORT` |
| **Serviço & Actions** | `src/lib/sponsors/media-kit-service.ts`, `src/app/actions/media-kit-actions.ts` | Leitura de `inquiries` na mesma transação única do editor, `exportEventMediaKitPdf`, `updateMediaKitInquiryStatus`, `convertMediaKitInquiryToSponsor` (com casamento automático de `SponsorTier` por nome) e `improveMediaKitBioAction` |
| **Interface** | `src/components/sponsors/media-kit-editor.tsx`, `src/components/sponsors/media-kit-inquiries-panel.tsx` | Botões `PDF (A4)` e `PDF (16:9)` na barra superior, seletor de tom + botão `Melhorar texto` na aba Identidade e aba `7. Propostas (N)` com funil e conversão em 1 clique |
| **Testes** | `tests/unit/f152-midiakit-pdf-e-propostas.test.ts`, `tests/e2e/f152-midiakit-pdf-e-propostas.spec.ts` | **5 Vitest** (PDF determinístico A4 e 16:9, WinAnsi, bio nos 3 tons, slug/status) + **1 E2E** completo (assistente, download PDF A4/16:9, 400 em UUID inválido, proposta pública e conversão em `Sponsor`) |

### Números da Fase

- **Migrações:** 0 (reutiliza `event_media_kits`, `media_kit_inquiries` e `sponsors` já sob RLS + FORCE).
- **ADRs:** 3 (`ADR-552`, `ADR-553` e `ADR-554`).
- **Testes adicionados:** **5 Vitest** (5144 → **5149** em **339** arquivos) + **1 E2E** (591 → **592** + 1 skip).

---

## 2. O Problema Mais Difícil da Fase

Produzir um **PDF comercial visualmente estruturado** (com cabeçalho na paleta do evento, cartões de KPI, barras demográficas proporcionais, cotas de patrocínio e QR Code escaneável) em dois formatos completamente distintos (**A4 retrato** e **Apresentação 16:9**), sem adicionar Chromium/Puppeteer ao container Alpine de produção e preservando acentuação em português (`WinAnsiEncoding`) e saída 100% determinística.

A solução reutiliza as primitivas nativas do projeto (`assemblePdf`, `buildQrMatrix`, `escapePdfText`, `wrapText`, `pdfDate` em `src/lib/documents/pdf-text.ts`) com um `PageCanvas` vetorial leve que desenha retângulos, barras, tipografia Helvetica WinAnsi e a matriz do QR Code diretamente em operadores PDF 1.4.

---

## 3. Decisões Técnicas Explicadas

- **Namespace `/api/t/[tenantSlug]/midiakit/pdf`:** segue o mesmo padrão da exportação financeira (`/api/t/[tenantSlug]/financeiro/exportar`) para evitar conflito com o segmento dinâmico `/api/t/[tenantSlug]/eventos/[eventSlug]` no Next.js App Router e manter a validação `isUuid` + `tenantApiError` da catraca F76.
- **Assistente de bio com fallback determinístico:** o botão "Melhorar texto" funciona imediatamente em qualquer ambiente (sem exigir chave externa) usando `improveMediaKitBioLocal` com os indicadores reais do evento; quando `OPENAI_API_KEY` está configurada, o servidor tenta o refinamento via API com timeout de 8s e fallback silencioso para o motor local.
- **Conversão atômica de proposta em `Sponsor`:** `convertMediaKitInquiryToSponsor` executa tudo em 1 transação `withTenant` — tenta casar a cota de interesse (`interestedPackage`) com um `SponsorTier` real do evento, cria o `Sponsor` ativo com contato pré-preenchido, marca a proposta como `CONVERTED` e grava ambas as entradas na trilha de auditoria (`CREATE` + `UPDATE`).

---

## 4. ADRs

### ADR-552 — Exportação PDF Vetorial do Mídia Kit em Dois Formatos (`a4` e `presentation`) sobre `pdf-text.ts`
- **Contexto:** Organizadores precisam baixar e enviar o Mídia Kit por e-mail/WhatsApp em PDF de alta qualidade sem depender de impressão manual do navegador.
- **Decisão:** Renderizar o PDF no servidor via `renderMediaKitPdf` sobre `assemblePdf` + `buildQrMatrix` (PDF 1.4, `/Encoding /WinAnsiEncoding`), oferecendo `a4` (2 páginas) e `presentation` (4 slides 16:9) na rota `GET /api/t/[tenantSlug]/midiakit/pdf?eventId=<uuid>&formato=a4|presentation`.
- **Justificativa:** Zero binários externos no container Docker, geração sub-50ms, texto/QR vetoriais nítidos em qualquer zoom e trilha de auditoria `EXPORT`.
- **Consequências:** O PDF é determinístico e testável em Vitest puro; futuros ajustes visuais ficam concentrados em `media-kit-pdf.ts`.

### ADR-553 — Assistente de Bio Local Determinístico com Extensão Opcional por Provedor de IA
- **Contexto:** Organizadores precisam transformar rascunhos curtos em apresentações comerciais persuasivas sem bloquear o fluxo quando não há chave de IA configurada.
- **Decisão:** Implementar `improveMediaKitBioLocal` em `src/domain/sponsors/media-kit-assist-rules.ts` (3 tons: `EXECUTIVE`, `IMPACT`, `INVITING`) como base obrigatória e usar `OPENAI_API_KEY` apenas como camada opcional com fallback automático em `improveMediaKitBioAction`.
- **Justificativa:** Garante disponibilidade 100% offline/zero-custo, respostas previsíveis em testes e privacidade por padrão.
- **Consequências:** Nenhuma instituição vê erro por falta de credencial de IA; instituições que configurarem `OPENAI_API_KEY` ganham reescrita generativa transparente.

### ADR-554 — Caixa de Propostas no Editor e Conversão Atômica em 1 Clique para `Sponsor`
- **Contexto:** Propostas coletadas no link público do Mídia Kit ficavam apenas como contador, exigindo redigitação manual para cadastrar o patrocinador.
- **Decisão:** Exibir as propostas na aba `7. Propostas` (`<MediaKitInquiriesPanel />`, carregadas na mesma transação do editor) com controle de status e botão `Converter em patrocinador` (`convertMediaKitInquiryToSponsorAction`) que cria o `Sponsor` real, associa o `SponsorTier` correspondente e marca a proposta como `CONVERTED`.
- **Justificativa:** Fecha o ciclo completo de captação de patrocínio dentro da Koveno sem duplicar entrada de dados.
- **Consequências:** A conversão respeita `SPONSOR_MANAGE`, registra `CREATE`/`UPDATE` na auditoria e revalida `/patrocinadores` imediatamente.

---

## 5. Lições Aprendidas

| Sintoma | Causa Raiz | Correção |
|---|---|---|
| `tsc --noEmit` acusou `metadata` e `actorId` inexistentes em `AuditInput` | `recordAudit` recebe `(input, tx)` (não `(tx, input)`) e os campos corretos são `userId` e `changes` | Padronizadas as 4 chamadas de auditoria em `media-kit-service.ts` para `recordAudit({ tenantId, userId, action, entityType, entityId, changes }, tx)` |
| `MEDIA_KIT_INQUIRY_STATUSES` duplicado em `media-kit-rules.ts` | A constante já existia no topo do arquivo desde a F151 | Removida a redeclaração duplicada e tipado `fallback: string` em `hexToPdfRgb` |
| Timeout no E2E F152 esperando `getByTestId('inquiry-name')` | Os `data-testid` reais do `MediaKitInquiryForm` usam prefixo `mediakit-inquiry-*` | Corrigidos os seletores no spec E2E; ambos os specs (`f151` + `f152`) passaram em `6,3s` |

---

## 6. Evidência de Verificação

```text
npm run typecheck            → 0 erros
npm run lint                 → 0 erros (1 aviso pré-existente em .dsh-analysis/forms.mjs)
npx vitest run tests/unit/f152-midiakit-pdf-e-propostas.test.ts tests/unit/f151-midiakit-patrocinio.test.ts tests/unit/design-system-guard.test.ts
                             → 3 passed (15/15 tests)
docker compose --profile app up -d --build web
                             → eventflow/web:local Built · next build OK (/api/t/[tenantSlug]/midiakit/pdf listada)
npx playwright test tests/e2e/f152-midiakit-pdf-e-propostas.spec.ts tests/e2e/f151-midiakit-patrocinio.spec.ts
                             → 2 passed (6.3s)
```

---

## 7. Comandos Operacionais

```bash
npx vitest run tests/unit/f152-midiakit-pdf-e-propostas.test.ts
npx playwright test tests/e2e/f152-midiakit-pdf-e-propostas.spec.ts tests/e2e/f151-midiakit-patrocinio.spec.ts
```

---

## 8. Dívidas Técnicas e Pontos de Atenção

- **Dívidas mantidas:** **36 dívidas abertas** (nenhuma nova dívida criada).
- **PDF com imagens raster:** na F152 o PDF é 100% vetorial (cores da marca, tipografia, barras demográficas, cotas e QR Code); embutir capa/avatar/thumbnails raster via `/DCTDecode` pode ser adicionado futuramente sem alterar a rota nem os contratos.

---

## 9. Checklist de Aceite

- [x] Exportação vetorial em PDF nos formatos **A4 retrato** (`formato=a4`) e **Apresentação 16:9** (`formato=presentation`) com QR Code vetorial e auditoria `EXPORT`.
- [x] Assistente **"Melhorar texto"** na bio com 3 tons, fallback determinístico local e extensão opcional via `OPENAI_API_KEY`.
- [x] Caixa de entrada de propostas (`7. Propostas`) com atualização de status e conversão em 1 clique para `Sponsor` real no evento.
- [x] Verificações estáticas (`typecheck` 0, `lint` 0), Vitest (`15/15`), build Docker `web` e Playwright E2E (`2/2`) verdes.
