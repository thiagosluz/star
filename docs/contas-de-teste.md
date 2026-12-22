# Contas de teste — desenvolvimento

> **⚠️ SOMENTE DESENVOLVIMENTO.** Estas contas têm **senha conhecida e pública** e não
> podem existir em produção. O script que as cria **se recusa a rodar** com
> `NODE_ENV=production`, sem variável de contorno.

Objetivo: poder testar **qualquer** funcionalidade em segundos, sem criar conta,
vincular ao banco e conceder papel à mão. Uma conta por perfil, todas com a mesma
senha.

```text
Senha de todas as contas:  a definida em SEED_TEST_PASSWORD no seu .env
                           (hoje: 1234567890 · padrão do script: Koveno@2026)
Login:                     http://localhost:3000/login
Instituições de teste:     ufba-demo · fiocruz-demo (do seed de demonstração)
```

---

## 1. Como criar (ou recriar)

```bash
# 1. Dados de demonstração (instituições, evento, atividades, cartas, certificados…)
npm run db:seed

# 2. As contas de teste
npm run db:seed:dev

# Ou os dois de uma vez, em um ambiente novo:
npm run db:setup:dev
```

O script é **idempotente**: rodar de novo não duplica nada, **regrava a senha** (é o
caminho de recuperação quando você trocou a senha na interface) e reafirma os vínculos
— inclusive devolvendo `suspenso@` ao estado suspenso depois de você testar a
reativação.

Ele também liga as contas ao que cada portal lê (o papel sozinho não abre o portal):

- `palestrante@` → perfil de palestrante confirmado, na mesa-redonda do Congresso;
- `patrocinador@` → membro ativo do patrocinador "Instituto de Tecnologia Aberta";
- `convidado@` → convite de equipe (revisor) **pendente**, com código fixo de desenvolvimento:
  `http://localhost:3000/t/ufba-demo/convite?codigo=dev-convite-eventflow-test`.
  Depois de aceitar, rode o script de novo: o convite reabre e o papel do aceite é revogado.

Para usar outra senha (o `.env` deste ambiente já define uma):

```bash
SEED_TEST_PASSWORD="MinhaSenhaForte123" npm run db:seed:dev
```

> **Se você rodar `npm run db:seed` de novo depois**, as instituições de demonstração
> são recriadas e os vínculos das contas de teste caem junto (cascata). Rode
> `npm run db:seed:dev` em seguida e tudo volta.

---

## 2. As contas

| E-mail | Perfil | Papéis | Para que serve |
|---|---|---|---|
| `superadmin@eventflow.test` | SuperAdmin da Plataforma | `SUPERADMIN` (escopo `PLATFORM`) | Painel `/superadmin`: provisionar, suspender, reativar instituições, métricas e governança |
| `owner@eventflow.test` | Dono da Instituição | `OWNER` em ufba-demo | Topo da instituição: tudo do tenant, billing, exclusão e concessão de papéis |
| `admin@eventflow.test` | Administrador | `ADMIN` em ufba-demo | Rotina administrativa (sem billing, sem exclusão do tenant, sem conceder papéis) |
| `organizador@eventflow.test` | Organizador (instituição) | `ORGANIZER` em ufba-demo | Criar/editar eventos, salas, atividades e trilhas em toda a instituição |
| `organizador-evento@eventflow.test` | Organizador (um evento) | `ORGANIZER` escopo `EVENT` | **Escopo de evento**: administra só o Congresso 2026; o que está fora é recusado |
| `presidente@eventflow.test` | Presidente do Comitê | `CHAIR` em ufba-demo | Distribuir avaliações, ler pareceres, decidir aceite/rejeição |
| `revisor@eventflow.test` | Revisor | `REVIEWER` em ufba-demo | Fila de revisão cega, envio de parecer, recusa de ler parecer alheio |
| `palestrante@eventflow.test` | Palestrante | `SPEAKER` escopo `EVENT` + perfil "Palestrante de Teste" | Portal do palestrante (`/palestrante`): perfil, a mesa-redonda do Congresso, materiais e certificado |
| `equipe@eventflow.test` | Equipe de Credenciamento | `STAFF` em ufba-demo | Check-in/check-out por busca ou QR Code em `/credenciamento` (todos os eventos) |
| `equipe-evento@eventflow.test` | Equipe do Dia (um evento) | `STAFF` escopo `EVENT` | Mesma tela, enxergando **apenas** o Congresso 2026 — o caso que a FASE 12 destravou |
| `participante@eventflow.test` | Participante | `PARTICIPANT` em ufba-demo | Jornada completa: inscrição, minhas inscrições, certificados, cartas, missões, conquistas |
| `patrocinador@eventflow.test` | Patrocinador | `SPONSOR` em ufba-demo + membro ativo do "Instituto de Tecnologia Aberta" | Área do patrocinador (`/patrocinador`); e a fronteira "é membro ≠ pode agir": **não** tem permissão de inscrição |
| `multi@eventflow.test` | Multi-institucional | `ADMIN` em ufba-demo · `CHAIR` + `PARTICIPANT` em fiocruz-demo | Acúmulo de papéis e **troca de contexto** no seletor de instituição |
| `convidado@eventflow.test` | Convidado | `PARTICIPANT` com vínculo **INVITED** + convite de equipe **pendente** (revisor) | Fail-closed: a instituição aparece no seletor como "convite pendente", com "Entrar" desabilitado; o convite real se aceita pelo link (§1) |
| `suspenso@eventflow.test` | Vínculo Suspenso | `PARTICIPANT` com vínculo **SUSPENDED** | Instituição bloqueou a pessoa: inscrição recusada e "Acesso bloqueado" na atividade |
| `semvinculo@eventflow.test` | Sem Vínculo | **nenhum** | Inscrição pública (FASE 10): inscreve-se e vira participante; nada mais é acessível |

