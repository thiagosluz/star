# FASE 156 — Ergonomia de Salvamento, Status Real e Rodapé Fixo no Editor de Mídia Kit

## 1. Sumário Executivo

No editor Split-Screen do Mídia Kit, marcar *"Publicar link público"* alterava visualmente o selo do topo de `Rascunho` para `Publicado` antes mesmo de o usuário salvar no banco, gerando falsa sensação de publicação. Além disso, o botão *"Salvar Mídia Kit"* ficava fixo apenas no topo junto a 5 controles de compartilhamento/exportação, obrigando o organizador a rolar de volta após editar campos no fim das abas e sem nenhum aviso de alterações não salvas.

| Entregável | Arquivo | Status |
|---|---|---|
| Regras puras de estado salvo × rascunho (*dirty state* e publicação pendente) | `src/domain/sponsors/media-kit-editor-rules.ts` | ✅ |
| Topo agrupado por intenção, selo fiel ao banco, rodapé fixo (`sticky bottom-3`), `Descartar`, `Ctrl+S` e `beforeunload` | `src/components/sponsors/media-kit-editor.tsx` | ✅ |
| Suíte unitária da FASE 156 (5 testes) | `tests/unit/f156-midiakit-ux-salvamento.test.ts` | ✅ |
| Suíte E2E Playwright da FASE 156 (1 cenário) | `tests/e2e/f156-midiakit-ux-salvamento.spec.ts` | ✅ |

**Números da fase:** 3 arquivos novos · 1 componente atualizado · 0 migrações · +5 testes Vitest · +1 cenário Playwright E2E · 1 ADR (`ADR-562`).

---

## 2. O Problema Mais Difícil

Eliminar a ambiguidade entre *estado salvo no banco* e *rascunho local em edição*, aproximando o toggle de publicação do botão de salvamento no rodapé fixo do editor sem quebrar os contratos de `data-testid` já testados em `f151-midiakit-patrocinio.spec.ts` e `f152-midiakit-pdf-e-propostas.spec.ts` (`mediakit-publish-toggle`, `mediakit-save`, `mediakit-save-feedback`).

---

## 3. Decisões Técnicas

- **Separação explícita `savedSnapshot` × `draftSnapshot` (`evaluateMediaKitSaveState`):** o selo principal (`mediakit-saved-status`) reflete exclusivamente `savedSnapshot.isPublished`, nunca o estado não salvo. Qualquer divergência acende o selo de atenção (`mediakit-dirty-badge`: *"Alterações não salvas"*, *"Publicação pendente"* ou *"Despublicação pendente"*) e adapta o rótulo do botão principal (*"Salvar alterações"*, *"Salvar e publicar"* ou *"Salvar e despublicar"*).
- **Separação por intenção (Topo vs. Rodapé Fixo):** o topo agrupa status real + métricas + compartilhar/exportar (`Copiar link`, `Abrir página` sinalizando `(rascunho)` quando não publicado, `PDF A4`, `PDF 16:9`); a coluna do editor recebe um rodapé fixo (`sticky bottom-3 z-20`) com o toggle `Publicar link público`, orientação textual, botão `Descartar` e o botão primário de salvamento.
- **Produtividade e segurança:** atalho `Ctrl+S` / `Cmd+S` para salvar de qualquer campo e guarda `beforeunload` ativa apenas enquanto `saveState.isDirty === true`.

---

## 4. ADRs

### ADR-562 — Estado Real Persistido, Detecção de Pendência e Rodapé Fixo no Editor de Mídia Kit

- **Contexto:** Exibir `Publicado` com base no checkbox local violava *Visibility of System Status*; manter o botão de salvar apenas no topo junto às ações de exportação aumentava a carga cognitiva e a distância física (Lei de Fitts) durante a edição das abas 1 a 6.
- **Decisão:** Introduzir `evaluateMediaKitSaveState` em `src/domain/sponsors/media-kit-editor-rules.ts` comparando o último snapshot confirmado pelo servidor (`savedSnapshot`) contra o rascunho atual, mover o par *Publicar link público + Salvar/Descartar* para um rodapé `sticky bottom-3` dentro da coluna do editor e manter o topo dedicado a status real, métricas, compartilhamento e exportação PDF.
- **Justificativa:** Garante que o selo de publicação nunca minta, evidencia visualmente qualquer alteração pendente, elimina a rolagem de retorno ao topo e preserva 100% dos fluxos e `data-testid` das FASES 151 e 152.
- **Consequências:** Toda edição no editor atualiza o estado de pendência em tempo real, pode ser descartada em 1 clique ou salva via `Ctrl+S`, e só altera o selo para `Publicado` após resposta `ok: true` da Server Action.

---

## 5. Lições Aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| Spec E2E inicial retornou 404 em `/patrocinadores/midiakit` | A rota real do editor de Mídia Kit é `/administracao/eventos/[eventId]/midiakit` | Ajustada a URL no spec `f156-midiakit-ux-salvamento.spec.ts` e validado em verde junto com `f151` e `f152` |

---

## 6. Evidência de Verificação

```text
npm run typecheck
  → 0 erros

npm run lint
  → 0 erros (1 warning pré-existente fora do escopo em .dsh-analysis/forms.mjs)

npx vitest run tests/unit/f156-midiakit-ux-salvamento.test.ts tests/unit/design-system-guard.test.ts
  → 10 passed (f156=5, design-system-guard=5)

docker compose --profile app up -d --build web
  → Image eventflow/web:local Built · Container eventflow-web Started

npx playwright test tests/e2e/f151-midiakit-patrocinio.spec.ts tests/e2e/f152-midiakit-pdf-e-propostas.spec.ts
  → 2 passed (f151=4.5s, f152=3.6s)

npx playwright test tests/e2e/f156-midiakit-ux-salvamento.spec.ts
  → 1 passed (3.8s)
```

---

## 7. Comandos Operacionais

```bash
npm run typecheck
npm run lint
npx vitest run tests/unit/f156-midiakit-ux-salvamento.test.ts tests/unit/design-system-guard.test.ts
docker compose --profile app up -d --build web
npx playwright test tests/e2e/f156-midiakit-ux-salvamento.spec.ts tests/e2e/f151-midiakit-patrocinio.spec.ts tests/e2e/f152-midiakit-pdf-e-propostas.spec.ts
```

---

## 8. Dívidas Técnicas

Nenhuma dívida criada nem quitada nesta fase (**36 dívidas abertas** mantidas).

---

## 9. Checklist de Aceite

- [x] Selo `Publicado`/`Rascunho` reflete exclusivamente o estado salvo no servidor.
- [x] Indicador de pendência (`Alterações não salvas`, `Publicação pendente`, `Despublicação pendente`) e rótulo contextual no botão principal.
- [x] Rodapé fixo (`sticky bottom-3`) na coluna do editor com `Publicar link público`, `Descartar`, `Salvar` e atalho `Ctrl+S` + proteção `beforeunload`.
- [x] Barra superior limpa separando status/métricas de compartilhar/exportar PDF.
- [x] Testes unitários (5) e E2E (F156 + F151 + F152) passando após rebuild do container `web`.
- [x] Documentação, `AGENTS.md` (< 64.800 bytes), `README.md` e catraca `f79` atualizados.
