# FASE 198 — Correções da auditoria: o que gravava, apagava ou afirmava errado

## 1. Sumário executivo

A auditoria de 22/12/2026 percorreu as telas e separou os defeitos por urgência. Esta fase corrige os doze
do primeiro pacote: telas que gravavam sem ninguém pedir, texto digitado que se perdia, mensagens falsas e
três pontos de segurança.

| Entrega | Como ficou |
|---|---|
| PDFs de Participantes | Abrir a tela não gera mais o arquivo, não marca crachá como impresso nem grava exportação (`ADR-708`) |
| QR do patrocinador e os dois downloads do painel de exportação | Mesmo defeito, achado durante a fase e corrigido junto |
| Perguntas frequentes e galeria | Remover uma linha remove aquela linha; as outras guardam o que foi digitado (`ADR-709`) |
| Confirmação de e-mail | `/verificacao` só diz "confirmado" quando sabe; o link do cadastro também cai nela (`ADR-710`) |
| Convite de palestrante e de patrocinador | Não devolve o acesso de quem foi suspenso ou removido (`ADR-711`) |
| Arte do certificado | Rota própria com limite próprio; as ações do sistema aceitam 2 MB, e não 25 (`ADR-712`) |
| Endereço malformado | Responde "código inválido" ou 404 em vez de erro 500 |
| Biblioteca de mídia | Arquivo que sumiu responde 404 e a tela mostra "Arquivo indisponível" |
| Quota de armazenamento | A Biblioteca e o painel da plataforma dizem que o envio novo é recusado quando ela acaba |
| Inscrição no evento | Só oferece minicurso com inscrição aberta; os outros aparecem com a situação |
| Caixa de saída | "Registrado, não enviado" quando a entrega está desligada, contado à parte |
| Página recusada | O painel explica: "Você não tem acesso a essa página" (`ADR-713`) |
| Mídia Kit | Avisa quando a data escrita não é mais a do evento e oferece trocá-la |

### Números da fase

| Medida | Antes | Depois |
|---|---|---|
| Arquivos gerados só por abrir Participantes | 2 | **0** |
| Corpo aceito por uma Server Action, com ou sem login | 25 MB | **2 MB** |
| Testes Vitest | 6383 | **6414** |
| Testes E2E | 656 | **662** |
| Migrações | — | **0** |

---

## 2. O problema mais difícil: o convite que readmite

Os aceites de palestrante e de patrocinador gravavam `status = ACTIVE` sem olhar o estado anterior. Recusar
todo mundo que não está ativo parecia a correção, mas fecharia uma porta legítima: a instituição remove
alguém em março e, em agosto, convida a mesma pessoa para palestrar.

O que separa os dois casos é a **ordem dos fatos**. Convite emitido **depois** da remoção é uma decisão nova
da instituição; convite anterior é um link esquecido. A data da remoção já existia (`deletedAt`), e a da
emissão sai de `inviteSentAt` (palestrante) ou da validade, que tem sempre 30 dias (patrocinador). Suspensão
é diferente: é um bloqueio em vigor, e convite nenhum a desfaz.

A segunda metade é o **tipo** do vínculo. Quem foi removido da equipe voltava como `MEMBER`, sem passar pela
quota do plano. Agora volta como participante; a vaga na equipe só vem do convite de equipe.

---

## 3. Decisões técnicas

- **Recusar antes de consumir.** No palestrante, o vínculo era gravado depois do aceite, em outra transação
  que engolia o erro. Agora tudo acontece numa só: a recusa deixa o convite inteiro.
- **A catraca segue o endereço.** Ele chega ao `<Link>` por variável, por função (`exportDownloadPath`) ou por
  variável que guarda o resultado da função. Procurar só `href="/api` deixaria passar os casos indiretos.
- **A situação do minicurso é a da vitrine** (`publicActivityAction`, F182), e não uma conta nova de datas.
- **O kit avisa, não troca.** O período é texto livre ("outubro de 2026"); substituir sozinho apagaria a
  escolha de quem escreveu.
