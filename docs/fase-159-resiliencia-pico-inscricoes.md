# FASE 159 — Resiliência Sob Pico de Abertura de Inscrições (`P2028` Zerado + Duplo Clique na Fila de Espera)

## 1. Sumário Executivo

O teste de carga real com `grafana/k6 v2.4.0` (4.000 requisições HTTP com 100 VUs simultâneos) e estresse transacional de 2.000 inscrições concorrentes no PostgreSQL 18 sob RLS revelou integridade perfeita de vagas (500 `CONFIRMED` + 1.500 `WAITLISTED`, zero overbooking, zero drift), mas expôs dois defeitos reais sob pico extremo:
1. **1,00% de falhas HTTP (40/4.000) por `P2028`** (`Unable to start a transaction in the given time`) devido ao pool padrão `max: 10` e `maxWait: 5000 ms` hardcoded em `withTenant`.
2. **9/20 respostas `INTERNAL` em rajada de duplo clique paralelo na fila de espera** porque `enqueueEventRegistration` não mapeava `registrations_live_event_user_key` (`already-in-event`) para `RegistrationError('DUPLICATE')`.

| Entregável | Arquivo | Status |
|---|---|---|
| Mapeamento de `already-in-event` para `DUPLICATE` em `enqueueEventRegistration` | `src/lib/events/registration-service.ts` | ✅ |
| `resolveRuntimeTxOptions` (`DB_TX_TIMEOUT_MS` / `DB_TX_MAX_WAIT_MS`) em `withTenant` | `src/lib/db/tenant-client.ts` | ✅ |
| Dimensionamento do pool de runtime no serviço `web` (`DB_POOL_MAX=25`, `DB_TX_MAX_WAIT_MS=15000`) | `docker-compose.yml` | ✅ |
| Suíte unitária da FASE 159 (4 testes) | `tests/unit/f159-resiliencia-pico-inscricoes.test.ts` | ✅ |

**Números da fase:** 1 arquivo de teste novo · 3 arquivos atualizados · 0 migrações · +4 testes Vitest · `k6` 4.000/4.000 HTTP 200 (0,00% erro) · duplo clique 20× = `1 ok + 19 DUPLICATE + 0 INTERNAL` · 1 ADR (`ADR-565`).

---

## 2. O Problema Mais Difícil

Eliminar o `P2028` sob 100 VUs concorrentes sem quebrar o contrato de default da FASE 96 (`resolveRuntimePoolConfig({}).max === 10` em `f96-arquitetura-pool-payload-hidratacao-e-fronteira.test.ts`) nem perder a proteção contra duplicatas na fila de espera do evento.

---

## 3. Decisões Técnicas

- **`resolveRuntimeTxOptions(env)` separado de `resolveRuntimePoolConfig(env)`:** preserva 100% o contrato de default da F96 (`max: 10` quando sem env) enquanto permite dimensionar `DB_TX_MAX_WAIT_MS` (default `10_000 ms`) e configurar `DB_POOL_MAX=25`, `DB_CONN_TIMEOUT_MS=10000`, `DB_TX_MAX_WAIT_MS=15000` no container `web` do `docker-compose.yml`.
- **Paridade entre `enqueueWaitlist` (atividade) e `enqueueEventRegistration` (evento):** `classifyUniqueConflict(error) === 'already-in-event'` agora lança `RegistrationError('DUPLICATE', 'Você já está inscrito neste evento.')` em vez de cair no `catch` genérico `INTERNAL`.

---

## 4. ADRs

### ADR-565 — Timeouts Transacionais Configuráveis (`DB_TX_MAX_WAIT_MS`) e Mapeamento de `already-in-event` na Fila de Espera

