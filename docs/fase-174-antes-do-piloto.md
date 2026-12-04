# FASE 174 — Antes do piloto: storage, worker e índices

## 1. Sumário Executivo

A auditoria pós-F173 deixou três pendências que pesam em produção: o `storage:reconcile`
com exclusão apagaria arquivos reais, o worker tinha imagem de 1,58 GB e o banco tinha
centenas de índices sem leitura. A fase corrige o primeiro, reduz o segundo e mede o terceiro
antes de remover qualquer coisa. Ela também prepara a limpeza das contas de teste e do storage
de desenvolvimento, que **esperam a confirmação humana** e não foram executadas.

### Entregas

| # | Item | O que mudou |
|---|---|---|
| — | `storage:reconcile` | só apaga objeto de **dono conhecido** sem referência (ou cujo dono sumiu); prefixo desconhecido é relatado e nunca apagado; arte do modelo de certificado procurada no bucket certo; catraca dos gravadores (ADR-611) |
| — | Limpeza das contas de teste | `npm run e2e:clean` simulado: 9.930 contas, 0 instituições; **não executado** |
| 21 | Worker | empacotado com esbuild (`npm run build:worker`); imagem **1,58 GB → 303 MB**; o build da imagem prova que o bundle e o `sharp` carregam (ADR-612) |
| 22 | Índices | `npm run db:indexes` (redundantes × sem leitura × regra); 3 índices que repetiam um `UNIQUE` removidos por migração; o resto só com carga real (ADR-613) |

### Números da fase

- **Migrações:** 1 (`20261204120000_f174_indices_redundantes`, só `DROP INDEX`) · **Permissões novas:** 0 · **Dívidas:** 35 (sem mudança)
- **Vitest:** 5568/5568 aprovados/total (380 arquivos), 28 novos (16 + 10 unitários, 2 de integração)
- **Playwright:** 616/617 aprovados/total, 1 skip, contra as imagens novas de web e worker; nenhum teste novo (o worker novo foi exercido pelas suítes de certificado, mídia e comunicação)
- **Imagem do worker:** 1,58 GB → **303 MB** (web: 367 MB, sem mudança)
- **ADRs:** 611 … 613

---

## 2. O Problema Mais Difícil da Fase

**O `storage:reconcile` errava por uma lista, e toda lista está incompleta.** A versão anterior
montava as referências ativas do banco e apagava todo objeto que não estivesse nela. Faltavam a
foto de pessoa (URL em `user.image`), a imagem da página da instituição (URL dentro de um JSON),
o `.svg` gerado ao lado de cada certificado e as miniaturas. Pior: a arte de fundo do modelo de
certificado era **procurada no bucket de mídia**, mas é gravada no **bucket de certificados**.
Com `--confirmar`, todas as artes de modelo teriam sido apagadas.

Completar a lista resolveria o caso de hoje e falharia no próximo gravador novo. A regra foi
invertida: cada objeto é classificado pelo **prefixo do gravador que o escreveu**.

- `referenced`: precisa de referência ativa. O derivado (tamanho menor, miniatura, `.svg`) segue a base.
- `owner`: é da instituição ou da pessoa, e só fica órfão se o dono não existe mais.
- `unknown`: prefixo desconhecido; é relatado e nunca apagado.

Um gravador esquecido produz uma linha no relatório, não uma perda. A catraca
`f174-storage-donos` lista os arquivos que gravam no storage e reprova quem passa a gravar sem
entrar na lista.

---

## 3. Decisões Técnicas

