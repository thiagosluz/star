# FASE 168 — Portão Verde e Bloqueadores de Produção

## 1. Sumário Executivo

A auditoria que antecedeu esta fase encontrou sete bloqueadores de produção. Nenhum era
funcionalidade faltando: eram portas que pareciam fechadas e não estavam, e um portão de
qualidade que ninguém rodava por inteiro. A fase não traz recurso novo nem migração.

### Entregas

| # | Bloqueador | O que mudou |
|---|---|---|
| 1 | Suíte vermelha havia fases | 9 falhas do Vitest e 46 falhas do Playwright corrigidas; datas fixas vencidas viraram relativas |
| 2 | Ninguém rodava a suíte | `.github/workflows/ci.yml` (ADR-587) |
| 3 | Login sem limite de tentativas | `auth-limit-rules.ts` + `auth-limit.ts`, por conta e por IP (ADR-582) |
| 4 | Convite de palestrante sem prova de posse (E30) | código do convite OU e-mail confirmado (ADR-583) |
| 5 | Instituição suspensa continuava operando | `resolveOperationalTenant()` em todas as portas (ADR-584) |
| 6 | Produção subia com segredo publicado | `decideBoot()` no web e no worker (ADR-585) |
| 7 | Texto da marca ilegível no escuro | `--primary-text` e axe nos dois modos (ADR-586) |

### Números da fase

- **Migrações:** 0 · **Permissões novas:** 0 · **Dívidas:** 36 → **35** (E30 quitada)
- **Vitest:** 5311/5311 aprovados/total (362 arquivos)
- **Playwright:** 601/602 aprovados/total, 1 skip
- **ADRs:** 582 … 587

---

## 2. O Problema Mais Difícil da Fase

**O teste media a intenção, e não o que a tela usa.** O contraste do link no escuro tinha um
teste verde, com o número preso em 8,88:1. A tela media cerca de 1,3:1. O teste nomeava à mão
o token `--ef-primary`; a classe `text-primary` resolvia `--ef-primary-container`. O mesmo
desenho se repetia em outros bloqueadores: o limitador do Better Auth estava ligado e testado,
mas no roteador HTTP, por onde o formulário não passa; a suspensão bloqueava o layout, e as
actions resolviam a instituição sozinhas.

Por isso cada correção vem com uma catraca que mede **o caminho real**: o teste de contraste
segue a cadeia do `var()`, a do limite varre `auth.api.*` em `src/app`, a da suspensão chama as
portas de verdade com a instituição ativa e depois suspensa, e a dos segredos lê o `.env.example`.

---

## 3. Decisões Técnicas

- **Redis fora do ar não tranca o login** (fail-open com alerta) — decisão do humano. A
  indisponibilidade da fila não pode virar indisponibilidade da plataforma no dia do evento.
- **Suspensão é bloqueio total**, leitura e exportação incluídas — decisão do humano. Seguem
  abertas a conta da pessoa, a governança e a validação pública de certificado.
- **E-mail confirmado não é exigido para entrar**, só para assumir perfil sem o código — decisão
  do humano.
- **A tinta da marca foi resolvida no tema, e não em 408 classes.** O plano previa migrar cada
  `text-primary`. O Tailwind 4 permite que `text-*`, `border-*`, `ring-*`, `outline-*` e
  `accent-*` leiam um token próprio: o efeito é o mesmo, o diff é de sete linhas e uma classe
  nova escrita por hábito já nasce certa.
- **Página do evento e da instituição publicam a própria tinta**: o modo delas não é o do
  visitante, e herdar pintaria lilás claro sobre fundo claro.
- **A suspensão é relida a cada amostra do SSE do sorteio**: a guarda da abertura não vê o que
  muda durante a transmissão.

---

## 4. ADRs

### ADR-582 — Limite de tentativas nos formulários, por conta e por IP

- **Contexto:** as Server Actions chamam `auth.api.*` direto; o limitador da biblioteca só roda em `/api/auth/*`.
- **Decisão:** consumir duas cotas no Redis antes de toda chamada que confira segredo ou envie e-mail.
- **Justificativa:** a cota por conta resiste a IP forjado; a por IP, folgada, segura varredura sem punir um auditório atrás do mesmo endereço.
- **Consequências:** mensagem única, exista ou não a conta. Um terceiro pode atrasar o login de alguém por até 5 minutos; não há bloqueio permanente.

### ADR-583 — Assumir perfil de palestrante exige prova de posse

- **Contexto:** quem criasse conta com o e-mail convidado assumia o perfil (E30).
- **Decisão:** código válido OU e-mail confirmado, lido do banco na transação; convite ativo e no prazo nos dois caminhos.
- **Consequências:** quem abre pelo painel sem confirmar vê o porquê e o reenvio da confirmação.

### ADR-584 — Um resolvedor de instituição operante

- **Contexto:** dez portas liam só `{ id }` do slug e ignoravam o status.
- **Decisão:** `resolveOperationalTenant()`, leitura fresca, código `TENANT_SUSPENDED`; catraca proíbe resolver por slug fora da lista declarada.
- **Consequências:** qualquer estado diferente de `ACTIVE` bloqueia (fail-closed). `getTenantContext` e a guarda móvel já recusavam e foram mantidos.

### ADR-585 — Produção recusa subir com segredo publicado

- **Contexto:** os valores do `.env.example` funcionam perfeitamente em produção.
- **Decisão:** web (`instrumentation.ts`) e worker saem com código 1 se houver segredo ausente, curto ou conhecido, ou limite de login desligado.
- **Justificativa:** aviso em log de coisa que funciona não é lido.
- **Consequências:** o container local precisa de `ALLOW_INSECURE_LOCAL=true`, ignorado se qualquer endereço público não for local. O log cita o nome da variável, nunca o valor.