- **Contexto:** Sob rajada real de 100 VUs simultâneos (`k6`), 40/4.000 requisições falharam com `P2028` por esgotamento do pool (`max: 10`, `maxWait: 5s`), e sob duplo clique 20× paralelo na fila de espera do evento, 9 requisições caíram em `INTERNAL` apesar de o banco garantir unicidade.
- **Decisão:** Introduzir `resolveRuntimeTxOptions(env)` em `src/lib/db/tenant-client.ts`, configurar `DB_POOL_MAX=25`, `DB_CONN_TIMEOUT_MS=10000` e `DB_TX_MAX_WAIT_MS=15000` no serviço `web` em `docker-compose.yml`, e mapear `already-in-event` para `RegistrationError('DUPLICATE')` dentro de `enqueueEventRegistration`.
- **Justificativa:** Comprovado empiricamente: o mesmo script `k6` (4.000 requisições / 100 VUs) caiu de **1,00% de falha (40 erros)** para **0,00% de falha (4.000/4.000 HTTP 200)**, e a rajada de duplo clique 20× passou de `1 ok / 10 DUPLICATE / 9 INTERNAL` para **`1 ok / 19 DUPLICATE / 0 INTERNAL`**.
- **Consequências:** Picos de abertura de inscrições são absorvidos por fila controlada sem erros 500 `P2028`, e duplos cliques concorrentes na fila de espera retornam sempre resposta amigável de domínio sem poluir logs de erro.

---

## 5. Lições Aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| 40/4.000 requisições HTTP 500 (`P2028`) no `k6` com 100 VUs simultâneos | `DB_POOL_MAX` no default `10` e `maxWait` hardcoded em `5.000 ms` | `resolveRuntimeTxOptions` + `DB_POOL_MAX=25` / `DB_TX_MAX_WAIT_MS=15000` no `docker-compose.yml` → **4.000/4.000 HTTP 200 (0,00% erro)** |
| 9/20 chamadas paralelas do mesmo usuário na fila de espera retornaram `INTERNAL` | `enqueueEventRegistration` tratava apenas `'retry-position'` e ignorava `'already-in-event'` | Mapeamento explícito para `RegistrationError('DUPLICATE')` → **`1 ok / 19 DUPLICATE / 0 INTERNAL`** |

---

## 6. Evidência de Verificação

```text
npm run typecheck → 0 erros
npm run lint      → 0 erros
npx vitest run tests/unit/f159-resiliencia-pico-inscricoes.test.ts tests/unit/f96-arquitetura-pool-payload-hidratacao-e-fronteira.test.ts
  → 11 passed (2 test files)

# Duplo clique 20x concorrente na fila de espera (PostgreSQL 18 real):
  → {"ok":1,"duplicate":19,"other":0,"rowsInDb":1}

# Re-teste k6 (grafana/k6 v2.4.0 · 100 VUs · 2.000 iterações · 4.000 reqs HTTP):
  → checks_succeeded: 100.00% (4000/4000) · http_req_failed: 0.00% (0/4000)
  → http_req_duration: avg=2.84s med=2.49s p(90)=4.29s p(95)=5.92s
```

---

## 7. Comandos Operacionais

```bash
npm run typecheck
npm run lint
npx vitest run tests/unit/f159-resiliencia-pico-inscricoes.test.ts tests/unit/f96-arquitetura-pool-payload-hidratacao-e-fronteira.test.ts
docker compose --profile app up -d --build web
```

---

## 8. Dívidas Técnicas

Nenhuma dívida criada nem quitada nesta fase (**36 dívidas abertas** mantidas).

---

## 9. Checklist de Aceite

- [x] `enqueueEventRegistration` mapeia `already-in-event` para `RegistrationError('DUPLICATE')`.
- [x] `withTenant` usa `resolveRuntimeTxOptions()` configurável por `DB_TX_TIMEOUT_MS` e `DB_TX_MAX_WAIT_MS`.
- [x] `docker-compose.yml` dimensiona `DB_POOL_MAX=25`, `DB_CONN_TIMEOUT_MS=10000` e `DB_TX_MAX_WAIT_MS=15000` no serviço `web`.
- [x] Re-teste `k6` (4.000 requisições / 100 VUs) validado com **0,00% de erro** e duplo clique 20× validado com **`1 ok / 19 DUPLICATE / 0 INTERNAL`**.
- [x] Documentação, `AGENTS.md` (< 64.800 bytes), `README.md` (incluindo `I8`) e `f79` atualizados.
