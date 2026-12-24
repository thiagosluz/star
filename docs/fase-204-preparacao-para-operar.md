# FASE 204 — Preparação para operar

## 1. Sumário executivo

A plataforma já fazia backup e já guardava os e-mails. Faltava o outro lado: apagar o que passou do prazo, e avisar quando
isso não acontece. A fase também conferiu a lista de dívidas no código e corrigiu o `AGENTS.md`.

| Entrega | Como ficou |
|---|---|
| Limpeza das cópias antigas | Rotina própria em `/superadmin/rotinas`, com o motivo da falha (`ADR-741`) |
| Alerta | "Limpeza das cópias antigas" em `/superadmin/metricas` e em `/api/metrics` (`ADR-741`) |
| Permissão do destino | `npm run backup:policy` mostra a política exata da credencial |
| Banco ainda subindo | O backup espera até 2 min, em vez de falhar e tentar de novo em 15 |
| E-mails guardados | O conteúdo sai em até 180 dias, ou ao encerrar a conta; o registro do envio fica (`ADR-742`) |
| Dívidas | 38 → **33**: cinco já estavam entregues e duas estavam descritas errado |
| `AGENTS.md` | A linha da FASE 202 voltou a dizer 486 arquivos |

### Números da fase

| Medida | Antes | Depois |
|---|---|---|
| Limpezas do backup que falharam sem ninguém saber | 31 de 39 | aparecem na rotina e no alerta |
| Rotinas no catálogo | 9 | **11** |
| Dívidas abertas | 38 | **33** |
| Testes Vitest | 6525 | **6539** |
| Testes E2E | 685 | **685** |
| Migrações | — | 1 (`contentPurgedAt` em `email_messages`) |

---

## 2. O problema mais difícil: uma falha que parecia sucesso

O backup separa a cópia da limpeza de propósito: destino que recusa apagar não torna ruim a cópia que acabou de ser
gravada. Mas a segunda parte só ia para o log. A tela dizia "Em dia" enquanto as cópias se acumulavam por duas semanas.

A causa era simples: a credencial do destino, criada na FASE 188, podia ler e gravar, e não podia apagar. A causa de ninguém
ter visto é que importa. A regra só aparecia quando havia o que apagar, dois dias depois da primeira cópia, e no log.

Duas mudanças resolvem isso. A limpeza ganhou o próprio registro, então a cópia boa e a limpeza parada são dois fatos com
duas situações. E ela prova que **pode** apagar mesmo quando não há nada a apagar: credencial errada aparece na primeira cópia.

---

## 3. Decisões técnicas

- **Rotina separada, e não "concluída com aviso".** Um terceiro estado teria de ser entendido por toda tela que lê
  `job_runs`. Uma rotina a mais é entendida por todas, sem mudança.
- **Aviso, e não crítico.** A cópia do dia existe. O que se perde é espaço e o prazo de guarda.
- **Duas funções no banco, e não uma com o nome da rotina por parâmetro.** Com o nome livre, a role do backup poderia
  declarar em dia qualquer rotina da plataforma.
- **Só espera o banco que está subindo.** Senha errada continua falhando na hora.
- **O conteúdo do e-mail sai, e a linha fica.** É nela que mora a chave que impede o mesmo aviso de sair duas vezes. Apagar
  a linha faria uma rotina reenviar, meses depois, o que já foi enviado.
- **180 dias é teto.** `EMAIL_RETENTION_DAYS` encurta até 30 e não estica: a página de privacidade ficaria mentindo. Valor
  inválido faz a rotina falhar com o motivo, em vez de cair no padrão.
- **Conta encerrada não espera.** A tela promete que os dados pessoais saíram, e o corpo do e-mail tem nome e endereço.
- **Descartado: expurgar por instituição.** Seriam prazos diferentes para o mesmo dado, e a página de privacidade é uma só.

---

## 4. ADRs

### ADR-741 — A limpeza do backup é uma rotina com situação própria

**Contexto.** A cópia terminava bem e a limpeza falhava só no log.
**Decisão.** `backup-cleanup` entra no catálogo, gravada por `record_backup_cleanup`, com o alerta `BackupCleanupFailing`. A
limpeza sempre exercita a permissão de apagar.
**Justificativa.** O que falha precisa aparecer onde a operação olha.
**Consequências.** Quem atualiza roda `npm run db:rls` antes de subir a imagem nova do backup. Sem a função, a cópia
continua sendo feita e só o registro da limpeza se perde.

### ADR-742 — O e-mail guardado tem prazo, e o registro do envio não