### ADR-586 — A marca tem dois papéis: preenchimento e tinta

- **Contexto:** o índigo do botão escuro precisa ser escuro (rótulo branco) e o do link, claro.
- **Decisão:** `--primary-text` para texto, contorno, anel e controle; `--primary` só para preenchimento.
- **Consequências:** o claro não muda um pixel. O axe roda o contraste também no escuro em todas as telas do portão.

### ADR-587 — Integração contínua em três portões

- **Decisão:** qualidade e integração em todo push/PR; E2E à noite e sob demanda.
- **Consequências:** a regressão visual fica fora da CI (as imagens são do Windows). Relatório de fase passa a dizer **aprovados/total**.

---

## 5. Lições Aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| Testes vermelhos sem ninguém mexer neles | datas fixas que venceram com o calendário | datas relativas; unitários rodados com o relógio +400 dias |
| Fases reportavam só "passando" | recortes por arquivo no lugar da suíte | AGENTS.md exige aprovados/total da suíte inteira |
| Link a ~1,3:1 com teste verde | o teste media outro token | `tokenDaTinta` lê a cadeia do CSS |
| Etiqueta do hero do evento a 1,11:1 | herdava o branco do gradiente sobre superfície própria | cor explícita no hero |
| Toda tela logada reprovava no axe | `aria-label` da busca rápida diferente do texto visível (F161), regra ativada pelo axe 4.14 | o nome passou a ser o texto visível |
| Editor de certificado "sumiu" no E2E | specs ainda usavam o fluxo anterior à F148 | specs seguem a criação em 2 etapas |
| "601 passando" declarado com 46 vermelhos na suíte | só recortes eram executados | suíte inteira e comparação com a imagem do commit anterior |
| Páginas vazias sem JavaScript em `/minhas-inscricoes` e `/minha-agenda` | `loading.tsx` (F160) faz o conteúdo chegar oculto e depender de script | os dois `loading.tsx` foram removidos |
| Quem enviava proposta caía em `/selecionar-instituicao` | o painel exige contexto igual à URL; hipótese mais provável para a falha só com JavaScript: painel anterior ao vínculo no cache do roteador | a action grava o contexto antes do redirect |
| Palestrante confirmava o e-mail e a tela ainda negava | cookie de sessão em cache | a tela lê o estado atual no banco |
| 19 capturas visuais vencidas | mudanças das fases 155 a 161 sem atualizar baseline | regravadas e revistas em folha de contato (cinco comparadas lado a lado com a antiga); a 2ª execução não acusou diferença |
| Specs do f86 abriam "modo avançado" sem JavaScript | a tabela não fica recolhida sem script | as specs sem script vão direto à tabela |
| `import 'server-only'` quebrou o Vitest | o projeto não usa esse pacote | removido |

---

## 6. Evidência de Verificação

Execução local (Windows 11, contêineres reconstruídos com o código final):

```text
npm test ................. 5311/5311 aprovados (362 arquivos)
npm run test:e2e ......... 601 aprovados + 1 skip, 0 falhas (602 testes; 13,0 min)
npm run lint ............. 0 erros, 0 warnings
npx tsc --noEmit ......... 0 erros
npm run build ............ OK (o mesmo build gera as imagens web e worker)
db:verify ................ Contrato íntegro
db:verify:isolation ...... 9/9 verificações passaram
db:partitions ............ OK
Limite no contêiner ...... RATE_LIMIT_ENABLED=true, login sem JavaScript: 10 recusas
                           de credencial; 11ª e 12ª bloqueadas por "Muitas tentativas"
Segredos ................. sem segredo, o contêiner sai com código 1
```

**Medida do ponto de partida.** A suíte E2E completa na primeira passada desta fase deu
553 aprovados, 46 vermelhos, 1 skip e 2 não executados. Os mesmos 46 caíam na imagem do commit
anterior: 45 já eram vermelhos e 1 era a spec nova do palestrante contra o código antigo. O
"601 passando" das fases anteriores não correspondia à suíte inteira.

---

## 7. Comandos Operacionais

```bash
npm test && npm run test:e2e
docker run --rm eventflow/web:local      # sem segredos: deve SAIR com código 1
docker compose --profile app up -d --build web worker   # exige ALLOW_INSECURE_LOCAL=true no .env local
```

Antes do primeiro deploy: gerar `BETTER_AUTH_SECRET` (≥ 32), `CERTIFICATE_HMAC_SECRET` (≥ 16),
senhas de banco e storage (≥ 12), e **não** levar `ALLOW_INSECURE_LOCAL` nem `RATE_LIMIT_ENABLED=false`.
Se já existirem certificados emitidos, trocar `CERTIFICATE_HMAC_SECRET` invalida a verificação deles.

---

## 8. Dívidas Técnicas e Pontos de Atenção

- A CI foi escrita e não foi executada no GitHub: depende do primeiro push.
- Com `restart` no compose, um web recusado reinicia em laço; a causa está no log.
- O IP vem de `x-forwarded-for`: sem proxy confiável na frente, a cota por IP é contornável (a por conta, não).
- A cota por conta usa o Redis; com ele fora do ar não há limite, há alerta.

---

## 9. Checklist de Aceite

- [x] Vitest e Playwright inteiros verdes, com total reportado
- [x] Workflow de CI escrito (execução no GitHub depende do primeiro push)
- [x] Limite por conta e por IP, provado no contêiner real
- [x] E30 quitada: código do convite ou e-mail confirmado
- [x] Instituição suspensa bloqueada em todas as portas, inclusive leitura e exportação
- [x] Web e worker recusam segredo publicado
- [x] Contraste AA nos dois modos, com axe
- [x] Sem migração e sem funcionalidade nova
