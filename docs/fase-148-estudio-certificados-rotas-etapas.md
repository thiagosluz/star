# FASE 148 — Estúdio de Certificados em Rotas Dedicadas e Fluxo em 2 Etapas

## 1. Sumário Executivo

Esta fase reorganiza a arquitetura de informação e reduz a carga cognitiva da gestão de modelos de certificado (tanto no nível do evento quanto no padrão da instituição), separando **galeria**, **criação em 2 etapas** e **estúdio visual dedicado**, com a **Arte de fundo** já destravada logo após a barra `Adicionar bloco` e o botão **`Atualizar prévia`** dentro do cabeçalho do **Palco ao vivo**.

### Entregas

| Área | Entrega | Arquivo |
|---|---|---|
| Domínio | Helpers puros de rotas canônicas (`buildTemplateGalleryHref`, `buildTemplateCreateHref`, `buildTemplateEditHref`) e redirecionamento legado (`resolveLegacyTemplateQueryRedirect`) | `src/domain/certificates/certificate-studio-rules.ts` |
| Aplicação | Server Action `createCertificateTemplateFromPresetAction` (Etapa 1: grava o modelo a partir do preset + formato escolhido, preserva `values` em erro e redireciona para `/[templateId]/editar?salvo=1`) + revalidação/redirect em `save`/`upload`/`clear`/`clone` | `src/app/actions/certificate-actions.ts` |
| Galeria | Nova hierarquia (**1. Modelos deste evento** → **2. Começar de um modelo pronto** → **3. Herdados da instituição** compacto quando vazio), plural natural (`pluralPt`), botão **`Abrir estúdio`** e compatibilidade `?modelo=`/`?novo=` via `redirect` | `src/components/admin/certificate-templates-screen.tsx`, `src/app/t/[tenantSlug]/(app)/administracao/eventos/[eventId]/certificados/modelos/page.tsx`, `src/app/t/[tenantSlug]/(app)/administracao/certificados/modelos/page.tsx` |
| Etapa 1 (`/novo`) | Componente `<CertificateTemplateCreateStep />` com indicador 2 etapas, miniatura do preset e apenas 3 campos (`Nome do modelo`, `Para quem é este certificado?`, `Formato da folha`) + rotas dedicadas de evento e instituição | `src/components/admin/certificate-template-create-step.tsx`, `.../eventos/[eventId]/certificados/modelos/novo/page.tsx`, `.../certificados/modelos/novo/page.tsx` |
| Etapa 2 (`/[templateId]/editar`) | Rotas dedicadas com `requireUuidParam` + 404 uniforme; `BackgroundAssetPanel` sem jargão *"bucket"* posicionado logo abaixo da barra `Adicionar bloco` via `<form>` irmão HTML5 (`form="..."`); `Atualizar prévia` no cabeçalho do **Palco ao vivo**; botão único de salvar no topo | `src/components/admin/certificate-template-editor.tsx`, `src/components/admin/certificate-template/background-asset-panel.tsx`, `src/components/admin/certificate-template/template-workbench.tsx`, `.../eventos/[eventId]/certificados/modelos/[templateId]/editar/page.tsx`, `.../certificados/modelos/[templateId]/editar/page.tsx` |
| Testes | 4 unitários (`f148-certificados-rotas-etapas.test.ts`) + 1 E2E (`f148-estudio-certificados-etapas.spec.ts`) + atualização de `f131` | `tests/unit/f148-certificados-rotas-etapas.test.ts`, `tests/e2e/f148-estudio-certificados-etapas.spec.ts`, `tests/e2e/f131-estudio-certificados-canva.spec.ts` |

### Números da fase

- **Arquivos criados:** 7 (`certificate-template-create-step.tsx`, 4 `page.tsx` dedicadas, `f148-certificados-rotas-etapas.test.ts`, `f148-estudio-certificados-etapas.spec.ts`)
- **Arquivos alterados:** 8 (`certificate-studio-rules.ts`, `certificate-actions.ts`, `certificate-templates-screen.tsx`, `certificate-template-editor.tsx`, `background-asset-panel.tsx`, `template-workbench.tsx`, 2 `page.tsx` de galeria)
- **Migrações:** 0
- **Testes novos:** **4 Vitest** (`5117 → 5121`, 335 arquivos) + **1 E2E** (`587 → 588` + 1 skip)
- **ADRs:** `ADR-547`
- **Dívidas técnicas:** 36 abertas (sem alteração)

---

## 2. O Problema Mais Difícil da Fase

Mover o painel **Arte de fundo** para ficar **entre** a barra `Adicionar bloco` e o `Palco ao vivo` — que vivem dentro do `<form id="template-form">` principal — **sem aninhar `<form>` em HTML** (o que quebra a submissão nativa e a acessibilidade) e preservando o envio `multipart/form-data` sem JavaScript. A solução foi manter dois `<form>` irmãos ocultos (`id="template-background-upload-form"` e `id="template-background-clear-form"`) fora do `<form id="template-form">` e associar o `<input type="file">` e os botões `Aplicar arte` / `Remover arte` via atributo padrão HTML5 `form="..."`. O mesmo padrão levou **`Atualizar prévia`** para o cabeçalho do **Palco ao vivo** com `form="template-form" formAction={previewFormAction}`.

---

## 3. Decisões Técnicas