- **Classificar pelo dono, não pela ausência na lista.** O padrão só vale no bucket em que o gravador escreve: a mesma chave em outro bucket é `unknown`.
- **Prefixo desconhecido nunca é apagado**, por mais antigo que seja. O custo é guardar lixo de teste (`prova/f170.txt`, arquivos de inspeção da F36): 2.996 objetos no desenvolvimento.
- **`--prefixo=a,b` na CLI e `prefixes` no serviço.** O teste de integração apaga de verdade, mas só dentro dos próprios prefixos, sem tocar no storage de quem roda a suíte.
- **Worker empacotado, não "node_modules menor".** Podar dependências à mão quebra no primeiro import novo. O bundle leva exatamente o grafo que o worker importa, e a imagem leva só o bundle e o `sharp`.
- **`next` fica fora do bundle.** O único uso é `import('next/cache')` dentro de `try/catch`, para invalidar a página quando quem chama é o web. No worker a importação falha e é ignorada, o que é o comportamento certo. Empacotar o `next` arrastaria o rastreador dele (`@opentelemetry/api`), que nem está instalado.
- **`msgpackr-extract` fica fora.** É o acelerador nativo opcional do BullMQ; sem ele, o `msgpackr` usa JavaScript.
- **O estágio `deps-prod` saiu do Dockerfile:** só o worker o usava.
- **Índices: só o redundante sai sem medição.** Um índice cujas colunas são o começo de outro (mesmo método, mesma condição) é coberto por ele em qualquer carga. "Sem leitura" no banco de desenvolvimento só diz que ninguém fez aquela busca aqui.
- **Índice único nunca é candidato.** Ele impõe a regra (invariante nº 5).

---

## 4. ADRs

### ADR-611 — O storage só apaga o que tem dono conhecido

**Contexto:** a reconciliação apagava tudo o que não estava numa lista de referências. A lista não tinha fotos, páginas, `.svg` nem miniaturas, e procurava a arte de modelo no bucket errado.
**Decisão:** `classifyStorageObject` classifica cada objeto como `referenced`, `owner` ou `unknown` pelo prefixo e pelo bucket do gravador. Só `referenced` sem referência e `owner` sem dono viram órfãos, e só depois da carência. `unknown` vai para `unclassified`.
**Justificativa:** o erro da lista incompleta passa a ser não apagar, em vez de apagar.
**Consequências:** quem grava no storage entra na catraca `GRAVADORES` e ganha classe na regra. Lixo de prefixo desconhecido fica até alguém decidir; a CLI mostra a contagem e exemplos.

### ADR-612 — O worker roda empacotado

**Contexto:** o worker rodava `tsx` sobre `src/` com o `node_modules` de produção inteiro: imagem de 1,58 GB.
**Decisão:** `ops/worker/build.mjs` empacota `src/workers/index.ts` (cliente Prisma incluído) em `dist/worker/index.mjs`, com `sharp`, `next` e `msgpackr-extract` de fora, e copia o `sharp` e as dependências dele ao lado. O estágio `worker` parte do `node:24-alpine` e roda `node --enable-source-maps index.mjs`.
**Justificativa:** a imagem passa a ter o que o processo usa. A prova roda no build: o bundle é executado sem Redis (a falha tem de ser de conexão, não de módulo) e o `sharp` gera um PNG.
**Consequências:** imagem de 303 MB. Erros mostram as linhas do TypeScript (source map). Uma dependência nativa nova precisa entrar em `PACOTES_NATIVOS` e na lista `external`; se faltar, o build da imagem falha.

### ADR-613 — Índice sai por redundância provada; o resto, só com carga real

**Contexto:** a auditoria contou centenas de índices sem leitura no banco de desenvolvimento.
**Decisão:** `npm run db:indexes` classifica cada índice como regra (único, PK ou restrição), redundante (prefixo de outro B-tree com a mesma condição), sem leitura desde o reset ou lido. `--zerar` zera os contadores antes de uma carga. A migração remove só os três redundantes: `@@index` repetindo o `@unique` da mesma coluna em `user.email`, `registrations.badgeToken` e `certificates.validationCode`.
**Justificativa:** redundância vale em qualquer carga; falta de leitura depende de quem usou o banco.
**Consequências:** uma catraca impede `@@index([coluna])` ao lado de `@unique` na mesma coluna. Os índices sem leitura ficam até um relatório de produção (ou do piloto) confirmar.

---

