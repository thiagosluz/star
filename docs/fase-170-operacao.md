# FASE 170 — Operação

## 1. Sumário Executivo

As fases 168 e 169 deixaram o sistema pronto para subir. Esta responde ao que vem depois: se o
disco morrer, volta? Se algo quebrar, alguém fica sabendo? E o compose de produção funciona de
verdade, com TLS e senha em tudo? A última resposta era **não**, e o ensaio mostrou por quê.

### Entregas

| # | Item | O que mudou |
|---|---|---|
| 1 | Backup do banco | cópia cifrada, role que só lê, destino S3 externo (ADR-595) |
| 2 | Backup dos arquivos | incremental: só o arquivo novo viaja |
| 3 | Retenção e alerta | 48 h, 7 dias, 4 semanas, 6 meses; rotina "Backup" e alerta `BackupStale` |
| 4 | Restauração | recusa destino com dados; `backup:verify` restaura e confere (ADR-596) |
| 5 | Erros | web, worker e navegador relatam, sem dado pessoal; desligado por padrão (ADR-597) |
| 6 | Redis | filas e cache separados (ADR-598) |
| 7 | Ensaio de produção | TLS, login, upload, HSTS, IP e limite de formulário pela tela |
| 8 | Resíduo da suíte | Vitest e E2E apagam as contas que criam |
| — | Achado do ensaio | fila sem senha e cadastro preso (seção 5) |

### Números da fase

- **Migrações:** 0 · **Permissões novas:** 0 · **Dívidas:** 35 (sem mudança)
- **Vitest:** 5413/5413 aprovados/total (369 arquivos)
- **Playwright:** 601/602 aprovados/total, 1 skip
- **ADRs:** 595 … 598

---

## 2. O Problema Mais Difícil da Fase

**Uma cópia que volta igual.** Copiar é fácil; o que falha é a volta. Na primeira restauração, os
dados estavam todos lá e o banco estava **inseguro**: cinco tabelas de plataforma (entre elas a
da semente TOTP) ficaram abertas à role da aplicação, porque as permissões padrão do banco novo
valiam para cada tabela recriada. Contar linhas não veria isso. Por isso o `backup:verify` roda,
sobre o banco restaurado, os mesmos contratos da seção 4 do `AGENTS.md`, e confere a assinatura
de certificados reais.

---

## 3. Decisões Técnicas

- **Cifra assimétrica (`age`)**: o servidor guarda só a chave pública. Quem invade o servidor não
  lê os backups antigos. Alternativa descartada: senha simétrica no servidor.
- **`pg_dump` com instantâneo exportado**, e não WAL/PITR: perde-se até um intervalo (6 h; 1 h em
  dia de evento), com muito menos peças para operar.
- **O manifesto é o último arquivo enviado**: cópia interrompida não conta como backup.
- **Contêiner próprio**: web e worker não têm as credenciais de backup.
- **Sem SDK do Sentry**: o protocolo é um POST, e o SDK pesaria no navegador. Servem Sentry e GlitchTip.
- **Cache em `volatile-lru`, e não `allkeys-lru` como no plano**: os contadores de versão não têm
  prazo, e descartar um deles faria página invalidada voltar a aparecer.

---

## 4. ADRs

### ADR-595 — Backup cifrado, por role que só lê

- **Contexto:** não havia cópia de nada.
- **Decisão:** role `eventflow_backup` (leitura; a única escrita é uma função que registra a execução); `pg_dump` e arquivos cifrados com `age`; destino S3 externo; retenção por períodos **que têm** backup.
- **Consequências:** perder a chave privada perde todos os backups. O dado pessoal apagado no sistema segue nas cópias por até cerca de 6 meses.

### ADR-596 — Restaurar exige destino vazio, e o teste é restaurar

- **Decisão:** `backup:restore` recusa banco ou bucket com dados, confere o resumo de cada arquivo e derruba as permissões padrão antes de recriar; `backup:verify` faz tudo em serviços descartáveis.
- **Consequências:** depois de restaurar em produção, rodar `npm run db:rls` e `npm run db:verify`.

### ADR-597 — Erro relatado sem dado pessoal