**Contexto.** A caixa de saída guarda o que cada pessoa recebeu, sem data para acabar. Em 3 meses de desenvolvimento, 73 mil
mensagens somavam 263 MB. Encerrar a conta não as alcançava.
**Decisão.** Em até 180 dias, ou ao encerrar a conta, saem corpo, dados e motivo da falha, e o endereço é mascarado. Ficam
assunto, tipo, situação, datas e a chave do fato.
**Justificativa.** O mínimo que ainda responde "isto foi enviado?" e impede a repetição.
**Consequências.** E-mail limpo não pode ser reenviado, e a caixa de saída diz por quê. A primeira passada de uma base antiga
trata até 50 mil por noite. As cópias de segurança guardam a versão anterior por até 6 meses.

---

## 5. Lições aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| Backup "Em dia" com a limpeza falhando | a falha só ia para o log | rotina e alerta próprios |
| `AccessDenied` ao apagar | política criada à mão, sem `s3:DeleteObject` | `npm run backup:policy` gera a política |
| Backup falhava ao ligar a máquina, e o registro da falha também | o contêiner ficava pronto antes do PostgreSQL | espera de até 2 min |
| "Partições da auditoria" com 18 falhas por semana | **não era defeito**: um teste simula o worker que morreu, no mesmo banco | nenhuma; a suspeita foi descartada pelo nome da máquina no registro |
| `AGENTS.md` dizia 487 arquivos na linha da FASE 202 | o script de fechamento da FASE 203 trocou o número no arquivo inteiro | linha corrigida; o script passou a trocar só as linhas de estado |
| Dívida quitada seguia na lista | a fase que a entregou não removeu a linha | conferência item a item |

---

## 6. Evidência de verificação

```text
npm run lint .................. 0 erros, 0 warnings
npm run typecheck ............. 0 erros (sistema e testes)
Vitest, em duas partes ........ 6539/6539 (490 arquivos)
   unit + componentes ......... Test Files 335 passed (335) · Tests 4848 passed (4848)
   integração ................. Test Files 155 passed (155) · Tests 1691 passed (1691)
   na 1ª passada, 1 de 6539 falhou: f75 esperava a frase antiga da recusa de reenvio.
   Expectativa atualizada e a integração repetida inteira.
docker compose build .......... web e worker construídos (next build incluído)
npm run db:verify ............. Contrato íntegro.
npm run db:verify:isolation ... 9/9 verificações passaram.
npm run db:partitions ......... concluído
npx playwright test ........... 685 passed (14.4m)
npm audit --omit=dev .......... found 0 vulnerabilities
npm run backup:now ............ cópia OK (14.183 arquivos); limpeza OK: 30 cópias apagadas, 12 mantidas
npm run backup:verify ......... restaurado e conferido em 210 s: 9/9 de isolamento, 4/4 certificados válidos
npm run emails:retention ...... simulação com 180 dias: nenhum e-mail vencido no banco de desenvolvimento
```

---

## 7. Comandos operacionais

```bash
npm run db:migrate:deploy                               # migração + funções da role de backup
docker compose --profile backup up -d --build backup    # imagem nova, DEPOIS do comando acima
npm run backup:policy                                   # a permissão que a credencial precisa ter
npm run backup:now                                      # copia, limpa e registra as duas situações

npm run emails:retention                                # simula com o prazo em vigor
npm run emails:retention -- --dias=90                   # simula outro prazo
npm run emails:retention -- --dias=90 --confirmar       # apaga o conteúdo; não tem volta
```

---

## 8. Dívidas técnicas e pontos de atenção

- Nenhuma dívida nova. Quitadas na lista: **E79, F2, F3, F5 e F6**. Reescritas: **A4** e **E94**.
- **A credencial que apaga também pode apagar uma cópia boa.** Se o provedor tiver versionamento, ligue com expiração de
  versões antigas: a limpeza funciona, e um apagamento indevido ainda tem volta.
- O destino de desenvolvimento fica na mesma máquina. Em produção, precisa ser fora dela.
- O alerta depende de alguém abrir o painel ou coletar `/api/metrics`: não há aviso por e-mail.

---

## 9. Checklist de aceite

- [x] Falha da limpeza visível na rotina e no alerta, com a providência
- [x] Causa encontrada, e limpeza provada contra um storage de verdade
- [x] Backup espera o PostgreSQL que ainda está subindo
- [x] Conteúdo dos e-mails apagado no prazo, sem reenviar o que já saiu
- [x] Conta encerrada alcança os e-mails guardados
- [x] Prazo declarado em `/privacidade`, na caixa de saída e na central de ajuda
- [x] Lista de dívidas conferida no código
- [x] `AGENTS.md` corrigido
