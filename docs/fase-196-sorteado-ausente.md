# FASE 196 — O sorteado não está presente

## 1. Sumário executivo

No sorteio presencial, check-in prova que a pessoa **veio**, não que ela continua na sala quando o nome
sai. Até aqui, se o sorteado não estivesse presente, a organização dependia de ter pedido suplentes
antes, e o sistema não registrava nada; sem suplente, era preciso preparar outra rodada e digitar o
prêmio de novo, com o público esperando. A fase resolve isso com um clique, sem refazer o sorteio.

| Entrega | Como ficou |
|---|---|
| **Não está presente** | Botão ao lado de quem está com o prêmio. O próximo suplente assume na hora (`ADR-700`) |
| **Sortear outra pessoa** | Sem suplente, uma rodada nova com o mesmo prêmio e patrocinador, pedindo só a confirmação (`ADR-701`) |
| **Apareceu** | Desfaz a ausência enquanto o prêmio não foi entregue a outra pessoa nem sorteado de novo |
| Telão | O nome troca sozinho, sem rodar a roleta de novo; o ausente continua na parede, riscado (`ADR-703`) |
| Página do evento, página do sorteio e auditoria | Mostram "ausente" e "assumiu o prêmio"; a ordem sorteada e o hash não mudam |
| Recompensas | A carta e o progresso de missão acompanham o prêmio (`ADR-702`) |
| Outros sorteios do evento | O ausente volta a concorrer; quem assumiu passa a contar como ganhador |
| Suplentes | O formulário começa com **2** (era 0); quando falta gente só para a reserva, o aviso diz que os prêmios saem |

### Números da fase

| Medida | Antes | Depois |
|---|---|---|
| Passos com suplente | anunciar de memória, sem registro | **1 clique** |
| Passos sem suplente | abrir "Preparar outra rodada", redigitar o prêmio, preparar, sortear, confirmar | **3 cliques** (ausente, sortear outra pessoa, confirmar) |
| Testes Vitest | 6332 (469 arquivos) | **6361** (472 arquivos) |
| Testes E2E | 648 | **649** |
| Testes novos | — | **+15** unitários, **+7** de componente, **+7** de integração, **+1** E2E |
| Migrações | — | **1** (`20261221230000_f196_sorteio_ausente`) |
| ADRs | 699 | **703** (`ADR-700` … `ADR-703`) |

---

## 2. O problema mais difícil: mudar quem recebe sem mudar quem foi sorteado

O resultado é assinado, publicado e reproduzível por qualquer pessoa. Trocar o vencedor no banco
quebraria a prova; gravar um segundo campo "vencedor atual" criaria duas verdades que um dia
divergiriam.

A saída foi gravar **só a ausência** e calcular o resto. `prizeHolders` responde quem está com os N
prêmios da rodada: as N primeiras posições, na ordem sorteada, que não estão ausentes. A mesma função
é lida pela tela do organizador, pelo telão, pelas páginas públicas, pela auditoria, pela exclusão de
quem já ganhou e pela gamificação. A reprodução do sorteio compara as posições gravadas, que não mudam.

---

## 3. Decisões técnicas

- **Regras no domínio** (`src/domain/raffles/absence-rules.ts`): quem está com o prêmio, quantos prêmios
  estão sem ninguém, quem pode ser marcado e quando dá para desfazer são funções puras.
- **Só quem está com o prêmio pode ser marcado ausente.** Um suplente que ninguém chamou sairia da fila
  sem que o nome dele tivesse sido dito.
- **A trava é a do sorteio** (`FOR UPDATE`), a mesma da apuração. A entrega do prêmio passou a usá-la:
  "entregue" e "ausente" marcados em dois balcões são decididos em ordem, e o `CHECK`
  `raffle_winners_absent_not_delivered` garante o mesmo por fora da aplicação.
- **Uma leitura de elegíveis só** (`loadEligibility`), usada pela apuração e pela reposição.
- **Descartado: marcar todos os ausentes de uma vez** (chamada antes do sorteio). Exigiria conferir a
  sala inteira; a ausência só importa para quem saiu.
- **Descartado: refazer a rodada com nova semente.** Seria o "sortear de novo até sair quem se quer",
  justamente o que o compromisso publicado impede.

---

## 4. ADRs

### ADR-700 — A ausência é o único fato gravado; quem está com o prêmio é calculado

- **Contexto:** o resultado é assinado e público, e o prêmio pode ter de passar adiante.
- **Decisão:** `raffle_winners.absentAt`/`absentById`; `prizeHolders` calcula quem recebe. Nada disso
  entra no conteúdo assinado.
- **Justificativa:** uma coluna "vencedor atual" poderia discordar da ausência; o cálculo não.
- **Consequências:** desfazer é limpar a coluna. `loadPriorWinnerIds` deixou de olhar só `kind`.

### ADR-701 — Sem suplente, a reposição é uma rodada ligada à original

- **Contexto:** o prêmio ficou sem ninguém e não há reserva.
- **Decisão:** `drawReplacement` prepara uma rodada com `replacesRoundId`, copiando prêmio, descrição e
  patrocinador, com tantos vencedores quantos prêmios vagos e nenhum suplente, e a apura em seguida.
- **Justificativa:** é um sorteio de verdade, com compromisso, semente e lista próprios, e por isso
  conferível. O vínculo impede que a mesma vaga seja sorteada duas vezes, inclusive em dois cliques.
- **Consequências:** havendo rodada preparada, ela é apurada antes. Sem ninguém elegível, a recusa vem
  antes de criar a rodada. Quem já saiu neste sorteio, ausente ou não, não volta a concorrer nele.

### ADR-702 — A recompensa acompanha o prêmio, por reconciliação