- **Decisão:** `ERROR_TRACKING_DSN` vazio não envia nada. O evento leva tipo, pilha e o **padrão** da rota; mensagem, e-mail, CPF e endereço pedido são redigidos. Teto por minuto, e por defeito. O navegador relata por `/api/erros`, com limite por IP.
- **Consequências:** exceção fora de job derruba o worker, que relata antes de sair; o Docker sobe outro.

### ADR-598 — Fila e cache não dividem Redis

- **Decisão:** filas em `noeviction`, cache em `volatile-lru` (`REDIS_CACHE_URL`). Sem a variável, os dois são o mesmo, como antes.
- **Consequências:** todo processo que invalida cache precisa do mesmo valor. a política e a memória são da instância. O cache pode cair sem derrubar página.

---

## 5. Lições Aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| **No compose de produção, criar conta ficava preso; nenhum job rodaria** | a fila montava a conexão só com host e porta: a senha do Redis, obrigatória desde a FASE 169, era descartada | `parseRedisUrl` leva usuário, senha, banco e TLS; teste |
| **Com o Redis fora quando o web subia, o cadastro não respondia (60 s+)** | o BullMQ espera a primeira conexão sem prazo, e o "entrega na hora" nunca era alcançado | `readyQueue`: 2 s; o cadastro responde em 2 a 4 s e a fila volta sozinha |
| Banco restaurado com cinco tabelas e duas funções abertas à role da aplicação | permissões padrão do banco de destino | `dropDefaultPrivileges` antes de recriar |
| `pg_dump --schema=public` sem extensões, e `--clean` tentando apagar o schema | recorte por schema | cópia do banco inteiro |
| Falha de envio mostrada como "pipe quebrado" | o erro do último elo escondia o do primeiro | escolhe a causa ignorando `EPIPE`/reset |
| Arquivo copiado podia ficar sem os metadados | o conteúdo subia antes do `.meta` | o conteúdo sobe por último |
| Erro com o banco fora do ar não chegava ao coletor | prazo de 3 s, com o DNS saturado | 15 s |
| Três E2E viam página antiga depois de invalidar o cache | o processo dos testes invalidava o Redis das filas; o contêiner já guardava no outro | `REDIS_CACHE_URL` no `playwright.config.ts`; aviso no `.env.example` |
| Conferência de certificado reprovava documento bom | argumentos trocados no meu script | corrigidos |

---

## 6. Evidência de Verificação

```text
npm test ................. 5413/5413 aprovados (369 arquivos), três vezes; contas antes e depois: 9979 → 9979 → 9979;
                           E2E inteiro e Vitest em sequência: 9995 → 9995
npm run test:e2e ......... 601 aprovados + 1 skip, 0 falhas (602 testes; 13,2 min)
npm run lint / tsc ....... 0 / 0
npm run build ............ OK
npm audit ................ 0 falhas (raiz e docker/backup)
db:verify ................ Contrato íntegro
db:verify:isolation ...... 9/9 verificações passaram
db:partitions ............ OK
Primeiro backup .......... 21.210 arquivos e 33 MB de banco em 158 s; o seguinte, 5,3 s e 0 arquivos
backup:verify ............ 94 tabelas, 662.508 linhas, 21.210 arquivos, 190 s; contrato íntegro,
                           isolamento 9/9, 3/3 certificados com assinatura válida
Recusas .................. destino com dados, chave errada, inventário alterado, credencial errada,
                           destino fora do ar, sem configuração (vira FALHA com as variáveis)
Role de backup ........... escritas recusadas com 42501 (13 testes)
Erros .................... web, worker e navegador chegaram ao coletor; 0 vazamentos de nome, e-mail e
                           CPF plantados; com o coletor fora: 204 em 6 ms
Redis do cache ........... cheio: 39 descartadas, versão mantida, filas 0; parado: página em 40 ms

Ensaio do compose de produção (projeto e volumes isolados, proxy com TLS, imagem de produção)
  banco do zero .......... migrações, db:verify íntegro, isolamento 9/9
  cabeçalhos ............. HSTS e CSP com nonce; sem X-Powered-By; 0 violações no console
  login pela tela ........ cookies __Secure- com secure=true
  upload ................. PUT 200 e GET 200 no storage publicado pelo proxy, arquivo em WebP
  limite do formulário ... pela tela, com XFF forjado a cada envio: 5 aceitos, 6º e 7º recusados, 5 gravados
  IP ..................... sessão e trilha com o IP visto pelo proxy; o forjado não aparece
  fila ................... worker com Redis autenticado; e-mail entregue
  backup ................. contêiner em laço: rotina OK, retenção aplicada, espera de 360 min
```

