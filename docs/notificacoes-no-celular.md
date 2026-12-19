# Notificações no celular (Firebase Cloud Messaging)

O que aparece no sino também toca no celular de quem usa o app `koveno-mobile`. O Google
entrega, no plano gratuito (Spark). Só Android por enquanto. Para quem usa só o site, veja
[avisos no navegador](avisos-no-navegador.md).

## Como ligar

O servidor usa uma **conta de serviço** do Firebase. Ela é segredo: dá permissão para enviar
avisos a todos os aparelhos. Fica só no `.env` do servidor, nunca no Git, em chat ou em e-mail.

1. No [console do Firebase](https://console.firebase.google.com): engrenagem → **Configurações do
   projeto** → **Contas de serviço** → **Gerar nova chave privada**. Baixa um arquivo `.json`.
   O trecho de código em Node.js que a tela mostra não é usado aqui.
2. Copie o arquivo para a área de transferência já em base64, numa linha só (PowerShell):

   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("CAMINHO\DO\ARQUIVO.json")) | Set-Clipboard
   ```

3. No `.env`: `FIREBASE_SERVICE_ACCOUNT=` e cole, numa linha só e uma vez só. Apague o `.json`
   baixado e esvazie a lixeira: a chave dá permissão de administrador no projeto do Firebase.
4. Recrie `web` e `worker` para lerem o `.env`: `docker compose --profile app up -d web worker`.
5. O app precisa do `google-services.json` do **mesmo projeto**: veja `docs/notificacoes.md` no
   `koveno-mobile`.

Para conferir: `/superadmin/rotinas` → **Avisos no celular e no navegador**. Com a chave errada, a rotina
aparece como falha e diz o motivo. Para desligar, esvazie a variável e recrie os dois serviços.

### Na produção

Repita os passos 3 e 4 no `.env` do servidor. Antes, aplique a migração
`20261218200000_notificacoes_push` (`npm run db:migrate:deploy`). A variável tem que chegar aos
**dois** serviços: o `web` registra os aparelhos e o `worker` envia. O `worker` precisa alcançar
`oauth2.googleapis.com` e `fcm.googleapis.com` pela porta 443.

Vazou a chave? Google Cloud → IAM → Contas de serviço → apague a chave e gere outra.

## Como funciona

| Parte | Onde |
|---|---|
| O app registra o aparelho | `POST/DELETE /api/mobile/v1/aparelhos` |
| Aparelhos e avisos já dados | `mobile_devices`, `push_deliveries` (plataforma, sem acesso da role de runtime) |
| Rotina, de 2 em 2 minutos | `push-notifications` → `src/lib/platform/push/push-sweep.ts` |
| Envio | `src/lib/platform/push/fcm-client.ts` (API HTTP v1, sem SDK) |
| Texto e janela | `src/domain/communication/push-rules.ts` |

- **Sem a chave, nada acontece:** nenhum aparelho é guardado e a rotina não registra execução.
- **O aparelho é da sessão.** Trocar a senha, "sair dos outros aparelhos" ou encerrar a conta
  apaga o registro em cascata.
- **O celular é de uma conta só.** Outra pessoa entra no mesmo aparelho e toma o lugar; ela não
  recebe nada de antes de entrar.
- **Não avisa** o que a pessoa já viu no sino, nem fato com mais de 2 horas.

## Como testar

1. Entre no app com uma conta de participante e toque em **Ativar avisos**.
2. Feche o app ou deixe em segundo plano. Com ele aberto, o aviso vira uma faixa dentro do app.
3. Mande um recado para essa conta pelo painel. O aviso chega em até 2 minutos.

| Sintoma | O que conferir |
|---|---|
| O app não pergunta nada | a build saiu sem o `google-services.json`, ou a pessoa já respondeu (chave em **Eu**) |
| Rotina "Nunca rodou" | a variável não chegou ao `worker`: recrie o contêiner |
| Rotina em falha | chave inválida ou revogada: o motivo aparece no histórico |
| Rotina em dia, com 0 enviados | o aparelho não está registrado, ou a pessoa já abriu o sino depois do fato |
| Avisa uns e não outros | o `google-services.json` e a chave são de projetos diferentes |

**Conferido em 18/12/2026**, com o Firebase de verdade e um emulador Android: aviso em segundo
plano, com o app aberto e com o app encerrado; toque abrindo os recados; desligar e religar
tirando e devolvendo o aparelho. Só com recados: os outros tipos têm teste automático, mas não
foram enviados a um aparelho.

## ADR-693 — Os avisos saem da leitura do sino, e não de cada fluxo

**Contexto.** O sino não tem tabela: lê os fatos onde eles nascem (FASE 176).

**Decisão.** Uma rotina lê o MESMO sino das pessoas com aparelho registrado e fato recente. O par
aparelho + fato é gravado antes do envio; instabilidade devolve a vez, e a próxima passada tenta.

**Alternativas.** Disparar em cada fluxo seria imediato, mas recria a lista paralela que a FASE 176
evitou, e o primeiro fluxo novo sem disparo ficaria mudo no celular. O `firebase-admin` faria o
envio ao custo de dezenas de pacotes para duas chamadas HTTP.

**Consequências.** Até 2 minutos de atraso. Se o processo morre entre gravar e enviar, aquele aviso
se perde: ele continua no sino, e tocar duas vezes seria pior.

## ADR-694 — O texto é genérico e o consentimento é pedido pelo app

**Contexto.** O aviso passa pelos servidores do Google e aparece na tela bloqueada. O Android até a
versão 12 não pergunta nada, e quem já liberou os lembretes não veria pergunta nova.

**Decisão.** O aviso leva o tipo do fato e o id interno da instituição; nunca assunto, nome ou
título. O app pergunta antes de registrar o aparelho. O inventário de dados ganhou a linha, e a
versão subiu para `2026.12-v2`.

**Consequências.** O aviso de cookies volta a aparecer uma vez para todo mundo, como em toda
mudança do inventário.

## Limites conhecidos

- O resultado de submissão manda a pessoa ao site: o app não tem essa tela.
- A equipe não é avisada das respostas dos participantes; só o sino do site mostra.
- iPhone: falta a chave da Apple. O servidor já aceita `ios`.
