# FASE 172 — Painel do evento e navegação

## 1. Sumário Executivo

O painel do evento mostrava três números diferentes para a mesma inscrição, aceitava um período que
deixava a programação inteira de fora e repetia a mesma ordem antes, durante e depois do evento. E
quem administra via "Meu crachá" e "Cartas" antes da gestão. Esta fase corrige os números, protege o
período, ordena a tela pelo momento do evento e separa o menu em dois modos.

### Entregas

| # | Item | O que mudou |
|---|---|---|
| 23 | Números | cabeçalho, cartão e lista contam inscrição do **evento** que ocupa lugar (ADR-604); atividade excluída sai do selo; plurais |
| 24 | Período | mudança que deixaria atividades de fora é recusada, com os nomes; trava contra corrida; dado antigo só avisa (ADR-605) |
| 25 | Painel | pendências primeiro, grupos e atalhos conforme o momento, gráficos no fim (ADR-606) |
| 27 | Menu | modo organizador × participante, com alternador na barra, na gaveta e na barra inferior (ADR-607) |

### Números da fase

- **Migrações:** 0 · **Permissões novas:** 0 · **Dívidas:** 35 (sem mudança)
- **Vitest:** 5516/5516 aprovados/total (376 arquivos), 29 novos
- **Playwright:** 612/613 aprovados/total, 1 skip, 10 novos
- **ADRs:** 604 … 607

---

## 2. O Problema Mais Difícil da Fase

**Conferir o período sem abrir uma corrida.** Mudar o período confere as atividades existentes; criar
atividade confere o período. Simultâneos, cada um lia o estado anterior do outro e os dois passavam.
Os dois caminhos agora travam a linha do evento com `FOR NO KEY UPDATE`. A trava comum (`FOR UPDATE`)
disputaria com a chave estrangeira de cada inscrição: editar o evento pararia o pico de inscrições.
O teste da corrida reprova sem a trava.

---

## 3. Decisões Técnicas

- **Não mover atividades junto com o evento:** recusar e dizer quais. Mover em silêncio remarcaria palestrante e inscrito.
- **Só conta o que a mudança DEIXARIA de fora:** cobrar as que já estavam fora impediria justamente a correção.
- **Comparação por minuto:** o formulário não tem segundos; salvar sem mudar nada acusaria conflito.
- **Momento = status + data:** o status é manual e fica para trás. A data vale no dia do fuso do evento.
- **O momento muda a ordem, nunca o acesso:** todas as áreas seguem na tela, com os mesmos `data-testid` e as cinco `<section>`.
- **Quem decide o modo é a tela aberta:** um link de gestão mostra o menu de gestão. A escolha guardada só desempata nas telas comuns.
- **Modo resolvido no cliente** (`usePathname`, que vale no servidor): o layout não é refeito ao navegar. O alternador é um `<form>`, e funciona sem JavaScript.

---

## 4. ADRs

### ADR-604 — Um só número de inscrições do evento

- **Contexto:** a contagem somava a inscrição do evento, cada atividade escolhida e as canceladas (5 onde havia 3).
- **Decisão:** linhas do evento (`activityId` nulo) em `PENDING`, `CONFIRMED` ou `ATTENDED`; vale o maior entre elas e o contador.
- **Consequências:** o número de telas antigas cai. Dado antigo só em atividade continua representado pelo contador.

### ADR-605 — O período do evento contém a programação viva

- **Decisão:** `saveEvent` recusa o que deixaria atividades de fora; `saveActivity` usa a mesma régua; os dois travam o evento. O painel avisa incoerência anterior como bloqueio.
- **Consequências:** para adiar um evento, move-se antes a programação.

### ADR-606 — O painel segue o momento do evento

- **Decisão:** rascunho, antes, durante, depois e cancelado definem título, pendências, atalhos e ordem dos grupos. Depois do evento só restam pendências de encerramento.
- **Consequências:** `null` não acusa; certificado só é cobrado quando foi contado e há presença.

### ADR-607 — Dois modos de menu, só apresentação

- **Decisão:** o alternador aparece para quem tem os dois lados; `OWNER`, `ADMIN` e `ORGANIZER` começam na gestão. A escolha fica no cookie `ef_modo`, por instituição (até dez), só com preferências aceitas; recusar apaga.
- **Consequências:** nenhuma permissão muda e o `Ctrl+K` acha tudo. O inventário de privacidade foi a `2026.12-v1`: **quem já tinha escolhido verá o aviso de cookies de novo**. "Minhas revisões" aparece nos dois modos.

---

## 5. Lições Aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| Painel dizia 5 inscrições onde havia 3 | `_count` sem recorte somava atividades e canceladas | `EVENT_COUNT_SELECT` |
| Evento podia começar depois de toda a programação | só a atividade conferia o período, não o contrário | conferência em `saveEvent` |
| Criar atividade e encurtar o evento ao mesmo tempo passavam os dois | cada transação lia o estado anterior | `lockEventPeriod`, com teste que reprova sem ela |
| Selo contava atividade excluída | faltava `deletedAt: null` | recorte no contador |
| 28 reprovações no primeiro E2E | o aviso de cookies voltou (fixture com a versão antiga do inventário) e quatro testes clicavam em item do outro modo | fixtures na versão nova; testes usam item do próprio modo |
| Recibo de inscrição conferido com a versão errada | inventário e termo de inscrição têm versões distintas, e a troca no teste foi ampla demais | o recibo voltou a `2026.11-v1` |
| No escuro, o modo escolhido quase não se via | fundo do segmento igual ao da barra; nenhum teste mede isso | mesmo realce do item ativo; visto na imagem de referência |
| Teste do cookie reprovou com o valor certo | o valor chega codificado no navegador | o teste decodifica |
| Vitest 5515/5516 numa rodada | `f120` (imports pesados) passou de 30 s com a máquina carregada; isolado leva 5,8 s | suíte repetida inteira |

As 15 imagens de referência que mudaram foram conferidas antes da troca: a diferença é o menu novo.

---

## 6. Evidência de Verificação

```text
npm test ................. 5516/5516 aprovados (376 arquivos)
npm run test:e2e ......... 612 aprovados + 1 skip, 0 falhas (613 testes; 24,3 min)
npm run lint / tsc ....... 0 / 0
npm run build ............ OK
npm audit ................ 0 falhas
db:verify ................ Contrato íntegro
db:verify:isolation ...... Isolamento garantido pelo banco
db:partitions ............ OK
```

---

## 7. Comandos Operacionais

```bash
npx vitest run tests/unit/f172-painel-e-navegacao.test.ts tests/integration/f172-contagem-e-periodo.test.ts
npx playwright test tests/e2e/f172-painel-e-navegacao.spec.ts
```

---

## 8. Dívidas Técnicas e Pontos de Atenção

- Evento já incoerente **não é corrigido** sozinho: o painel avisa e a instituição decide.
- A redução de altura e de links do painel **não foi medida** depois da mudança.
- `f120` fica perto do limite de tempo em máquina carregada.
- **Fora da fase, e grave (desde a F171):** `storage:reconcile` com exclusão trata foto de pessoa como órfã. Corrigir antes do piloto.
- Fora da fase: itens 21, 22, 26 e 28 a 32.

---

## 9. Checklist de Aceite

- [x] 23 — mesmo número em toda tela; excluídas e canceladas fora
- [x] 24 — recusa com os nomes, trava provada e aviso para dado antigo
- [x] 25 — pendências primeiro e ordem por momento; áreas e `data-testid` preservados
- [x] 27 — dois modos, sem mudar permissão, sem JavaScript e com preferência consentida
- [x] Sem migração