- **Separação em 2 etapas (`/novo` → `/[templateId]/editar`):** o bloqueio anterior da arte de fundo (*"Salve o modelo primeiro: ... caminho no bucket ..."*) existia apenas porque o rascunho não tinha `id` no banco. Coletar só identidade e formato na Etapa 1 e já gravar o modelo a partir do preset faz com que o estúdio abra **sempre** com `templateId` real e arte de fundo liberada.
- **Redirecionamento de compatibilidade na galeria:** links antigos `?modelo=<uuid>` e `?novo=<preset>` continuam funcionando via `redirect` na galeria, enquanto filtros inválidos (`template-filter-notice`) e modelos fora de escopo (`template-scope-notice`) mantêm o comportamento auditado das fases F76 e F86.
- **Respeito estrito às catracas F120 e Design System:** `certificate-template-editor.tsx` permaneceu abaixo do teto de linhas e profundidade JSX da catraca AST (`f120` 7/7) e todos os novos controles usam exclusivamente tokens semânticos (`design-system-guard` 5/5).

---

## 4. ADRs

### ADR-547 — Estúdio de certificados em rotas dedicadas (`/novo`, `/[templateId]/editar`) e fluxo em 2 etapas

- **Contexto:** A tela única `/certificados/modelos` empilhava galeria, herdados vazios, 5 presets e editor completo na mesma página. Clicar em `Editar modelo` (`?modelo=...`) mantinha o scroll no topo; a `Arte de fundo` ficava bloqueada no rodapé; e `Atualizar prévia` ficava escondido abaixo da tabela avançada.
- **Decisão:**
  1. Reordenar a galeria para **Modelos do alvo → Começar de um modelo pronto → Herdados da instituição** (compacto quando vazio).
  2. Extrair criação (`/novo?preset=...`, Etapa 1 com 3 campos) e edição (`/[templateId]/editar`, Etapa 2 com estúdio completo) para rotas dedicadas em evento e instituição, mantendo redirects de compatibilidade para `?modelo=`/`?novo=`.
  3. Posicionar **Arte de fundo** logo abaixo da barra `Adicionar bloco` (via `<form>` irmãos HTML5) e **`Atualizar prévia`** no cabeçalho do **Palco ao vivo**, com botão único de salvar no topo.
- **Consequências:**
  - Elimina a sensação de clique sem efeito na edição, remove o bloqueio de arte de fundo no fluxo padrão de criação e coloca cada controle no contexto visual onde é usado.
  - Exigiu atualizar `f131-estudio-certificados-canva.spec.ts` para concluir a Etapa 1 antes de interagir com o estúdio.

---

## 5. Lições Aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| `tsc` rejeitou `values` em `CertificateTemplateActionState` e `.map()` em `CERTIFICATE_PAGE_FORMATS` | `ActionGuardState` base não declara `values` e `CERTIFICATE_PAGE_FORMATS` é um `Record`, não array | Estendido `CertificateTemplateActionState` com `{ values?: Record<string, string> }` e iterado via `Object.keys(CERTIFICATE_PAGE_FORMATS)` |
| `f131-estudio-certificados-canva.spec.ts` aguardava `studio-toolbar` direto em `?novo=classico-institucional` | Com a F148, `?novo=` redireciona para a Etapa 1 (`/novo?preset=...`) | Atualizado o teste `f131` para submeter a Etapa 1 (`template-create-step-submit`) antes de operar o estúdio |

---

## 6. Evidência de Verificação

```text
npm run typecheck
→ exit 0 (0 erros)

npm run lint
→ exit 0 (0 erros no projeto; 1 warning pré-existente em .dsh-analysis/forms.mjs)

npx vitest run tests/unit/f148-certificados-rotas-etapas.test.ts tests/unit/f120-modularizacao-srp-client-components.test.ts tests/unit/f134-estudio-ux-canva-completo.test.ts tests/unit/design-system-guard.test.ts
→ Test Files  4 passed (4)
→ Tests       20 passed (20)

docker compose --profile app up -d --build web
→ Image eventflow/web:local Built · Container eventflow-web Started

npx playwright test tests/e2e/f148-estudio-certificados-etapas.spec.ts tests/e2e/f131-estudio-certificados-canva.spec.ts
→ 2 passed (19.3s)
```

---

## 7. Comandos Operacionais

```bash
npm run typecheck
npm run lint
npx vitest run tests/unit/f148-certificados-rotas-etapas.test.ts tests/unit/f120-modularizacao-srp-client-components.test.ts tests/unit/f134-estudio-ux-canva-completo.test.ts tests/unit/f79-fases-no-arquivo-certo.test.ts tests/unit/design-system-guard.test.ts
docker compose --profile app up -d --build web
npx playwright test tests/e2e/f148-estudio-certificados-etapas.spec.ts tests/e2e/f131-estudio-certificados-canva.spec.ts
```

---

## 8. Dívidas Técnicas e Pontos de Atenção

- Sem novas dívidas declaradas (mantidas 36 abertas). As suítes legadas `certificate-template.spec.ts` e `f86-corpo-do-certificado.spec.ts` que navegam via `?novo=`/`?modelo=` continuam suportadas pelos redirects de compatibilidade, mas os fluxos que criam a partir de preset passam agora pela Etapa 1 (`/novo`).

---

## 9. Checklist de Aceite

- [x] Galeria reordenada: Modelos do alvo → Começar de um modelo pronto → Herdados da instituição (compacto quando vazio)
- [x] Rotas dedicadas `/novo` (Etapa 1 com 3 campos) e `/[templateId]/editar` (Etapa 2 com estúdio) em evento e instituição
- [x] Arte de fundo destravada na Etapa 2, sem jargão técnico, posicionada logo abaixo da barra `Adicionar bloco`
- [x] `Atualizar prévia` movido para o cabeçalho do `Palco ao vivo` e botão de salvar único no topo
- [x] Testes unitários (4/4), catracas (`f120` 7/7, `f134` 4/4, `design-system-guard` 5/5) e E2E (`f148` + `f131` 2/2) passando
- [x] Documentação atualizada (`docs/fase-148-estudio-certificados-rotas-etapas.md`, `README.md`, `AGENTS.md`, `docs/fases-historico.md`)