Antes da rodada final do E2E houve uma reprovada (597 aprovados, 3 falhas, 1 não executado), pelo
cache da seção 5, e uma verde que ainda deixava 8 contas: a limpeza passou a valer também ali.

---

## 7. Comandos Operacionais

```bash
# Uma vez
docker compose --profile backup build backup
npm run backup:keygen -- <arquivo fora do repositório>   # imprime BACKUP_AGE_RECIPIENT
npm run db:rls && npm run db:verify                      # cria a role de backup

# Ligar (o destino S3 vai no .env)
docker compose -f docker-compose.yml -f docker-compose.prod.yml --profile app --profile backup up -d

npm run backup:policy                                    # permissão da credencial do destino (F204)
npm run backup:now
npm run backup:list
npm run backup:verify -- <arquivo da chave>              # mensal, e depois de mudar o schema
npm run e2e:clean                                        # simula; apagar exige `-- --confirmar`
```

### Se o servidor se perder

1. **Do cofre:** a chave privada do `age`, o `.env` de produção e a credencial do destino S3.
2. Máquina nova: clonar o repositório na versão que estava no ar e repor o `.env`.
3. Subir só o apoio: `docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d postgres redis redis-cache minio minio-init`.
4. `npm run backup:list` e escolher o instantâneo.
5. Definir `RESTORE_DATABASE_URL`, `RESTORE_S3_ENDPOINT`, `RESTORE_S3_ACCESS_KEY` e `RESTORE_S3_SECRET_KEY`, e rodar `npm run backup:restore -- <chave> [id]`.
6. `npm run db:rls`, `npm run db:verify` e `npm run db:verify:isolation`. Se um reprovar, **não abrir ao público**.
7. Subir web e worker; entrar, abrir um certificado e validá-lo em `/validar`.
8. Apontar o DNS, ligar o backup e apagar a chave privada da máquina.

**Segredos para o cofre** (perder um destes não se resolve com backup): chave privada do `age`;
`CERTIFICATE_HMAC_SECRET` e `CERTIFICATE_SIGNING_KEY_ID` (sem eles, nenhum certificado emitido
volta a validar); `BETTER_AUTH_SECRET` (sela links e a segunda etapa); senhas do banco, do Redis
e do MinIO; credencial do destino.

---

## 8. Dívidas Técnicas e Pontos de Atenção

- **FASE 204:** a credencial precisa poder **apagar** (`npm run backup:policy`), e a limpeza das cópias antigas tem rotina e alerta próprios.
- O destino foi um segundo MinIO: **nenhum provedor S3 real foi testado**.
- O ensaio usou certificado de autoridade local e uma máquina só; o domínio e o certificado públicos ficam para a subida.
- Quem escreve no destino e conhece a chave pública pode **forjar** um backup: não há assinatura. Use credencial só deste bucket e, se o provedor tiver, bloqueio de exclusão.
- O contêiner de backup tem a credencial raiz do MinIO e só a usa para ler.
- LGPD: dado apagado permanece nas cópias até a retenção vencer (cerca de 6 meses).
- Arquivo acima de 5 GB não é copiado (limite de envio único).
- O alerta dispara com 7 h mesmo em cadência de 1 h, e depende de alguém coletar `/api/metrics` ou abrir o painel.
- Conta de teste acumulada antes desta fase (9.930, e 12 instituições) só sai com confirmação.
- Fora da fase: provedores, WAL/PITR, réplica, tracing e os itens 16, 17 e 19 a 32.

---

## 9. Checklist de Aceite

- [x] 1 — banco copiado, cifrado, por role sem escrita
- [x] 2 — segunda cópia não reenvia arquivo
- [x] 3 — retenção testada; atraso e falha visíveis na rotina e no alerta
- [x] 4 — restauração comprovada; destino com dados recusado
- [x] 5 — três origens relatam; sem DSN nada sai; sem dado pessoal
- [x] 6 — cache cheio não afeta fila
- [x] 7 — ensaio com TLS: login, upload, HSTS, IP e limite pela tela
- [x] 8 — duas execuções sem crescer; limpeza simula por padrão
- [x] Passo a passo de desastre e lista do cofre
- [x] Sem migração de tabela
