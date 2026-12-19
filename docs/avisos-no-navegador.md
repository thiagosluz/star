# Avisos no navegador (Web Push)

O que aparece no sino chega também ao navegador de quem usa o site sem o app, mesmo com o site
fechado. É o mesmo mecanismo dos [avisos no celular](notificacoes-no-celular.md), com outra
entrega: aqui não há Firebase nem conta em serviço nenhum.

## Onde funciona

| Navegador | Recebe? |
|---|---|
| Chrome, Edge e Firefox no computador | Sim, com o navegador em execução |
| Chrome e Firefox no Android | Sim |
| Safari no Mac | Sim |
| iPhone e iPad (iOS 16.4 ou mais novo) | Só com o site na Tela de Início: regra da Apple |

Em produção, o site precisa estar em HTTPS. Em `localhost` funciona sem.

## Como ligar

1. Gere a chave, uma vez por ambiente:

   ```powershell
   node -e "console.log(require('crypto').generateKeyPairSync('ec',{namedCurve:'P-256'}).privateKey.export({format:'jwk'}).d)"
   ```

2. No `.env` do servidor: `WEB_PUSH_PRIVATE_KEY=` e cole. É segredo, e não é a mesma coisa que a
   chave do Firebase: cada canal liga e desliga sozinho.
3. Aplique a migração `20261218210000_avisos_no_navegador` (`npm run db:migrate:deploy`).
4. Recrie os dois serviços: `docker compose --profile app up -d web worker`. O `web` registra os
   navegadores e o `worker` envia, então a variável precisa chegar aos **dois**.

`APP_URL` precisa ser o endereço `https://` do site: ele vai na assinatura, como contato. O
`worker` precisa alcançar, pela porta 443, `fcm.googleapis.com`, `*.push.services.mozilla.com`,
`*.notify.windows.com` e `*.push.apple.com`.

**Trocar a chave** não exige nada das pessoas: cada navegador se inscreve de novo quando ela volta
ao site. Até lá, ele fica sem avisos.

## O que a pessoa vê

- **No sino:** "Receber avisos neste navegador?". A pergunta do navegador só aparece depois do
  clique, porque quem recusa ali só volta atrás pelas configurações.
- **Em Minha conta:** liga e desliga quando quiser, inclusive depois do "Agora não".
- **No clique do aviso:** abre a página do fato; com vários de uma vez, abre o painel.
- **Quem recebe no app** não recebe também aqui.

## Como funciona

| Parte | Onde |
|---|---|
| Convite e opção | `src/components/notifications/browser-alerts.tsx` |
| Inscrição no navegador | `src/components/notifications/browser-alerts-client.ts` |
| Quem mostra o aviso | `public/avisos-sw.js` (não guarda páginas nem muda a navegação) |
| Registro | `src/app/actions/browser-alert-actions.ts` → `device-service.ts` |
| Cifra, assinatura e envio | `src/lib/platform/push/web-push-client.ts` |
| Rotina, de 2 em 2 minutos | `push-notifications`, a mesma do celular |

- **O registro é da sessão.** Sair da conta, trocar a senha ou passar 7 dias sem entrar o apaga. Se
  a mesma pessoa entra de novo no mesmo navegador, os avisos religam sozinhos.
- **Computador compartilhado:** outra conta não herda nada, e o registro de quem estava antes é
  apagado.

## Como testar

1. Entre no site como participante, abra o sino e clique em **Receber avisos**.
2. Mande um recado para essa conta pelo painel. O aviso chega em até 2 minutos.

| Sintoma | O que conferir |
|---|---|
| O convite não aparece no sino | a variável não chegou ao `web`; ou a pessoa já ligou, clicou em "Agora não" ou recebe no app |
| "O navegador está bloqueando" | a permissão foi recusada, ou é janela anônima |
| O navegador diz que ligou e nada chega | a variável não chegou ao `worker`; no Windows, confira também o "Não incomodar" |
| `HTTP_403` no log do `worker` | o navegador foi inscrito com outra chave: abra o site nele |

**Conferido em 18/12/2026**, no Chrome para Windows, com entrega real pelo serviço do Google: aviso com
o site fechado, endereço do clique, sair e entrar de novo, troca de conta no mesmo navegador e
desligar em Minha conta. Só com recados; Edge, Firefox e Safari não foram testados.

Num Chrome recém-instalado, a primeira inscrição pode travar: o site desiste em 8 segundos e tenta
até três vezes.

## ADR-695 — Web Push padrão, e não o Firebase, no navegador

**Contexto.** Parte do público usa só o site. O Firebase já entrega no app e também tem versão web.

**Decisão.** O servidor fala direto com o serviço de cada navegador (RFC 8291 e RFC 8292), com a
criptografia do próprio Node. O navegador entra em `mobile_devices`, com `platform = 'web'`: a posse
por sessão, a trava contra repetição e a rotina já estavam prontas ali.

**Alternativas.** O Firebase na web carregaria scripts do Google nas páginas, afrouxaria a política
de conteúdo e deixaria o texto legível para ele. A biblioteca `web-push` faria o envio, ao custo de
mais dependências para uma cifra e uma assinatura.

**Consequências.** O endereço de entrega vem do navegador, e o servidor faz um POST nele: por isso só
são aceitos os serviços conhecidos. Navegador novo, com serviço próprio, precisa entrar na lista de
`web-push-client.ts`.

## Limites conhecidos

- Quem liga os avisos em dois endereços do site no mesmo navegador (o da plataforma e o domínio
  próprio da instituição) recebe o mesmo aviso duas vezes: para o navegador, são dois sites.
- A equipe não é avisada das respostas dos participantes; só o sino mostra.
- iPhone não foi testado: exige aparelho de verdade e o site em HTTPS.