## 5. Lições Aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| A reconciliação apagaria as artes de todos os modelos de certificado | o serviço procurava a referência da arte no bucket de mídia; o gravador escreve no de certificados | bucket certo, e a regra passou a classificar pelo gravador (ADR-611) |
| 17.888 órfãos no desenvolvimento, 4 deles de instituição viva (ufba-demo) | trocar o arquivo de um rascunho de submissão deixa o anterior no bucket | registrado; a limpeza os inclui, e a troca de arquivo passa a ser ponto de atenção (§8) |
| O build do bundle parava em `@opentelemetry/api` | o grafo do worker alcança `next/cache` por uma importação dinâmica | `next` fora do bundle; a importação já era protegida por `try/catch` |
| `docker compose up --build` falhou e o web antigo continuou no ar | `next build` faz typecheck de `prisma/scripts`; o desestruturamento `[{ stats_reset }]` não aceita lista vazia | `banco?.stats_reset`; a falha foi lida na saída do build (armadilha da §4 do AGENTS) |
| `npm run lint` com 202 erros | o ESLint lia o bundle gerado em `dist/` e os rascunhos em `.tmp-f174/` | `dist/**` nos ignorados; rascunhos apagados |
| 137 índices sem leitura mesmo depois de `perf` + E2E completo | tabelas de teste pequenas: o planejador prefere varredura sequencial, e o índice não é lido mesmo quando a busca existe | nenhum índice removido por isso; a decisão fica para o relatório do piloto |
| `e2e:clean -- --confirmar` falhou sem apagar nenhuma conta | ~10 mil contas num `DELETE` só, com a cascata, estouraram o `statement_timeout`; o comando cancelado desfez tudo | exclusão em lotes de 200 (`LOTE_DE_CONTAS`): 9.930 contas apagadas em 97 s |
| E2E noturno do `master` reprovou em "copiar de novo um patrocinador" (`did not find some options`) | `listSponsorCandidates` agrupa por nome e usa o id do primeiro cadastro, mas ordenava só por `name`: com a origem e a cópia de mesmo nome, a ordem física decidia, e no CI a opção carregava o id da CÓPIA | desempate por `createdAt` e `id`; teste de integração que embaralha a ordem física com um `UPDATE` na origem (reprova sem a correção) |
| `prisma migrate dev --create-only` aplicou a migração escrita à mão e criou uma vazia | o comando aplica as pendentes antes de comparar o schema | a vazia foi apagada; `migrate diff` confirmou schema = banco |

---

## 6. Evidência de Verificação

```text
npm test ................. 5567/5567 aprovados (380 arquivos; 4,3 min)
npm run test:e2e ......... 616 aprovados + 1 skip, 0 falhas (617 testes; 12,1 min)
--- depois da correção do E2E noturno (desempate dos candidatos a cópia) ---
npm test ................. 5567/5568 numa rodada: o f120 estourou 30 s sob carga (instabilidade conhecida); isolado, 7/7
npm run test:e2e ......... 616 aprovados + 1 skip, 0 falhas (imagem web de 04/12 11:42)
npm run lint / tsc ....... 0 / 0
npm run build ............ Compiled successfully
npm audit --omit=dev ..... 0 vulnerabilidades
db:verify ................ Contrato íntegro.
db:verify:isolation ...... 9/9 verificações passaram.
db:partitions ............ todas as partições do intervalo já existiam
docker images ............ eventflow/worker 303 MB · eventflow/web 367 MB (ambas de 04/12 09:29)
build da imagem worker ... "bundle do worker carregado por inteiro" (sharp gerou PNG no Alpine)
npm run perf ............. 5 cenários, 0 falhas (50 simultâneos, 600 pedidos)
AGENTS.md ................ 62.636 bytes (teto 64.800)
```

**Auditoria do storage de desenvolvimento (simulação, nada apagado):**

```text
Objetos ...................... 23.035
Referências ativas ........... 15
Na carência (< 24 h) ......... 2.132
Órfãos ....................... 17.888 (160,17 MB)
  submissões 7.855 · certificados 7.536 · mídia 1.871 · artes de modelo 401
  páginas de instituição apagada 111 · fotos de pessoa apagada 2 · miniaturas
Faltando no bucket ........... 0
Fora do inventário ........... 2.996 (relatados, nunca apagados)
```