---

## 3. Roteiro rápido por funcionalidade

| Funcionalidade | Entre com | Abra |
|---|---|---|
| Governança da plataforma (exige o segundo fator ligado) | `superadmin@` | `/superadmin` |
| Diretório público (sem login) | — | `/organizacoes` |
| Painel administrativo | `admin@` ou `owner@` | `/t/ufba-demo/administracao` |
| Eventos, salas e programação | `organizador@` | `/t/ufba-demo/administracao/eventos` |
| Escopo de evento (RBAC restringindo) | `organizador-evento@` | `/t/ufba-demo/administracao/eventos/<id do Congresso>` — e depois tente o painel geral |
| Comitê científico e decisões | `presidente@` | `/t/ufba-demo/comite` |
| Revisão cega (parecer) | `revisor@` | `/t/ufba-demo/revisoes` |
| Credenciamento (QR Code) | `equipe@` | `/t/ufba-demo/credenciamento` |
| Inscrição e certificados | `participante@` | `/t/ufba-demo/eventos` |
| Inscrição pública (aberta) | `semvinculo@` | `/t/ufba-demo/eventos/congresso-2026/atividades/minicurso-rust` |
| Bloqueio por vínculo suspenso | `suspenso@` | mesma atividade acima → "Acesso bloqueado" |
| Vínculo sem permissão | `patrocinador@` | mesma atividade acima → "Inscrição não permitida" |
| Convite pendente (fail-closed) | `convidado@` | `/t/ufba-demo/dashboard` → redireciona para o seletor |
| Aceitar convite de equipe | `convidado@` | `/t/ufba-demo/convite?codigo=dev-convite-eventflow-test` |
| Portal do palestrante | `palestrante@` | `/t/ufba-demo/palestrante` |
| Área do patrocinador | `patrocinador@` | `/t/ufba-demo/patrocinador` |
| Troca de contexto | `multi@` | `/selecionar-instituicao` |
| Sorteios por presença real | `admin@` | `/t/ufba-demo/administracao/eventos/<id>/sorteios` |
| Validação pública de certificado (sem login) | — | `/validar/<código>` (o seed imprime códigos) |

**Como descobrir o `<id>` do Congresso:**

```bash
docker exec eventflow-postgres psql -U eventflow_admin -d eventflow -c \
  "SELECT id FROM events WHERE slug = 'congresso-2026';"
```

---

## 4. Contas com comportamento especial (não é defeito)

| Conta | O que você vai ver | Por quê |
|---|---|---|
| `multi@` | Ao entrar **sem cookie de contexto**, você é levado ao **seletor de instituição** | Existe um contexto implícito **determinístico** (cookie válido vence; sem ele, `MEMBER` → vínculo mais antigo → `tenantId`), mas com **2 ou mais** vínculos ativos e **nenhuma escolha registrada** a entrada **pergunta** em vez de adivinhar. O seletor também aparece por URL direta, pelo menu ("Ver todas as instituições") e quando o slug da URL difere do contexto |
| `organizador-evento@` | O menu mostra **Gestão de eventos** no lugar de Administração, e a lista traz só o Congresso 2026. `/administracao` leva a essa lista | O papel tem escopo de EVENTO: ele administra aquele evento, não a instituição (FASE 199) |
| `superadmin@` | Na primeira vez, `/superadmin` leva a **Minha conta** com o aviso de ligar o segundo fator | A plataforma exige o segundo fator (FASE 199). O seed não o liga: a chave precisa estar no seu aplicativo autenticador |
| `convidado@` | A instituição aparece como "convite pendente", com "Entrar" desabilitado | A plataforma é **fail-closed**: `INVITED` não concede contexto. O acesso nasce do aceite do convite |
| `suspenso@` | "Acesso bloqueado" na página da atividade | Decisão da instituição (ADR-061): a inscrição pública **não** readmite quem foi suspenso |
| `patrocinador@` | "Inscrição não permitida" | Tem vínculo ativo, mas `SPONSOR` não tem `registration:create` — a fronteira entre "é membro" e "pode agir" |
| `semvinculo@` | Formulário de inscrição, com aviso de que a conta passará a ser participante | Inscrição pública (FASE 10): o vínculo nasce da inscrição |