- **Descartado: `prefetch={false}` nos PDFs.** Resolveria a visita, mas o clique ainda passaria pelo roteador
  do Next, que espera uma página.
- **Descartado: subir a arte por URL assinada**, como os outros arquivos. A validação precisa dos bytes (RGB,
  medidas, assinatura), e o caminho sem JavaScript deixaria de existir.

---

## 4. ADRs

### ADR-708 — Arquivo gerado é `<a>`, nunca `<Link>`

- **Contexto:** o Next busca o destino de um `<Link>` visível antes do clique. Os PDFs gravam a impressão do
  crachá e uma exportação de dados pessoais na auditoria.
- **Decisão:** destino em `/api/` usa `<a>`. Um teste percorre o `src/` e reprova `<Link>` e `<AppLink>` que
  apontem para lá, direto, por variável ou por função.
- **Justificativa:** a auditoria só vale se registra o que alguém fez.
- **Consequências:** registros criados antes desta fase por simples visita continuam no banco, sem marca que
  os distinga dos verdadeiros.

### ADR-709 — A linha do formulário tem identidade, não posição

- **Contexto:** com `key={index}` e campo não controlado, remover a primeira pergunta apagava a última.
- **Decisão:** `useKeyedRows` dá uma chave a cada linha. As iniciais derivam da posição, para o servidor e o
  navegador concordarem.
- **Justificativa:** a chave é o que o React usa para saber de quem é o texto digitado.
- **Consequências:** na galeria, o envio em andamento passa a mirar a linha, e não o lugar dela.

### ADR-710 — A tela de confirmação só afirma o que sabe

- **Contexto:** `/verificacao` tratava a ausência de `?error` como sucesso.
- **Decisão:** com sessão, vale o dado da conta; sem sessão, a marca `?confirmado=1` que o link do e-mail
  carrega; sem nenhum dos dois, texto neutro.
- **Justificativa:** quem lê "confirmado" para de procurar o e-mail.
- **Consequências:** a marca pode ser digitada à mão por quem não está conectado. Ela só muda um texto: não
  confirma conta nenhuma.

### ADR-711 — Convite não desfaz suspensão, e só readmite se veio depois da remoção

- **Contexto:** ver a seção 2.
- **Decisão:** `inviteMembershipDecision` decide para os dois aceites, na transação que consome o convite.
- **Justificativa:** suspender e remover são decisões da instituição, e um link antigo não pode vencê-las.
- **Consequências:** vincular por e-mail quem está suspenso também é recusado. O convite de equipe não muda:
  readmitir é o que ele faz.

### ADR-712 — A arte do certificado tem rota e limite próprios

- **Contexto:** o teto de 25 MB valia para todas as ações, e só a arte precisava dele.
- **Decisão:** `POST /api/t/<slug>/certificados/modelos/<id>/arte`, que confere origem, permissão e tamanho
  declarado antes de ler o corpo. O teto geral cai para 2 MB.
- **Justificativa:** o corpo de uma ação é lido antes de o código conferir quem pediu.
- **Consequências:** o mesmo formulário funciona com e sem JavaScript; sem ele, o resultado volta na URL.
  Uma ação nova que receba arquivo é reprovada pelo teste.

### ADR-713 — A recusa leva ao painel e se explica

- **Contexto:** a guarda devolvia a pessoa ao painel em silêncio, e o clique parecia não ter funcionado.
- **Decisão:** o redirecionamento leva `?acesso=negado`, e o painel mostra o motivo.
- **Justificativa:** o texto fala do papel da pessoa, e não do que havia na página.
- **Consequências:** página que declara uma tela-mãe continua voltando para ela, sem aviso.

---

