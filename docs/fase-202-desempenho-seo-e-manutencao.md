# FASE 202 — Desempenho, SEO e manutenção

## 1. Sumário executivo

Último pacote da auditoria. O link da instituição colado no WhatsApp saía sem imagem, o buscador recebia uma lista de
bloqueio com páginas que não existem, o editor de certificado baixava a mesma arte três vezes e alguns formulários
trocavam a linha de lugar.

| Entrega | Como ficou |
|---|---|
| Página pública compartilhada | Endereço canônico, título, descrição e imagem em toda a vitrine, com imagem padrão da Koveno (`ADR-729`) |
| `robots.txt` e mapa do site | Listas conferidas contra as pastas de rota; atividades, eventos e ajuda no mapa (`ADR-730`) |
| Senha já vazada | Recusada no cadastro, na troca e na redefinição, no site e no aplicativo (`ADR-731`) |
| Recusas da API de evento | Uma linha na trilha a cada dez minutos; chamada sem chave vira contagem (`ADR-732`) |
| Mapa do site e OAI | Guardados por cinco minutos, com limite por endereço no OAI (`ADR-733`) |
| Extrato de XP | Sem os lançamentos "+0" (`ADR-734`) |
| Arte do certificado | Servida por endereço e guardada pelo navegador, em vez de embutida três vezes (`ADR-735`) |
| Listas editáveis | Remover o critério 1 remove o critério 1; "um por linha" aceita Enter (`ADR-736`) |
| Textos | Tipo de certificado, papel e situação em português; nenhuma fase citada em tela pública |
| Agenda | "Levar para o calendário" só no que ainda não terminou |
| CI | Ações presas pela impressão do código, não pela etiqueta |

### Números da fase

| Medida | Antes | Depois |
|---|---|---|
| Cópias da arte dentro do HTML do editor de certificado | 3 | **0** |
| Páginas públicas da vitrine sem canônico ou sem imagem | home, `/eventos`, instituição, lista de eventos, atividade, `/para-instituicoes` | **nenhuma** |
| Rotas inexistentes no `robots.txt` | 6 | **0** |
| Linhas na trilha por 100 chamadas sem chave | 100 | **0** |
| Testes Vitest | 6484 | **6513** |
| Testes E2E | 678 | **682** |
| Migrações | — | nenhuma |

---

## 2. O problema mais difícil: guardar a arte sem mostrar a errada

Tirar a arte de dentro do HTML é simples: a tela passa a apontar para um endereço. O ganho só existe se o navegador
guardar a imagem, e aí mora o risco: quem troca a arte continuaria vendo a antiga.

A primeira versão usava a chave do arquivo no armazenamento como versão. Ela **não muda** quando a arte é trocada, porque
cada modelo grava sempre no mesmo lugar. O erro apareceu na leitura do serviço, antes de ir para um teste. A versão
passou a ser o começo do SHA-256 do **conteúdo**, que o modelo já guardava.

A rota ainda confere a versão pedida. Só o endereço da arte atual pode ser guardado; um endereço antigo responde com a
arte de hoje e pede para não guardar.

---

## 3. Decisões técnicas

- **Uma função para os metadados.** No Next, a página que declara o próprio `openGraph` descarta o do layout inteiro. Cada
  tela teria de lembrar de repetir nome do site, idioma e imagem.
- **O canônico da lista guarda aba e página.** Busca e filtro apontam para a lista: são recortes dela.
- **`robots.txt` com fim de segmento.** A regra casa por prefixo. `/t/*/palestrante` esconderia as páginas públicas dos
  palestrantes.
- **Senha conferida no gancho da biblioteca de login**, e não nas telas, porque o aplicativo chama a mesma API direto.
- **Descartado: o plugin pronto do Better Auth.** Com o serviço fora do ar, ele responde erro 500 e ninguém se cadastra.
- **Descartado: dar identidade a toda lista.** Quando o valor vem do estado do dono da lista, ou a lista é desenho fixo, a
  posição basta. Esses 15 arquivos estão numa exceção escrita, que só pode diminuir.
- **Os serviços grandes não foram divididos.** A própria auditoria recomenda dividir quando a área for mexida.