**Contas de teste (`npm run e2e:clean`, simulação):** 9.930 contas e 0 instituições seriam
apagadas. Ficam `ufba-demo`, `fiocruz-demo` e 65 contas (as 4 do seed, as 16 `@eventflow.test`
e as demais sem marca de teste).

**Índices, depois de `--zerar` → `npm run perf` → E2E completo:**

```text
Antes da migração (sem reset) .. 351 índices (34,56 MB) · 164 garantem regra · 3 redundantes
Depois (reset 12:22, perf + E2E) 348 índices (33,56 MB) · 164 garantem regra · 0 redundantes
Sem leitura desde o reset ...... 137 (12,51 MB); os maiores:
  email_messages (status, createdAt) 3,23 MB · email_messages (tenantId, status, createdAt) 3,03 MB
  attendances (tenantId, eventId, checkedInAt) 1,03 MB · attendances (tenantId, userId, checkedInAt) 0,91 MB
  job_runs (status, startedAt) 0,69 MB
```

---

## 7. Comandos Operacionais

```bash
npm run storage:reconcile                       # simula: o que seria apagado e o que ficou fora
npm run storage:reconcile -- --confirmar        # apaga os órfãos fora da carência
npm run storage:reconcile -- --prefixo=tenants/<id>/   # recorta a um prefixo
npm run e2e:clean                               # simula a limpeza das contas de teste
npm run e2e:clean -- --confirmar                # apaga
npm run build:worker                            # dist/worker (a imagem faz isso sozinha)
npm run db:indexes -- --zerar                   # antes da carga
npm run db:indexes [-- --todos]                 # depois da carga
npx vitest run tests/unit/f174-storage-donos.test.ts tests/unit/f174-worker-e-indices.test.ts tests/integration/f174-storage-reconcile.test.ts
```

---

## 8. Dívidas Técnicas e Pontos de Atenção

- **Limpezas executadas com a confirmação do humano (04/12):** 9.930 contas de teste apagadas; o storage perdeu 18.005 objetos órfãos às 10:04 pela execução de `npm run storage:reconcile -- --confirmar` feita pelo humano, no terminal dele (o conjunto é exatamente o da regra: nada referenciado, de dono vivo ou desconhecido; a origem foi confirmada na FASE 175), e mais 135 pela execução da sessão. **Os buckets têm versionamento:** o espaço só é liberado quando as versões antigas expiram; até lá, tudo é recuperável.
- **Trocar o arquivo de um rascunho deixa o anterior no bucket.** A reconciliação o recolhe depois da carência; apagar na troca seria mais limpo.
- **Índices sem leitura:** 137 (12,51 MB) depois de `perf` + E2E. Com tabelas pequenas o PostgreSQL prefere varrer a tabela a usar o índice, então "sem leitura" aqui diz pouco sobre produção. Só saem com relatório de produção ou do piloto.
- **Lixo fora do inventário** (2.996 objetos de prefixos de teste) fica até alguém decidir.
- **Dependência nativa nova no worker** precisa entrar em `PACOTES_NATIVOS`; o build da imagem falha se faltar.
- **Fora da fase:** itens 31 e 32 (FASE 175) e a decisão do item 30 (escopo até o piloto).

---

## 9. Checklist de Aceite

- [x] `storage:reconcile` não apaga foto de pessoa, página de instituição, `.svg` com PDF vivo nem arte de modelo (unit + integração com exclusão real)
- [x] Prefixo desconhecido relatado e nunca apagado; catraca dos gravadores
- [x] `e2e:clean` simulado e números relatados; execução aguardando confirmação
- [x] Worker empacotado; imagem abaixo de 500 MB (303 MB); certificados, e-mails e rotinas pelo worker novo no E2E
- [x] Relatório de índices sob carga; só os redundantes removidos, por migração
- [x] Bateria completa e E2E contra as imagens novas