## 5. Lições aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| A catraca dos links acusou o QR do patrocinador e "Exportações recentes", que a auditoria não tinha visto | O endereço vinha de uma variável e de uma função em outro ponto do arquivo | Os dois viraram `<a>`, e a catraca passou a seguir funções |
| "Baixar o arquivo agora" continuava sendo pré-carregado com a catraca verde | O endereço passava por função **e** por variável, e a catraca só seguia uma das duas | Link corrigido; a catraca segue as duas, e reprovou o defeito antes da correção |
| O teto de testes que leem o código-fonte reprovou o arquivo novo | As varreduras nasceram no teste da fase | Foram para `catracas-de-codigo.test.ts`, sem subir o teto |
| O editor de certificado e a aba do Mídia Kit passaram do teto de linhas | O envio e o aviso foram escritos dentro da tela | `use-background-upload.ts` e `media-kit-period-notice.tsx` |
| O catálogo de rotas reprovou a rota da arte | Rota com id na URL precisa recusar o formato no molde da casa | Guarda ajustada e rota registrada em `f76-catalogo-de-ids` |
| Oito E2E esperavam o endereço do painel sem nada depois | A recusa passou a levar a marca | Esperam a marca, o que prova também o motivo |

---

## 6. Evidência de verificação

Saída real, em 22/12/2026. O E2E rodou depois da integração, porque as duas suítes dividem o banco, e contra a
imagem `eventflow/web` construída às 13:50 (o identificador do contêiner foi comparado com o da imagem).

```text
npm run lint                  → exit 0
npm run typecheck             → exit 0
next build (no build da imagem) → ✓ Compiled successfully in 19.4s
npm run db:verify             → Contrato íntegro.
npm run db:verify:isolation   → 9/9 verificações passaram.
npm run db:partitions         → exit 0
vitest --project unit --project componentes → Test Files 328 passed · Tests 4763 passed
vitest --project integration  → Test Files 150 passed · Tests 1651 passed · 345.51s
                                (soma: 478 arquivos, 6414/6414)
npx playwright test           → 662 passed (7.4m)
```

A primeira passada dos unitários teve 1 falha (4762/4763): o teto de testes que leem o código-fonte. Depois
do ajuste e da correção de "Baixar o arquivo agora", os 4763 foram repetidos inteiros, e a imagem,
reconstruída. As três verificações do banco rodaram antes desse ajuste, que não mexeu em banco.

---

## 7. Comandos operacionais

```bash
npx vitest run tests/unit/f198-correcoes-da-auditoria.test.ts tests/unit/catracas-de-codigo.test.ts tests/componentes/linhas-com-identidade.test.tsx
npx vitest run tests/integration/f198-correcoes-da-auditoria.test.ts
npx playwright test tests/e2e/f198-correcoes-da-auditoria.spec.ts
npm run ajuda:capturas -- comunicacao
```

---

## 8. Dívidas técnicas e pontos de atenção

- Nenhuma dívida nova.
- **Datas de impressão antigas:** crachás marcados como impressos por visita à tela seguem marcados. Reemitir
  ou reimprimir atualiza a data.
- **Mensagens antigas da caixa de saída** sem o modo de entrega gravado contam como enviadas.
- Os demais itens da auditoria ficam para os próximos pacotes.

---

## 9. Checklist de aceite

- [x] Abrir Participantes não gera arquivo, impressão nem exportação
- [x] Nenhum `<Link>` para `/api/`, com teste que impede a volta
- [x] Remover pergunta ou imagem remove a linha certa
- [x] `/verificacao` sem afirmação falsa, e o link do cadastro com destino
- [x] Convites não reativam suspenso nem removido
- [x] Limite geral de 2 MB e rota própria para a arte, com e sem JavaScript
- [x] Endereço malformado e miniatura sem arquivo sem erro 500
- [x] Textos da quota, da caixa de saída, da inscrição e do Mídia Kit
- [x] Recusa explicada no painel
- [x] Guias e capturas atualizados
- [x] Bateria da seção 4 do `AGENTS.md` com números reais

**Aguardando APROVADO: AVANÇAR**