---

## 4. ADRs

### ADR-729 — Metadados públicos saem de uma função

- **Contexto:** seis páginas da vitrine sem canônico ou sem imagem de compartilhamento.
- **Decisão:** `publicPageMetadata` monta título, descrição, canônico, Open Graph e cartão. Sem capa, usa
  `public/compartilhar-koveno.png` (1200 × 630).
- **Justificativa:** o objeto completo num lugar só não depende da memória de quem cria a tela.
- **Consequências:** convites e links por código ganharam `noindex`. Uma catraca reprova página sem título.

### ADR-730 — A lista de bloqueio é conferida contra as rotas

- **Contexto:** `/entrar` e `/cadastro` bloqueados sem existir, e telas do painel esquecidas.
- **Decisão:** as listas ficam no domínio, e um teste as compara com as pastas de `src/app`.
- **Justificativa:** lista digitada envelhece calada.
- **Consequências:** tela nova do painel sem decisão reprova o teste. `/organizacoes` fica fora do mapa porque redireciona.

### ADR-731 — Senha vazada é recusada, com falha aberta

- **Contexto:** a única exigência era o tamanho.
- **Decisão:** consulta por faixa ao Have I Been Pwned. Saem 5 dos 40 caracteres do SHA-1; a comparação é local.
- **Justificativa:** é a proteção mais barata contra o uso de senha roubada em outro site.
- **Consequências:** serviço fora do ar aceita a senha e conta em `password_breach_check_failures_total`. Ligada em
  produção por `BREACH_CHECK_ENABLED`; desligada em desenvolvimento e teste. Consta no inventário de privacidade.

### ADR-732 — A trilha guarda a recusa que diz algo

- **Contexto:** cada chamada recusada gravava uma linha, e a trilha não tem expurgo.
- **Decisão:** chave trocada, revogada ou configuração quebrada: uma linha por evento e motivo a cada dez minutos. O resto
  vira `event_api_refusals_total`.
- **Justificativa:** a instituição precisa saber que alguém insiste com uma chave errada, não quantas vezes.
- **Consequências:** o volume passa a ser lido nas métricas.

### ADR-733 — Mapa do site e OAI global guardados por cinco minutos

- **Contexto:** cada visita anônima percorria todas as instituições.
- **Decisão:** cache no Redis, derrubado ao publicar ou retirar evento e anais, e 60 chamadas por minuto por endereço no
  OAI.
- **Justificativa:** o custo cresce com o número de instituições, e quem chama não se identifica.
- **Versão lida antes da busca:** o cache público gravava com a versão lida depois de buscar os dados. Publicar no meio
  de uma leitura guardava a página antiga como nova por até um minuto. Vale para vitrine, diretório, chamadas e API.
- **Consequências:** atividade nova pode levar até cinco minutos para entrar no mapa. No banco de demonstração o tempo de
  resposta não mudou de forma visível: com duas instituições, a leitura já era rápida.

### ADR-734 — O extrato esconde o lançamento zero

- **Contexto:** o prêmio de sorteio grava um lançamento de valor zero, que aparecia como "+0".
- **Decisão:** a lista e a contagem ignoram o zero. O banco não muda.
- **Justificativa:** ele não altera o saldo de ninguém, e a chave do fato continua gravada.
- **Consequências:** lista e contagem usam o mesmo filtro, então a paginação confere.

### ADR-735 — A arte do certificado tem endereço na tela

- **Contexto:** a arte ia embutida no palco e nas duas prévias.
- **Decisão:** `GET .../modelos/<id>/arte?v=<versão>`, com a permissão de quem edita e cache só do navegador.
- **Justificativa:** uma imagem baixada uma vez, em vez de três cópias em cada abertura.
- **Consequências:** o certificado emitido continua com a arte dentro do arquivo: ele não pode depender de endereço.

### ADR-736 — Linha editável tem identidade, e o lint cobra

- **Contexto:** 49 listas com chave pela posição, uma delas com defeito visível.
- **Decisão:** rubrica e autoria usam identidade própria. O lint reprova chave por posição e promessa solta, com 15 arquivos
  de exceção justificada.