> **Nota medida na FASE 83 — o resíduo que ainda está no banco local.** O
> `participante@eventflow.test` tem **dois** vínculos `ACTIVE` no banco de
> desenvolvimento deste ambiente: `ufba-demo` (seed) e `f21-apertada-035169fa`
> ("Instituição sem espaço 035169fa"). A instituição foi criada pela fixture de
> `tests/integration/member-lifecycle.test.ts` numa execução anterior e **não foi
> apagada**; o vínculo do `participante@` nasceu depois, de uma inscrição pública
> nessa instituição. A fixture passou a **apagar as duas instituições que cria**, e o
> `db:seed:dev` deixou de reescrever `joinedAt`, então novas execuções não produzem
> esse resíduo. O dado **já existente não foi apagado** (a remoção exigiria
> autorização): enquanto ele estiver lá, essa conta continua com dois vínculos e a
> entrada pergunta qual instituição — o que é o comportamento correto para 2+
> vínculos. Proposta, com autorização explícita:
> `DELETE FROM tenants WHERE slug = 'f21-apertada-035169fa';` (a cascata leva o
> vínculo; o mesmo vale para as outras famílias medidas: `f21-membros-*`,
> `f15-comunicacao-*`, `f15-quota-*` e `f22-outra-*`).

---

## 5. Ponto de atenção — **RESOLVIDO na FASE 12**

**Equipe com escopo de evento não abria `/credenciamento`.** A tela exigia permissão de
alcance institucional (`attendance:manage` no escopo `TENANT`), então um `STAFF`
concedido apenas para um evento era redirecionado ao painel — apesar de o próprio seed de
demonstração usar esse padrão (equipe do dia, com validade).

A FASE 12 corrigiu a guarda (item **I7**): a tela aceita escopo `TENANT` **ou** `EVENT`, e
a listagem passa a mostrar **somente** os eventos em que a pessoa é equipe — escopo
estreito não vira acesso largo. A conta `equipe-evento@eventflow.test` existe hoje para
você conferir exatamente isso, e há teste E2E
(`tests/e2e/team-scope.spec.ts`) provando os dois lados: acesso ao próprio evento e
ausência do evento alheio.

---

## 6. Como as contas são criadas (para quem for mexer no script)

`prisma/seed-dev-users.ts`:

1. **Usuário** — `user` (nome, e-mail, `emailVerified = true`).
2. **Senha** — vive em **`account.password`** (`providerId = 'credential'`,
   `accountId = user.id`), com hash **scrypt do Better Auth**
   (`hashPassword`, de `better-auth/crypto`).
   > O campo `user.passwordHash` é **legado e não é usado pelo Better Auth** — as
   > contas do seed principal (ana, bruno, carla, diego) não conseguem logar porque
   > não têm linha em `account`, e não por causa daquele campo.
3. **Vínculo** — `user_tenant_profiles` (`ACTIVE`, `INVITED` ou `SUSPENDED`). O
   `joinedAt` de um vínculo **existente** é **preservado**: quem o define é o
   `create`, e o `update` não toca nele — é a data que ordena o contexto
   implícito (vínculo mais antigo), e o seed não pode reescrevê-la a cada
   execução (FASE 83).
4. **Papéis** — `role_assignments`, com `reason` marcado como deste script. As
   concessões do próprio script são apagadas e recriadas a cada execução, para que
   mudar um escopo aqui não deixe a concessão antiga vigente ao lado da nova.
5. **Governança** — para `superadmin@`, uma linha com `scope = PLATFORM` e
   `tenantId = NULL` (invisível para a role de runtime, por RLS).

Trava de ambiente na primeira linha executável:

```ts
if (nodeEnv === 'production') {
  console.error('✖ RECUSADO: este script cria contas com senha conhecida…');
  process.exit(1);
}
```

---

## 7. Dicas

- **Trocar de conta rápido:** o botão *Sair* fica no cabeçalho; ou use uma janela
  anônima para manter duas sessões ao mesmo tempo (ex.: `owner@` e `semvinculo@`).
- **Testar convite/vínculo sem passar pela interface:** use
  `npx tsx prisma/seed-dev-users.ts` novamente — ele reafirma o estado original.
- **Reset completo do ambiente:** `npm run db:reset` (apaga o banco) seguido de
  `npm run db:setup:dev`.
- **Nunca** reaproveite estas senhas fora do ambiente local: o único motivo de elas
  serem simples é a velocidade de teste.
