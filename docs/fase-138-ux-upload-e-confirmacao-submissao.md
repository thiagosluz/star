# FASE 138 — UX de Upload, Substituição/Remoção de Arquivos e Confirmação de Envio da Submissão

> **Escopo:** Reduzir a carga cognitiva no anexo de PDFs da submissão (dropzone em destaque + botão primário contextual em 2 passos), permitir **Substituir PDF** (nova versão) e **Remover** arquivo errado em rascunho (`removeSubmissionFile`), e eliminar a dissonância ao submeter com `revalidatePath` + rolagem ao topo + banner de confirmação em destaque (`Rascunho` → `Enviada` em tempo real).

---

## 1. Sumário executivo

| Entrega | Arquivo(s) | Resultado |
|---|---|---|
| Regra pura de remoção | [`src/domain/review/submission-rules.ts`](../src/domain/review/submission-rules.ts) | `canRemoveSubmissionFile(status)` libera remoção exclusivamente em `DRAFT` |
| Serviço + Server Action de remoção e revalidação no envio | [`src/lib/review/submission-service.ts`](../src/lib/review/submission-service.ts), [`src/app/actions/review-actions.ts`](../src/app/actions/review-actions.ts) | `removeSubmissionFile` (posse, `DRAFT`, soft-delete, trilha `DELETE` e limpeza pós-commit no bucket), `removeSubmissionFileAction` e `revalidatePath` em `submitSubmissionAction` |
| Uploader com dropzone, substituir e remover | [`src/components/review/submission-uploader.tsx`](../src/components/review/submission-uploader.tsx) | Zona de seleção clicável/arrastável em destaque, botão `Anexar arquivo` acende em primário só após escolher o PDF, e botões `Substituir PDF` + `Remover` |
| Sincronia e confirmação inequívoca de envio | [`src/components/review/submit-submission-button.tsx`](../src/components/review/submit-submission-button.tsx), [`src/app/t/[tenantSlug]/(app)/submissoes/[submissionId]/page.tsx`](../src/app/t/[tenantSlug]/(app)/submissoes/[submissionId]/page.tsx) | Scroll suave ao topo + `router.refresh()`, banner de confirmação no topo (`submission-submitted`) com protocolo e link para `Minhas submissões`, badge semântico `Enviada`, e supressão dos avisos `?rascunho=1`/`?novo=1` fora de `DRAFT` |
| Testes unitários + SSR | [`tests/unit/f138-ux-upload-e-confirmacao-submissao.test.ts`](../tests/unit/f138-ux-upload-e-confirmacao-submissao.test.ts) | 4 novos testes cobrindo `canRemoveSubmissionFile`, dropzone/estado desabilitado inicial, botões de substituição/remoção e SSR |

**Números da fase:** 1 regra de domínio · 1 serviço + 1 Server Action · 3 arquivos de UI atualizados · 1 arquivo de teste novo (+4 testes) · 0 migrações · 2 ADRs (`ADR-533`, `ADR-534`).

---

## 2. O problema mais difícil e decisões técnicas

As capturas reais da tela `/submissoes/[submissionId]` expuseram três atritos diretos na experiência do autor:
1. **Hierarquia invertida no upload:** o botão roxo `Anexar arquivo` dominava visualmente o card mesmo antes de o autor escolher um PDF, enquanto o `<input type="file">` nativo aparecia pequeno e truncado (`Nenhu...escolhido`), induzindo cliques prematuros e erro vermelho.
2. **Sem saída para erro de anexo:** assim que o PDF era anexado, o formulário sumia — impossibilitando substituir (mesmo o backend já suportando `v2`) ou remover um arquivo errado no rascunho.
3. **Dissonância pós-envio:** `submitSubmissionAction` não chamava `revalidatePath`, deixando o rodapé dizendo `"Submissão enviada para avaliação."` enquanto o topo continuava exibindo `"Rascunho · não enviada"`, `"Excluir rascunho"` e o aviso laranja de rascunho pendente.

### Alternativas descartadas
- **Remover o botão `"Anexar arquivo"` e fazer auto-upload imediato ao selecionar:** quebraria o contrato explícito de confirmação em 2 passos dos testes E2E (`peer-review.spec.ts`) e retiraria do autor a chance de conferir se escolheu o PDF cego correto antes de subir. Manter o botão desabilitado/neutro até a seleção e destacá-lo em primário logo depois resolve a hierarquia preservando 100% do contrato.
- **Permitir remoção de arquivo após o envio (`SUBMITTED`/`REVISION_REQUESTED`):** quebraria a auditabilidade dos pareceres que apontam para `v1`. Por isso, `canRemoveSubmissionFile` restringe `Remover` a `DRAFT`, enquanto `Substituir PDF` gera `v2` preservando o histórico.

---

## 3. ADRs

### ADR-533 — Upload em dropzone com 2 passos explícitos, substituição versionada e remoção restrita a `DRAFT`
- **Contexto:** O botão primário roubava foco do seletor nativo e o componente ocultava qualquer ação após o primeiro upload, prendendo autores que anexassem o arquivo errado.
- **Decisão:** Substituir o seletor nativo visível por dropzone clicável/arrastável (mantendo `<input type="file" aria-label=...>` acessível), acender o botão `Anexar arquivo` em `bg-primary` apenas após a seleção, expor `Substituir PDF` enquanto `!disabled` e criar `canRemoveSubmissionFile` + `removeSubmissionFile` + `removeSubmissionFileAction` (exclusivo de `DRAFT`, com guarda de posse, auditoria `DELETE` e limpeza pós-commit no bucket).
- **Consequências:** Fluxo intuitivo de 2 passos, correção de anexos errados sem excluir o rascunho inteiro e preservação integral dos pareceres após o envio.