- **Justificativa:** o defeito só aparece quando alguém remove uma linha do meio.
- **Consequências:** o lint passou a ler os tipos do projeto e ficou mais demorado.

---

## 5. Lições aprendidas

| Sintoma | Causa raiz | Correção |
|---|---|---|
| Remover o 1º critério da rubrica apagava o último | A tela guardava só a quantidade de linhas | Cada linha tem identidade, e a soma dos pesos é refeita |
| Enter não abria linha nova em "Uma entrega por linha" e "Opções" | A caixa era remontada da lista já limpa | `OnePerLineTextarea` guarda o texto digitado |
| Pergunta nova da pesquisa podia herdar respostas de uma removida | O identificador era a quantidade de perguntas | Identificador que nunca se repete |
| A versão da arte não mudaria ao trocar a arte | A chave do objeto é fixa por modelo | Versão pelo conteúdo |
| Página recém-publicada aparecia sem os blocos, às vezes (E2E) | Corrida no cache público, anterior à fase | Versão lida antes da busca, com teste que falha sem a correção |
| Aba "Programação" ausente numa rodada do E2E | Hipótese mais provável: a fixture grava direto no banco e uma leitura no meio dela ficou no cache | A fixture invalida o cache ao terminar |
| Texto digitado na busca rápida se perdia no E2E | O teste digitava antes de o campo receber o foco | O teste espera o foco |
| O nome da variável reprovou na conferência de produção | A regra proíbe `PASSWORD` com valor padrão | Virou `BREACH_CHECK_ENABLED` |

---

## 6. Evidência de verificação

Saída real, em 22/12/2026. O E2E rodou contra a imagem com o código final.

```text
npm run lint                   exit 0
npm run typecheck (os dois)    exit 0
npm test                       Test Files  486 passed (486) · Tests  6513 passed (6513) · 331.66s
build da imagem                Compiled successfully in 12.8s
npm run db:verify              exit 0
npm run db:verify:isolation    exit 0
npm run db:partitions          exit 0
npm run test:e2e (3 workers)   682 passed (8.8m)
```

O E2E ficou verde na terceira rodada completa. A primeira teve 2 falhas (680 passando) e a segunda, 3 (679 passando), em testes
diferentes. Uma levou ao defeito real do cache descrito na seção 5; outra era do próprio teste da busca rápida. A falha do
`f108` (espera de rede ociosa em `/eventos`) não se repetiu e ficou sem causa confirmada.

---

## 7. Comandos operacionais

```bash
npx vitest run --project unit catracas f202                           # robots, metadados, senha, catracas
npx vitest run --project componentes f202                             # rubrica, um por linha, autoria
npx vitest run --project integration f202                             # arte, extrato, mapa, recusas, cadastro
npx playwright test tests/e2e/f202-desempenho-seo-e-manutencao.spec.ts
# Desligar a conferência de senha vazada: BREACH_CHECK_ENABLED=false no ambiente da web
```

---

## 8. Dívidas técnicas e pontos de atenção

- **E100 declarada:** revisar as mensagens do cadastro depende do domínio de e-mail verificado.
- **O servidor precisa alcançar `api.pwnedpasswords.com`.** Sem saída para a internet, a senha é aceita e a métrica sobe.
- **As ações do CI não se atualizam sozinhas.** A versão está no comentário ao lado de cada impressão.
- **A senha de teste antiga continua no histórico do repositório** e como padrão do script de contas, que se recusa a rodar
  em produção.

---

## 9. Checklist de aceite

- [x] P1-14 e P2-20: canônico, imagem, títulos, `robots.txt` e mapa do site
- [x] P1-15: arte do certificado fora do HTML
- [x] P2-1 e P2-2: recusas da API e custo do mapa e do OAI
- [x] P2-3 e P2-5: guia sem senha e ações do CI presas
- [x] P2-4: senha vazada recusada; mensagem do cadastro registrada como dívida, por decisão
- [x] P2-6 a P2-9: rótulos, textos, extrato e agenda
- [x] P2-16: sobras de teste apagadas do banco local
- [x] P2-21: identidade de linha e regras de lint
- [x] Guias da ajuda atualizados