- **Contexto:** a carta "Sorteado" e a missão são concedidas na apuração, antes de se saber da ausência.
- **Decisão:** `syncRaffleRewards` compara quem está com o prêmio com o que cada posição recebeu
  (`raffle_winners.rewardGrant`) e corrige a diferença. O estorno tira exatamente o que foi concedido.
- **Justificativa:** uma função idempotente em vez de "conceda aqui, retire ali".
- **Consequências:** missão já resgatada e carta já usada numa troca não voltam. Se a pessoa reaparece, o
  crédito usa uma chave nova (`:retry:N`). Falha em silêncio (invariante 8).

### ADR-703 — O telão troca o nome sem repetir a roleta

- **Contexto:** o telão roda a roleta quando muda a última rodada apurada, e a ausência não muda isso.
- **Decisão:** o estado ao vivo leva `absenceKey`; quando ele difere do que a página mostra, o telão só
  se redesenha. A amostragem com o resultado na parede caiu de 10 s para 5 s.
- **Justificativa:** o suplente já estava sorteado: rodar a roleta de novo encenaria um sorteio que não
  aconteceu. E o público está esperando o próximo nome.
- **Consequências:** a reposição é uma rodada nova e, essa sim, roda a roleta.

---

## 5. Lições aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| A migração falhou com `relation "users" does not exist` e deixou três colunas criadas | A tabela do Better Auth se chama `user`, e o que veio antes do erro ficou aplicado | Colunas conferidas (vazias) e removidas, migração marcada como desfeita e reaplicada inteira |
| "1 posição sorteada entre 1 elegíveis (faltaram 2 para o pedido)" depois de um sorteio que deu certo | Com 2 suplentes de padrão, a falta de reserva era contada como falta de vencedor | `drawResultText`: o aviso só aparece quando algum prêmio não saiu |
| O teste de "entregue" e "ausente" simultâneos passava mesmo sem a trava | O `CHECK` do banco recusava o segundo com um erro genérico, e o teste só contava sucessos | O teste exige o motivo da recusa e repete a corrida 4 vezes |
| "Apareceu" continuava visível depois de o prêmio ser sorteado de novo | A tela não sabia que a rodada tinha reposição | O botão some quando a rodada foi reposta |
| No telão, o nome do ausente era tão grande quanto o de quem assumiu | Mesma classe de tamanho | Nome do ausente menor e riscado |

---

## 6. Evidência de verificação

Saída real, em 21/12/2026, com a imagem `eventflow/web` reconstruída às 23:23. A suíte Vitest rodou em
duas partes (unitários com componentes, e integração); o E2E rodou sozinho, porque divide o banco com a
integração.

```text
npm run lint                  → exit 0 (0 erros, 0 warnings)
npm run typecheck             → exit 0
next build (no build da imagem) → ✓ Compiled successfully in 11.6s
npm run db:verify             → Contrato íntegro.
npm run db:verify:isolation   → 9/9 verificações passaram.
vitest --project unit --project componentes → Test Files 324 passed · Tests 4726 passed · 230.25s
vitest --project integration  → Test Files 148 passed · Tests 1635 passed · 880.00s
                                (soma: 472 arquivos, 6361/6361)
npx playwright test           → 649 passed (41.8m)
```

A primeira passada dos unitários teve 1 falha: a catraca de plural (F173) achou um "suplente(s)" montado
fora de `concordarPt`. Corrigido, os 4726 foram repetidos inteiros, junto com os 87 testes de integração de
sorteio e gamificação. A integração completa rodou antes dessa correção, que só mexeu em texto.

**Verificação por mutação** (cada uma aplicada, conferida e desfeita): ignorar a ausência no cálculo de
quem recebe → 13 falhas; voltar a excluir só titulares dos próximos sorteios → 1; não estornar a carta →
3; aceitar reposição sem prêmio vago → 1; tirar a trava do sorteio → passava, e passou a reprovar (1)
depois que o teste exigiu o motivo da recusa.

---

## 7. Comandos operacionais

```bash
npm run db:migrate:deploy     # colunas novas em raffle_winners e raffle_rounds
npx vitest run tests/unit/f196-sorteado-ausente.test.ts tests/componentes/sorteado-ausente.test.tsx
npx vitest run tests/integration/f196-sorteado-ausente.test.ts
npx playwright test tests/e2e/f196-sorteado-ausente.spec.ts
npm run ajuda:capturas -- sorteios
```

---

## 8. Dívidas técnicas e pontos de atenção

- Nenhuma dívida nova.
- **Sorteio apurado antes desta fase** não tem `rewardGrant`: marcar a ausência nele passa o prêmio e
  recompensa quem assumiu, mas não retira a carta de quem estava ausente.
- **O que já foi usado não volta:** missão resgatada e carta gasta em troca ficam com o ausente. O bônus
  de sequência de dias também fica: é pela participação no dia, não pelo prêmio.
- Os e-mails de carta e de missão já enviados ao ausente não são desfeitos.

---

## 9. Checklist de aceite

- [x] Com suplente, o próximo assume sem novo sorteio
- [x] Sem suplente, "Sortear outra pessoa" repete o prêmio e o patrocinador e pede só a confirmação
- [x] Telão, página do evento e página do sorteio mostram a ausência e quem recebeu
- [x] Resultado original e hash intactos; ausência registrada com autor e horário na auditoria
- [x] Carta e missão com quem recebeu; o ausente concorre nos outros sorteios do evento
- [x] Formulário começa com 2 suplentes
- [x] Guia **Fazer sorteios entre quem compareceu** atualizado
- [x] Bateria da seção 4 do `AGENTS.md` com números reais

**Aguardando APROVADO: AVANÇAR**