### ADR-534 — Revalidação imediata, rolagem ao topo e banner de confirmação no envio da submissão
- **Contexto:** `submitSubmissionAction` não revalidava a rota, mantendo o cabeçalho em `Rascunho · não enviada` e os avisos `?rascunho=1`/`?novo=1` visíveis após o envio.
- **Decisão:** Chamar `revalidatePath` em `submitSubmissionAction` para o detalhe e a listagem, acionar `window.scrollTo({ top: 0 })` + `router.refresh()` em `SubmitSubmissionButton`, condicionar os banners de rascunho a `status === 'DRAFT'` e exibir um banner verde de confirmação no topo (`data-testid="submission-submitted"`) com protocolo e link para `Minhas submissões` quando `status === 'SUBMITTED'`.
- **Consequências:** Estado 100% coerente entre topo e rodapé imediatamente após submeter, feedback inequívoco ao autor e preservação do seletor `submission-submitted` nos E2E.

---

## 4. Lições aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| `TS2345` em `submission-service.ts` (`NOT_REMOVABLE` e `recordAudit(tx, ...)`) e `submission-uploader.tsx` (`result.message`) | `SubmissionErrorCode` já usa `NOT_EDITABLE` para estados bloqueados, `recordAudit` recebe `(input, tx)` (com `tx` como segundo argumento) e `ActionState.message` pode ser opcional | Ajustados para `'NOT_EDITABLE'`, `recordAudit({ ... }, tx)` e fallback `result.message ?? 'Arquivo removido do rascunho.'` |
| Risco de quebra de `data-testid="submission-submitted"` ao adicionar `revalidatePath` em `submitSubmissionAction` | Com a revalidação imediata, `editable` vira `false` e `<SubmitSubmissionButton />` desmonta | O banner de confirmação no topo de `/submissoes/[submissionId]` (quando `status === 'SUBMITTED'`) passou a portar `data-testid="submission-submitted"`, garantindo feedback imediato no topo e mantendo 10/10 nos E2E |
| Ao remover ou substituir um PDF em rascunho (`DRAFT`), o novo upload falhava com *"Não foi possível concluir a operação. Tente novamente."* (`Unique constraint failed on submission_files_submissionId_kind_version_key`) | Em `DRAFT`, `requestUpload` mantém `version = 1` (`createsVersion = false`), mas `removeSubmissionFile` fazia soft-delete e `confirmUpload` fazia `create` sem limpar a linha prévia de `version = 1`, colidindo no índice único `(submissionId, kind, version)` | `removeSubmissionFile` passou a fazer exclusão física após gravar a auditoria (mesmo princípio de `deleteSubmission`) e `confirmUpload` limpa eventual linha prévia `(submissionId, kind, version)` quando `status === 'DRAFT'` (preservando versionamento `v1 → v2` após o envio) |

---

## 5. Evidência de verificação

| Comando | Resultado real observado |
|---|---|
| `npm run lint` | 0 erros, 0 warnings |
| `npx tsc --noEmit --noUnusedLocals` | 0 erros |
| `npm test` | **325 arquivos / 5072 testes passando** (`341.29s`; +4 novos em `f138-ux-upload-e-confirmacao-submissao.test.ts`) |
| `npm run db:verify` | `Contrato íntegro.` |
| `npm run db:verify:isolation` | `9/9 verificações passaram.` |
| `npm run db:partitions` | Todas as partições do intervalo já existiam (`277.987` linhas totais) |
| `docker compose --profile app up -d --build web` | `eventflow/web:local` construída (`next build` OK em `66.5s`) e container `eventflow-web` recriado e iniciado |
| `npx playwright test tests/e2e/peer-review.spec.ts tests/e2e/f74-proposta-ciencia.spec.ts --reporter=list` | **10 passed** (`20.8s`) |
| Tamanho de `AGENTS.md` | **62.767 bytes** (`< 64.800` bytes; F120 movida para `docs/fases-historico.md`) |

---

## 6. Comandos operacionais

```bash
npm run lint
npx tsc --noEmit --noUnusedLocals
npm test
npm run db:verify
npm run db:verify:isolation
npm run db:partitions
docker compose --profile app up -d --build web
npx playwright test tests/e2e/peer-review.spec.ts tests/e2e/f74-proposta-ciencia.spec.ts --reporter=list
```

---

## 7. Dívidas técnicas

Nenhuma dívida nova aberta; contagem global mantida em **36 dívidas abertas**.

---

## 8. Checklist de aceite

- [x] `canRemoveSubmissionFile(status)` puro no domínio (exclusivo de `DRAFT`).
- [x] `removeSubmissionFile` + `removeSubmissionFileAction` com guarda de posse, auditoria `DELETE` e limpeza pós-commit.
- [x] `SubmissionUploader` com dropzone clara, botão primário contextual pós-seleção, `Substituir PDF` e `Remover`.
- [x] `submitSubmissionAction` com `revalidatePath` + rolagem ao topo + banner `submission-submitted` no topo + supressão de avisos de rascunho fora de `DRAFT`.
- [x] Testes unitários e SSR da FASE 138 adicionados.
- [x] Bateria completa de verificação e E2E verdes.
