/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  E2E — ACESSIBILIDADE (dívida H5)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE ESTE ARQUIVO EXISTE
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O projeto tem sistema de design, testes de unidade e 166 testes E2E — e nenhum
 *  deles perguntava se a tela pode ser USADA por quem navega por teclado, por leitor
 *  de tela ou com baixa visão. O `docs/design-system.md` recomenda a varredura desde
 *  a FASE 2 e ela nunca existiu: acessibilidade sem catraca vira intenção, e
 *  intenção não sobrevive à pressa de uma fase.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O QUE A VARREDURA REPROVA — E O QUE ELA NÃO REPROVA
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Roda o `axe-core` no HTML que o servidor entregou (já hidratado) e **reprova** em
 *  impacto `critical` e `serious` — o que impede alguém de usar a tela. `moderate` e
 *  `minor` NÃO reprovam: viraria uma lista de preferências que ninguém lê, e o
 *  objetivo aqui é o portão, não o relatório.
 *
 *  As tags são as do padrão **WCAG AA (2.0, 2.1 e 2.2)**. `best-practice` fica de
 *  fora de propósito (ordem de títulos, região): não impede o uso, e misturar
 *  recomendação com requisito é o caminho mais rápido para alguém desligar o teste.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A MENSAGEM DO ERRO DIZ O QUE CORRIGIR
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Falha de acessibilidade sem o seletor é meia informação: quem lê o CI precisa
 *  saber QUAL regra, em QUAL elemento e o que a regra espera. O helper monta isso
 *  (id, impacto, descrição, seletores e o link da regra) em vez de despejar o JSON
 *  do axe.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  NENHUMA ISENÇÃO GENÉRICA — A ISENÇÃO É POR NÓ, NÃO POR REGRA
 *  ─────────────────────────────────────────────────────────────────────────────
 *  `disableRules('color-contrast')` calaria a regra INTEIRA, inclusive num texto
 *  cinza que ninguém consegue ler. O que existe aqui é isenção **por elemento**: só
 *  o nó que usa o token de aviso é dispensado, e qualquer OUTRA falha de contraste
 *  continua reprovando o build. A isenção também é CONTADA e impressa — dívida
 *  silenciosa é dívida esquecida.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  RUN_ID,
  cleanupRun,
  createActivity,
  createEvent,
  createRoom,
  createTenant,
  e2eDb,
  grantPlatformRole,
  grantRole,
  linkUser,
  openDetails,
  signInWithPassword,
} from './helpers';
import { createDemand } from '../../src/lib/events/demand-service';
import { applyRegistrationFormOperationOnEvent } from '../../src/lib/admin/registration-form-service';
import {
  createEventApiKey,
  updateEventApiSections,
} from '../../src/lib/api/event-api-key-service';
import { saveCall, setCallPublished } from '../../src/lib/proposals/call-service';
import { applyCallResultAction } from '../../src/lib/proposals/call-result-service';
import { reportPublicProfile } from '../../src/lib/profile/profile-report-service';
import { favoriteActivity } from '../../src/lib/events/agenda-service';
import { invalidatePublicEventCache } from '../../src/lib/cache/public-read-cache';
import {
  publishTenantPublicPage,
  saveTenantPublicPageDraft,
} from '../../src/lib/tenancy/tenant-public-page-write-service';
import {
  unsubscribePerson,
  unsubscribeUrlFor,
} from '../../src/lib/communication/unsubscribe-service';

const PASSWORD = 'senha-forte-e2e-2026';
const TENANT_LABEL = 'acessibilidade';

/** Só o que IMPEDE o uso da tela reprova (ver o cabeçalho). */
const IMPACTOS_REPROVADOS = ['critical', 'serious'] as const;

/**
 * Isenções — por ELEMENTO e com o motivo medido.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  A DÍVIDA DO TOKEN DE AVISO FOI PAGA (FASE 52) — E ESTA LISTA ESTÁ VAZIA
 * ─────────────────────────────────────────────────────────────────────────────
 *  A varredura da FASE 50 mediu, aqui mesmo, que `text-warning-strong` (`#d97706`)
 *  dava **2,89:1** sobre `bg-warning-soft` (`#fff2e4`) e 4,15:1 sobre a superfície
 *  escura do telão: um valor único não serve às duas superfícies, e por isso estes
 *  nós foram isentos enquanto o token não fosse separado.
 *
 *  Ele foi separado — `warning-strong` (`#92400e`) para painéis claros e
 *  `warning-strong-on-dark` (`#fcd34d`) para o telão, ambos presos por teste em
 *  `tests/unit/f52-warning-contrast.test.ts`. **Não há mais nada isentado**: qualquer
 *  violação de `color-contrast`, em qualquer nó, reprova o portão.
 *
 *  A lista e o teto continuam existindo porque o mecanismo é bom: isenção por NÓ (e
 *  nunca `disableRules`, que calaria a regra inteira), com o motivo medido escrito ao
 *  lado. Quem precisar isentar algo no futuro passa a ter onde declarar — e o teto de
 *  duas linhas obriga a justificar.
 */
const ISENCOES: readonly { id: string; classeAncestral: string; motivo: string }[] = [];

/** Teto das isenções: passar disso deixou de ser exceção e virou configuração. */
const MAX_ISENCOES = 2;

interface NodeResumo {
  alvo: string;
  html: string;
}

interface ViolacaoResumo {
  id: string;
  impacto: string;
  ajuda: string;
  descricao: string;
  url: string;
  nodes: NodeResumo[];
}

/**
 * A MESMA tela, no modo escuro, só o contraste (FASE 168 · ADR-586).
 *
 * O portão media o claro e três telas escuras; foi por isso que `text-primary` a 1,3:1
 * ficou no ar. Trocar a classe no cliente (em vez de recarregar com cookie) cobre TODAS
 * as telas do arquivo sem dobrar a suíte. A página da instituição fica de fora: a paleta
 * dela vem do servidor já no modo do visitante, e a troca no cliente mediria uma mistura
 * que ninguém vê — o escuro dela é medido nos cenários com cookie.
 */
async function expectDarkContrast(page: Page, tela: string): Promise<void> {
  const original = await page.evaluate(() => {
    const root = document.documentElement;
    const before = { dark: root.classList.contains('dark'), tema: root.dataset.tema ?? null };
    root.classList.add('dark');
    root.dataset.tema = 'escuro';
    return before;
  });

  if (original.dark) return;

  const resultado = await new AxeBuilder({ page })
    .withRules(['color-contrast'])
    .exclude('[data-theme-mode]:not(.ef-theme)')
    .analyze();

  await page.evaluate((before) => {
    const root = document.documentElement;
    root.classList.remove('dark');
    if (before.tema === null) delete root.dataset.tema;
    else root.dataset.tema = before.tema;
  }, original);

  const falhas = resultado.violations.flatMap((violacao) =>
    violacao.nodes.map((node) => `${node.target.join(' ')} — ${node.any[0]?.message ?? ''}`),
  );

  expect(falhas, `contraste no modo ESCURO em "${tela}"`).toEqual([]);
}

/**
 * Varre a tela atual e reprova o que impediria alguém de usá-la.
 *
 * Devolve também quantos NÓS foram isentos, para o relatório do CI dizer o tamanho da
 * dívida em vez de escondê-la.
 */
async function expectNoCriticalViolations(page: Page, tela: string): Promise<{ isentos: number }> {
  /**
   * ─────────────────────────────────────────────────────────────────────────────
   *  A VARREDURA ESPERA O MOVIMENTO PARAR (FASE 50)
   * ─────────────────────────────────────────────────────────────────────────────
   *  O axe lê a cor COMPUTADA de cada nó. No meio de uma transição de `opacity` ou de
   *  uma animação de entrada, o valor lido é o do instante — e a mesma tela passa numa
   *  execução e reprova na seguinte (aconteceu: a varredura do diretório reprovou uma
   *  vez e passou nas outras duas). Não era violação: era corrida.
   *
   *  `reducedMotion: 'reduce'` usa o caminho que o PRÓPRIO produto tem para movimento
   *  reduzido (o CSS do projeto já o respeita), e o estilo desliga transições e
   *  animações que o app não cobre. O portão não fica mais frouxo: fica determinístico
   *  — violação de contraste que exista de verdade continua reprovando.
   */
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addStyleTag({
    content: '*, *::before, *::after { animation: none !important; transition: none !important; }',
  });

  /**
   * ─────────────────────────────────────────────────────────────────────────────
   *  E ESPERA O DOM PARAR DE MUDAR (FASE 50)
   * ─────────────────────────────────────────────────────────────────────────────
   *  A segunda metade da corrida: com a máquina sob carga, o axe analisava a página
   *  ENQUANTO o React ainda trocava o conteúdo que veio por streaming — e reprovava
   *  regra de um DOM que não é o que a pessoa vê. O sintoma era o pior possível: a
   *  MESMA tela passando três vezes e falhando na quarta.
   *
   *  `MutationObserver` com 120 ms de silêncio é a espera determinística: continua
   *  assim que o DOM para, e não "espera 2 segundos para ver se resolve". As fontes
   *  entram junto porque o layout depende delas.
   */
  await page.waitForLoadState('load');
  await page.evaluate(async () => {
    await document.fonts?.ready;

    await new Promise<void>((resolve) => {
      let timer = window.setTimeout(() => {
        observer.disconnect();
        resolve();
      }, 120);

      const observer = new MutationObserver(() => {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          observer.disconnect();
          resolve();
        }, 120);
      });

      observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        characterData: true,
      });
    });
  });

  const resultado = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();

  await expectDarkContrast(page, tela);

  const reprovadas: ViolacaoResumo[] = [];
  let isentos = 0;

  for (const violacao of resultado.violations) {
    if (!(IMPACTOS_REPROVADOS as readonly string[]).includes(violacao.impact ?? '')) continue;

    const isencao = ISENCOES.find((item) => item.id === violacao.id);
    const nodes = violacao.nodes.map((node) => ({
      alvo: node.target.map((alvo) => String(alvo)).join(' '),
      html: node.html,
    }));

    /**
     * A isenção olha para o ELEMENTO e seus ANCESTRAIS no navegador, e não para o HTML
     * do próprio nó: quem falha é o `<p>` interno, e a cor vem de um invólucro com o
     * token (`text-warning-strong`) — o HTML do nó não traz a classe, e casar por texto
     * deixaria a isenção sem efeito (foi o primeiro erro desta varredura).
     */
    const restantes = isencao
      ? (
          await Promise.all(
            nodes.map(async (node) => {
              const seletor = node.alvo.split(' >>> ').pop() ?? node.alvo;
              const herdado = await page
                .evaluate(
                  (dados) => {
                    try {
                      const elemento = document.querySelector(dados.seletor);
                      return Boolean(elemento?.closest('.' + dados.classe));
                    } catch {
                      return false;
                    }
                  },
                  { seletor, classe: isencao.classeAncestral },
                )
                .catch(() => false);

              return herdado ? null : node;
            }),
          )
        ).filter((node): node is NodeResumo => node !== null)
      : nodes;

    isentos += nodes.length - restantes.length;

    if (restantes.length === 0) continue;

    reprovadas.push({
      id: violacao.id,
      impacto: violacao.impact ?? 'desconhecido',
      ajuda: violacao.help,
      descricao: violacao.description,
      url: violacao.helpUrl,
      nodes: restantes,
    });
  }

  if (isentos > 0) {
    /**
     * O aviso fica no log de propósito: quem for corrigir a paleta precisa saber que a
     * isenção AINDA está sendo usada (e onde).
     */
    console.log(
      `[a11y] ${tela}: ${isentos} nó(s) isento(s) — dívida do token de aviso (ver ISENCOES)`,
    );
  }

  /**
   * ─────────────────────────────────────────────────────────────────────────────
   *  E O LANDMARK: EXATAMENTE UM `<main>` POR TELA (ADR-290 · FASE 60)
   * ─────────────────────────────────────────────────────────────────────────────
   *  A FASE 52 tirou o `<main>` da casca e o devolveu às páginas — e **16 páginas
   *  ficaram sem NENHUM** (a dívida I2). O `axe` não reprova landmark ausente (é boa
   *  prática, e não critério do AA), então sem esta linha a varredura ficaria VERDE
   *  numa tela sem landmark nenhum.
   *
   *  A pergunta é feita ao DOM, e nos DOIS sentidos: ZERO pega a página que não tem o
   *  seu `<main>`; DOIS pega a casca voltando a ser landmark — o defeito original
   *  (achado H5), que não pode renascer em silêncio.
   *
   *  ─────────────────────────────────────────────────────────────────────────────
   *  A RÉGUA VOLTOU A SER ESTRITA, E O CONSERTO FOI NA CAUSA (FASE 64 · fatia 5)
   * ─────────────────────────────────────────────────────────────────────────────
   *  Quando o editor da página da instituição passou a EMBUTIR a página pública
   *  inteira como prévia, o caso novo reprovou aqui com `Received: 2` — o `<main>` do
   *  editor e o da prévia. A primeira reação foi perguntar ao navegador se o elemento
   *  produz caixa (`checkVisibility()`), porque o `<main>` da prévia estava com
   *  `display: contents`. **Era um falso conserto**: `display: contents` tira a caixa,
   *  mas o nó continua na árvore de acessibilidade como região `main` em parte dos
   *  leitores de tela — a página seguia com dois "conteúdo principal".
   *
   *  A casa já tinha resolvido esse mesmo tipo de defeito pela CAUSA uma vez (foi
   *  assim na fatia 2, quando a catraca reprovou e o `<main>` saiu do ramo do
   *  fallback em vez de a catraca mudar). Aqui não foi diferente: a prévia passou a
   *  pedir `landmark="none"` ao `TenantPublicPage` e desenha um `<div>` — ela não é o
   *  conteúdo principal da tela do editor, é um pedaço do formulário.
   *
   *  Com isso a régua voltou a ser a ESTRITA: `page.locator('main')` e nada mais. Ela
   *  continua pegando, nos dois sentidos, o que sempre pegou — e sem depender de
   *  nenhuma propriedade de estilo.
   *
   *  Vem ANTES do retorno antecipado de propósito: dentro do caminho de falha, a
   *  catraca só rodaria em tela já reprovada.
   */
  await expect
    .soft(page.locator('main'), `Landmarks <main> em ${tela}: esperado exatamente 1`)
    .toHaveCount(1);

  if (reprovadas.length === 0) return { isentos };

  const detalhe = reprovadas
    .map((violacao) => {
      const alvos = violacao.nodes
        .map((node) => `      ${node.alvo}\n        <${node.html.slice(0, 180)}>`)
        .join('\n');

      return [
        `  ✗ ${violacao.id} (${violacao.impacto}) — ${violacao.ajuda}`,
        `    o que corrigir: ${violacao.descricao}`,
        `    elementos (${violacao.nodes.length}):`,
        alvos,
        `    regra: ${violacao.url}`,
      ].join('\n');
    })
    .join('\n\n');

  expect
    .soft(
      reprovadas.map((violacao) => violacao.id),
      `Acessibilidade em ${tela}: ${reprovadas.length} violação(ões) de impacto crítico/sério\n\n${detalhe}\n`,
    )
    .toEqual([]);

  return { isentos };
}

// ───────────────────────────────────────────────────────────────────────────────
//  Fixture: uma instituição com uma pessoa da equipe (a tela autenticada precisa de
//  vínculo E papel — vínculo sem papel não chega ao painel; lição da FASE 25).
// ───────────────────────────────────────────────────────────────────────────────
let tenantSlug: string;
/**
 * O `id` da instituição da fixture.
 *
 * O `createTenant` do helper devolve o `id`, mas o endereço de descadastro precisa
 * dele FORA do `beforeAll` — e guardá-lo aqui evita uma segunda leitura do banco (e
 * uma consulta a `tenant` fora do contexto de instituição) no meio do caso.
 */
let tenantId: string;
let adminEmail: string;
/** O `id` da administradora — é ela que a fixture da FASE 67 inscreve na atividade. */
let adminId: string;
/** O evento do quadro de demandas (FASE 57) e a pessoa que o administra. */
let eventId: string;
/** A conta de PLATAFORMA: a fila de denúncias só abre para SuperAdmin (FASE 56 · E62). */
let superEmail: string;

/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  AS TELAS DA FASE 65 ACHAM CONTEÚDO AQUI (fatia 5)
 * ─────────────────────────────────────────────────────────────────────────────
 *  Duas telas novas entram no portão, e as duas medem MAIS quando têm o que
 *  mostrar:
 *
 *    • **"minha agenda"** (`/t/<slug>/minha-agenda`) — o resumo, as DUAS marcas
 *      (`Inscrito` × `Favorito`) e o bloco de choque de horário. Uma agenda vazia
 *      desenha uma frase e nenhum distintivo: a varredura mediria bem menos do que
 *      a tela mostra;
 *    • **a aba "Acontecendo agora"** (`?aba=agora`) — o agrupamento por sala, o
 *      cartão em curso, a barra de progresso com os atributos ARIA e os dois
 *      caminhos (crachá e balcão). Sem uma atividade cuja janela CONTÉM o agora, a
 *      aba desenha o estado vazio — e a barra, que é a peça com o `role` e o
 *      contraste medido, nem existiria no DOM.
 */
/** O evento EM CURSO: a janela dele contém o agora (é ele que hospeda a aba). */
let eventoEmCursoSlug: string;
/**
 * O evento da fixture da FASE 65 (o das duas atividades em choque) — e o dono da aba
 * "Programação", que entra no portão na FASE 66. O `slug` é o que falta para alcançar
 * a página pública: os outros casos desta tela usam o `id` (a "minha agenda" recebe
 * `?evento=<id>`), mas a página do evento é aberta pelo `slug`.
 */
let eventoSlug: string;
/** A atividade EM CURSO — começou há vinte minutos e termina em quarenta. */
let atividadeEmCursoId: string;
/** A sala onde ela acontece: é o nome do grupo na aba. */
const SALA_EM_CURSO = `Auditório A11y ${RUN_ID}`;
/** As duas atividades que DISPUTAM o mesmo horário (o choque da minha agenda). */
let atividadeLongaId: string;
let atividadeInternaId: string;

/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  AS TRÊS SUPERFÍCIES DO ENDEREÇO DA SALA ONLINE (FASE 68 · fatia 5)
 * ─────────────────────────────────────────────────────────────────────────────
 *  A fase criou o ESCRITOR da coluna e desenhou o endereço em três lugares. Cada um
 *  tem um `data-testid` próprio, e os três entram na varredura:
 *
 *   • `evento-sala-online`  — o bloco de LOCAL da página pública (`VenueBlock`);
 *   • `agora-sala-online-<id>` — o cartão do "acontecendo agora" (`NowCard`);
 *   • `atividade-sala-online`  — a página da atividade.
 *
 *  Os endereços são DISTINTOS de propósito: se um vazasse para o lugar do outro, a
 *  asserção diria QUAL vazou em vez de só acusar "tem um link ali".
 */
const ENDERECO_DO_EVENTO = `https://sala.exemplo.test/evento-${RUN_ID}`;
const ENDERECO_DA_ATIVIDADE = `https://sala.exemplo.test/atividade-${RUN_ID}`;
/** A sala em curso do evento dedicado — o grupo dela na aba é o nome desta constante. */
const SALA_ONLINE = `Sala virtual A11y ${RUN_ID}`;
const ATIVIDADE_ONLINE_TITULO = 'Oficina transmitida ao vivo';
/**
 * O EVENTO DEDICADO a estas três superfícies — em curso, com página PUBLICADA.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE UM EVENTO SÓ PARA ISSO (e não pendurar no evento em curso da F65)
 * ─────────────────────────────────────────────────────────────────────────────
 *  O bloco de LOCAL (`VenueBlock`) só é renderizado quando o evento tem PÁGINA
 *  PUBLICADA com o bloco `VENUE_MAP`: sem página, a landing cai na composição padrão
 *  (Sobre + Programação) e o bloco nem existe no DOM — a varredura passaria verde
 *  medindo uma tela em que o nó da fase não está. Publicar a página do evento da F65
 *  mudaria o layout das OUTRAS duas varreduras dele (a aba "Programação" da F66, por
 *  exemplo, mede a composição padrão) e quebraria catracas alheias ao assunto.
 *
 *  Um evento próprio, com a própria página, resolve os dois: o bloco existe, e
 *  nenhuma outra varredura muda de desenho. Ele é um SEGUNDO evento em curso na
 *  vitrine da instituição, e é por isso que os casos que contam cartões por grupo
 *  continuam presos ao evento da F65.
 */
let eventoDaSalaSlug: string;
/** A atividade em curso DESTE evento — o `agora-item-<id>` que o portão mede. */
let atividadeDaSalaId: string;

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  O EVENTO DE TEMA ESCURO (FASE 69 · a quitação da E84)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A COBERTURA QUE FALTAVA — E POR QUE ELA FALTAVA EM SILÊNCIO
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Todas as varreduras de tela do EVENTO deste arquivo mediam o **tema padrão**
 *  (`colorMode: 'light'`) com o visitante no claro — as duas metades claras. O par que
 *  a dívida E84 registrava desabava exatamente na combinação que ninguém media:
 *  **organizador escuro** com o visitante claro, onde o token de texto da PLATAFORMA
 *  (claro) era desenhado sobre a superfície escura que o organizador escolheu —
 *  **2,10:1** na `--ef-background` e **1,86:1** no `.ef-card`, contra os 4,5:1 do AA.
 *
 *  A FASE 69 consertou isso pela causa (o escopo do evento passou a republicar os papéis
 *  semânticos no modo do TEMA) e mediu o antes e o depois com o `axe`. Este caso é a
 *  metade que faltava do PORTÃO: sem ele, o defeito poderia voltar amanhã e a varredura
 *  continuaria verde, porque nenhum dos 26 casos abria um evento escuro.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE UM EVENTO PRÓPRIO (a terceira vez que esta suíte faz isso)
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Trocar o tema do evento que a F65/F66/F68 medem mudaria o desenho de QUATRO
 *  varreduras alheias ao assunto (as duas abas, o bloco de local e o "agora com sala
 *  online") — e uma delas mede justamente o contraste do rótulo de seção sobre a
 *  `--ef-background` do organizador. Um evento próprio muda UM caso e nenhum outro.
 *
 *  O evento nasce EM CURSO (de ontem a amanhã) porque a aba do "agora" só desenha
 *  atividade cuja janela contém o instante: um evento futuro desenharia o estado vazio,
 *  e o nó que a dívida media (`agora-legenda`) nem existiria no DOM.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
let eventoEscuroSlug: string;
/** A atividade em curso do evento escuro — o cartão que a varredura precisa encontrar. */
let atividadeEscuraId: string;
/** A sala dela: é o nome do grupo na aba. */
const SALA_ESCURA = `Auditório Noturno A11y ${RUN_ID}`;
const ATIVIDADE_ESCURA_TITULO = 'Mesa redonda noturna sobre avaliação';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  O CARTÃO DO RESULTADO NA TELA DE CHAMADAS (FASE 73 · fatia 3)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE ESTE CASO PRECISA EXISTIR
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A fatia entregou uma superfície NOVA na página de chamadas: `textarea` com dica e
 *  teto, `CheckboxField` por submissão (com decisão e selo), quatro botões que só
 *  existem quando a tabela legal permite, a confirmação por `<details>` e a prévia da
 *  projeção pública. Nenhum dos 30 casos abria `/administracao/eventos/<id>/chamadas`.
 *  É a mesma forma do defeito da FASE 66 (o rótulo que media 4,44:1 porque a tela onde
 *  ele mora não era medida) e da FASE 70/72: **a catraca não cobria o alvo**.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  DUAS CHAMADAS, PARA OS QUATRO GESTOS ESTAREM NO MESMO DOM
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A legalidade é do DOMÍNIO: em PARCIAL existem salvar, publicar parcial e publicar
 *  final; em FINAL existe SÓ reabrir. Nenhuma chamada mostra os quatro ao mesmo tempo
 *  — e é assim que tem de ser. A fixture cria DUAS (uma parcial e uma final) para a
 *  varredura medir os quatro botões, os dois estados e a prévia, sem inventar na tela
 *  um gesto que o domínio recusaria.
 */
let chamadaParcialId: string;
let chamadaFinalId: string;
/** A submissão já publicada no parcial — o item com o selo "já publicada". */
let submissaoParcialPublicadaId: string;
/**
 * O `slug` da chamada PARCIAL (FASE 73 · fatia 4).
 *
 * Ela também é PUBLICADA, e não só criada: a varredura da página pública da chamada
 * precisa de uma chamada no ar com resultado publicado — é o endereço que o visitante
 * anônimo abre. Sem a publicação, a página responde 404 e o portão mediria o vazio.
 */
const CHAMADA_PUBLICA_SLUG = `a11y-resultado-parcial-${RUN_ID}`;

async function signUpVia(
  api: import('@playwright/test').APIRequestContext,
  name: string,
): Promise<{ id: string; email: string }> {
  const email = `a11y.${RUN_ID}.${randomUUID().slice(0, 8)}@example.test`;

  const response = await api.post('/api/auth/sign-up/email', {
    headers: { origin: 'http://localhost:3000' },
    data: { name, email, password: PASSWORD },
  });

  if (!response.ok()) {
    throw new Error(`Falha ao cadastrar ${name}: HTTP ${response.status()} ${await response.text()}`);
  }

  const user = await e2eDb.user.findUniqueOrThrow({ where: { email }, select: { id: true } });

  return { id: user.id, email };
}

async function signInAs(page: Page, email: string): Promise<void> {
  const response = await signInWithPassword(page, { email, password: PASSWORD });

  if (!response.ok()) throw new Error(`Falha ao autenticar ${email}: HTTP ${response.status()}`);
}

/**
 * Cria um evento com a JANELA de datas pedida (FASE 64).
 *
 * O `createEvent` do helper ancora tudo em "daqui a N dias" e serve à maioria das
 * fixtures; aqui a JANELA é o que decide o grupo em que o evento aparece na página da
 * instituição ("em breve", "acontecendo agora", "edições anteriores"), então ela
 * precisa ser dita. O evento nasce pelo contexto de instituição, como todo dado de
 * tenant.
 */
/**
 * Uma chamada COM resultado, montada pelo caminho REAL (`saveCall` +
 * `applyCallResultAction`).
 *
 * Duas submissões, e só uma publicada: o `CheckboxField` precisa existir nos DOIS
 * estados (marcado e desmarcado) para a varredura medir o rótulo de cada um, e o selo
 * "já publicada" só aparece quando há publicação de verdade. O resultado parcial fica
 * com os três gestos de edição; o final, com o REABRIR — juntos, os quatro.
 *
 * A submissão é escrita direto no banco porque o formulário público da chamada e o
 * protocolo de aceite têm specs próprios (FASE 33); aqui o que importa é o CARTÃO
 * desenhado sobre dados reais.
 */
async function criarChamadaComResultado(input: {
  slug: string;
  title: string;
  final: boolean;
}): Promise<{ callId: string; publicadaId: string }> {
  const chamada = await saveCall({
    tenantId,
    eventId,
    actorId: adminId,
    kind: 'PAPER',
    slug: input.slug,
    title: input.title,
    opensAt: new Date(Date.now() - 86_400_000),
    closesAt: new Date(Date.now() + 20 * 86_400_000),
    maxSubmissionsPerAuthor: 0,
  });

  if (!chamada.ok) {
    throw new Error(`Falha ao criar a chamada do cartão de resultado: ${chamada.message}`);
  }

  const publicadaId = randomUUID();
  const naoPublicadaId = randomUUID();

  /**
   * O protocolo é único por INSTITUIÇÃO (`submissions_tenantId_protocol_key`), e as
   * duas chamadas da fixture vivem na mesma: o discriminador entra nele para as duas
   * não colidirem. O sufixo da execução evita colidir com sobra de execução anterior.
   */
  const protocoloBase = `A11Y-${RUN_ID.slice(0, 6)}-${input.final ? 'F' : 'P'}`;

  await e2eDb.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, true)`;

    for (const [id, protocol, title, status] of [
      [
        publicadaId,
        `${protocoloBase}1`,
        `Trabalho publicado da chamada ${input.slug}`,
        'ACCEPTED',
      ],
      [
        naoPublicadaId,
        `${protocoloBase}2`,
        `Trabalho ainda em avaliação ${input.slug}`,
        'UNDER_REVIEW',
      ],
    ] as const) {
      await tx.submission.create({
        data: {
          id,
          tenantId,
          eventId,
          callId: chamada.callId,
          protocol,
          title,
          abstract:
            'Resumo criado para a varredura de acessibilidade da tela de chamadas: o cartão do resultado precisa de um trabalho real.',
          keywords: ['acessibilidade', 'resultado'],
          status,
          submittedById: adminId,
          submittedAt: new Date(),
        },
      });

      await tx.submissionAuthor.create({
        data: {
          id: randomUUID(),
          tenantId,
          submissionId: id,
          userId: adminId,
          authorOrder: 1,
          isCorresponding: true,
        },
      });
    }
  });

  const conteudo = {
    texto: 'A lista dos trabalhos aprovados desta chamada está abaixo.',
    proximosPassos: 'Envie a versão final até 10 de novembro pelo formulário da chamada.',
    publicados: [publicadaId],
  };

  const parcial = await applyCallResultAction({
    tenantId,
    callId: chamada.callId,
    acao: 'PUBLICAR_PARCIAL',
    conteudo,
    actorId: adminId,
  });

  if (!parcial.ok) {
    throw new Error(`Falha ao publicar o parcial da fixture de acessibilidade: ${parcial.message}`);
  }

  if (input.final) {
    const final = await applyCallResultAction({
      tenantId,
      callId: chamada.callId,
      acao: 'PUBLICAR_FINAL',
      conteudo,
      actorId: adminId,
    });

    if (!final.ok) {
      throw new Error(`Falha ao publicar o final da fixture de acessibilidade: ${final.message}`);
    }
  }

  return { callId: chamada.callId, publicadaId };
}

async function criarEventoComJanela(input: {
  tenantId: string;
  slug: string;
  title: string;
  startsAt: Date;
  endsAt: Date;
  /** O endereço da sala online do EVENTO (FASE 68) — sem ele o bloco de LOCAL não anuncia nada. */
  onlineUrl?: string | null;
  /**
   * O TEMA do organizador (FASE 69 · E84): o `colorMode` é o que decide a rampa.
   *
   * Ele existe porque a dívida E84 só se manifesta num modo — e a varredura precisa
   * poder montar a fixture do modo que ninguém media (ver `eventoEscuroSlug`).
   */
  theme?: object;
}): Promise<string> {
  const id = randomUUID();

  await e2eDb.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${input.tenantId}, true)`;

    await tx.event.create({
      data: {
        id,
        tenantId: input.tenantId,
        slug: input.slug,
        title: input.title,
        summary: 'Evento criado para a varredura de acessibilidade da FASE 64.',
        status: 'PUBLISHED',
        modality: 'IN_PERSON',
        startsAt: input.startsAt,
        endsAt: input.endsAt,
        timezone: 'America/Bahia',
        city: 'Salvador',
        state: 'BA',
        capacity: null,
        confirmedCount: 0,
        onlineUrl: input.onlineUrl ?? null,
        registrationOpensAt: new Date(Date.now() - 86_400_000),
        registrationClosesAt: new Date(Date.now() + 30 * 86_400_000),
        theme: input.theme,
      },
    });
  });

  /** O `id` volta porque a FASE 65 pendura a atividade em curso no evento EM CURSO. */
  return id;
}

/**
 * A inscrição CONFIRMADA de alguém numa atividade — fixture direta, pelo banco.
 *
 * O caminho da tela é da fatia irmã e tem spec própria; aqui a inscrição é o FATO
 * que a varredura precisa ENCONTRAR na grade. Sem ela, "minha agenda" não teria a
 * marca `Inscrito` nem o par em choque — e o portão mediria uma tela mais pobre do
 * que a que a pessoa usa.
 */
async function inscreverNaAtividade(input: {
  tenantId: string;
  eventId: string;
  activityId: string;
  userId: string;
}): Promise<void> {
  await e2eDb.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${input.tenantId}, true)`;

    await tx.registration.create({
      data: {
        id: randomUUID(),
        tenantId: input.tenantId,
        eventId: input.eventId,
        activityId: input.activityId,
        userId: input.userId,
        status: 'CONFIRMED',
      },
    });
  });
}

test.beforeAll(async ({ playwright, baseURL }) => {
  const api = await playwright.request.newContext({ baseURL });

  try {
    const tenant = await createTenant({
      label: TENANT_LABEL,
      name: `Instituição Acessível ${RUN_ID}`,
      /** O cenário mede o diretório COM o cartão da própria fixture. */
      isPublic: true,
    });

    tenantSlug = tenant.slug;
    tenantId = tenant.id;

    const admin = await signUpVia(api, 'Administradora Acessível');
    adminEmail = admin.email;
    adminId = admin.id;

    await linkUser({ userId: admin.id, tenantId: tenant.id, kind: 'MEMBER' });
    await grantRole({ userId: admin.id, tenantId: tenant.id, role: 'ADMIN', scope: 'TENANT' });

    /**
     * ─────────────────────────────────────────────────────────────────────────────
     *  AS TELAS DA FASE 56 E DA FASE 57 ENTRAM NO PORTÃO
     * ─────────────────────────────────────────────────────────────────────────────
     *  O quadro de demandas foi varrido na FASE 50 como UMA tela (o Kanban). Ele passou
     *  a ter três vistas (FASE 57), e cada uma desenha o que a outra não desenha — eixo,
     *  barra, célula de mês. A fila de denúncias (FASE 56) tem o formulário de decisão,
     *  que é onde rótulo ausente e contraste ruim aparecem.
     *
     *  As fixtures são criadas aqui para a varredura encontrar a tela COM conteúdo: uma
     *  fila vazia e um Gantt sem barra não provam nada sobre o que a tela mostra.
     */
    const event = await createEvent({
      tenantId: tenant.id,
      slug: `acessivel-${RUN_ID}`,
      title: `Evento Acessível ${RUN_ID}`,
      status: 'REGISTRATION_OPEN',
      capacity: 100,
    });

    eventId = event.id;
    eventoSlug = `acessivel-${RUN_ID}`;

    /**
     * ═══════════════════════════════════════════════════════════════════════════════
     *  O FORMULÁRIO QUE O ORGANIZADOR MONTA ENTRA NO PORTÃO (FASE 70)
     * ═══════════════════════════════════════════════════════════════════════════════
     *
     *  ─────────────────────────────────────────────────────────────────────────────
     *  POR QUE ESTE CASO PRECISOU EXISTIR
     *  ─────────────────────────────────────────────────────────────────────────────
     *  A fase entregou uma superfície NOVA — os campos declarados na página de
     *  inscrição — e ela nasceu **fora** deste portão: nenhum dos 28 casos abria
     *  `/eventos/<slug>/inscricao`. É a mesma forma do defeito da FASE 66 (o rótulo que
     *  media 4,44:1 e sobreviveu porque a tela onde ele mora não era medida) e da FASE
     *  69 (o tema escuro, que nenhuma varredura abria): **a catraca não cobria o alvo**.
     *
     *  ─────────────────────────────────────────────────────────────────────────────
     *  OS SEIS TIPOS ENTRAM, E NÃO UM
     *  ─────────────────────────────────────────────────────────────────────────────
     *  Cada tipo da allowlist vira um CONTROLE diferente — `input` de texto, `textarea`,
     *  `<select>` de escolha, `<select>` de Sim/Não, `input type=number` e
     *  `input type=date` —, e o que o `axe` reprova muda com o controle: `label` e
     *  `select-name` são regras distintas, e o `aria-describedby` que liga ajuda e
     *  finalidade só existe em alguns. Declarar um campo só mediria um sexto da
     *  superfície que a fase criou.
     *
     *  A DECLARAÇÃO PASSA PELO SERVIÇO REAL (`applyRegistrationFormOperationOnEvent`):
     *  é o caminho da tela do organizador, e é ele que grava a lista JÁ VALIDADA em
     *  `Event.settings`. Escrever o JSON à mão mediria uma configuração que o produto
     *  não tem como produzir.
     */
    for (const campo of [
      {
        key: 'instituicao',
        label: 'Instituição de origem',
        type: 'SHORT_TEXT',
        required: true,
        help: 'Onde você estuda ou trabalha hoje.',
      },
      {
        key: 'observacoes',
        label: 'Observações para a organização',
        type: 'LONG_TEXT',
        required: false,
        purpose: 'Registrar pedidos que não cabem nas outras perguntas.',
      },
      {
        key: 'chegada',
        label: 'Horário previsto de chegada',
        type: 'SINGLE_CHOICE',
        required: false,
        options: ['Manhã', 'Tarde', 'Noite'],
      },
      {
        key: 'libras',
        label: 'Precisa de intérprete de Libras?',
        type: 'YES_NO',
        required: false,
      },
      {
        key: 'acompanhantes',
        label: 'Quantos acompanhantes virão com você',
        type: 'NUMBER',
        required: false,
        min: 0,
        max: 5,
      },
      {
        key: 'chegada_em',
        label: 'Data prevista de chegada',
        type: 'DATE',
        required: false,
      },
    ] as const) {
      const salvo = await applyRegistrationFormOperationOnEvent({
        tenantId: tenant.id,
        actorId: admin.id,
        eventId: event.id,
        operation: { kind: 'SAVE', originalKey: null, field: { ...campo } },
      });

      if (!salvo.ok) {
        throw new Error(`Falha ao declarar o campo ${campo.key}: ${salvo.message}`);
      }
    }

    /**
     * ═══════════════════════════════════════════════════════════════════════════════
     *  A TELA DA API DO ORGANIZADOR ENTRA NO PORTÃO (FASE 72 · fatia 3)
     * ═══════════════════════════════════════════════════════════════════════════════
     *
     *  ─────────────────────────────────────────────────────────────────────────────
     *  POR QUE ESTE CASO PRECISA EXISTIR
     *  ─────────────────────────────────────────────────────────────────────────────
     *  A fatia entregou uma superfície NOVA com três formulários (gerar/mostrar,
     *  revogar com confirmação, ligar/desligar seção), um bloco `<pre>` rolável, um
     *  aviso de credencial e uma documentação inteira — e nenhum dos 29 casos abria
     *  `/administracao/eventos/<id>/api`. É a mesma forma do defeito da FASE 66 (o
     *  rótulo que media 4,44:1 porque a tela onde ele mora não era medida) e da FASE
     *  70 (a página de inscrição nasceu fora do portão): **a catraca não cobria o
     *  alvo**.
     *
     *  ─────────────────────────────────────────────────────────────────────────────
     *  A CHAVE ATIVA É O QUE FAZ A TELA MOSTRAR O QUE IMPORTA
     *  ─────────────────────────────────────────────────────────────────────────────
     *  Sem chave, a tela desenha o estado vazio e NENHUM dos controles da fatia
     *  (Mostrar/Revogar, interruptores, prévias com corpo). A fixture usa o SERVIÇO
     *  REAL (`createEventApiKey` + `updateEventApiSections`) para chegar ao estado em
     *  que o organizador de fato usa a tela: chave ativa e uma seção ligada. A outra
     *  seção fica desligada de propósito, para o `axe` medir também o 404 da prévia.
     */
    const chaveDaApi = await createEventApiKey({
      tenantId: tenant.id,
      eventId: event.id,
      actorUserId: admin.id,
    });

    if (!chaveDaApi.ok) {
      throw new Error(`Falha ao gerar a chave da API da fixture: ${chaveDaApi.message}`);
    }

    const secoesDaApi = await updateEventApiSections({
      tenantId: tenant.id,
      eventId: event.id,
      actorUserId: admin.id,
      secoes: { palestrantes: true },
    });

    if (!secoesDaApi.ok) {
      throw new Error(`Falha ao ligar a seção de palestrantes da fixture: ${secoesDaApi.message}`);
    }

    /**
     * ─────────────────────────────────────────────────────────────────────────────
     *  O CARTÃO DO RESULTADO DA CHAMADA (FASE 73 · fatia 3)
     * ─────────────────────────────────────────────────────────────────────────────
     *  Uma chamada PARCIAL e uma FINAL, montadas pelo serviço real. Juntas, elas põem
     *  no DOM os quatro gestos (os três de edição do parcial e o reabrir do final), os
     *  dois estados, o selo "já publicada" e a prévia da projeção pública. Uma chamada
     *  só mediria metade da superfície — e a metade que falta é justamente a que o
     *  organizador usa quando o resultado está travado.
     */
    const chamadaParcial = await criarChamadaComResultado({
      slug: CHAMADA_PUBLICA_SLUG,
      title: `Chamada com resultado parcial ${RUN_ID}`,
      final: false,
    });

    chamadaParcialId = chamadaParcial.callId;
    submissaoParcialPublicadaId = chamadaParcial.publicadaId;

    /**
     * A PUBLICAÇÃO da chamada (FASE 73 · fatia 4): o resultado publicado não basta —
     * a chamada precisa estar no ar para a página pública existir. É o mesmo ato da
     * tela do organizador (`setCallPublished`), e é ele que faz o endereço do caso
     * público responder 200 em vez de 404.
     */
    /** Chamada científica só vai ao ar com trilha (FASE 182 · ADR-641). */
    await e2eDb.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
      await tx.track.create({
        data: { id: randomUUID(), tenantId, eventId, slug: `trilha-a11y-${RUN_ID}`, name: 'Trilha geral' },
      });
    });

    const chamadaNoAr = await setCallPublished({
      tenantId,
      eventId,
      callId: chamadaParcialId,
      actorId: adminId,
      isPublished: true,
    });

    if (!chamadaNoAr.ok) {
      throw new Error(`Falha ao publicar a chamada da varredura pública: ${chamadaNoAr.message}`);
    }

    const chamadaFinal = await criarChamadaComResultado({
      slug: `a11y-resultado-final-${RUN_ID}`,
      title: `Chamada com resultado final ${RUN_ID}`,
      final: true,
    });

    chamadaFinalId = chamadaFinal.callId;

    const hoje = new Date();
    const demandaBase = {
      tenantId: tenant.id,
      eventId: event.id,
      actorId: admin.id,
    };
    /** Uma barra que ATRAVESSA o período e vence no mês corrente. */
    await createDemand({
      ...demandaBase,
      title: 'Confirmar os crachás da portaria',
      priority: 'HIGH',
      startAt: new Date(hoje.getTime() - 2 * 86_400_000),
      dueAt: hoje,
    });

    /** Um marco: começa e vence no mesmo dia (a barra de um dia do Gantt). */
    await createDemand({
      ...demandaBase,
      title: 'Imprimir a lista de presença',
      startAt: new Date(hoje.getTime() - 86_400_000),
      dueAt: new Date(hoje.getTime() + 5 * 86_400_000),
    });

    /** Sem prazo nenhum: é a faixa "sem data" das duas vistas. */
    await createDemand({
      ...demandaBase,
      title: 'Revisar o texto de abertura',
    });

    /** A conta de plataforma e UMA denúncia na fila (o formulário de decisão). */
    const superAdmin = await signUpVia(api, 'SuperAdmin Acessível');
    superEmail = superAdmin.email;
    await grantPlatformRole({ userId: superAdmin.id });

    await e2eDb.user.update({
      where: { id: admin.id },
      data: { publicHandle: `acessivel-${RUN_ID}` },
    });

    await reportPublicProfile({
      tenantId: tenant.id,
      reporterUserId: superAdmin.id,
      username: `acessivel-${RUN_ID}`,
      category: 'SPAM',
      details: 'Denúncia criada pela varredura de acessibilidade para a fila ter conteúdo.',
    });

    /**
     * ─────────────────────────────────────────────────────────────────────────────
     *  A PÁGINA PÚBLICA DA INSTITUIÇÃO ENTRA NO PORTÃO (FASE 64)
     * ─────────────────────────────────────────────────────────────────────────────
     *  A FASE 64 deu à instituição uma página própria em `/t/<slug>` (capa, identidade,
     *  os três grupos de eventos e blocos) e um editor em `/t/<slug>/administracao/pagina`.
     *  Nenhuma das duas telas tinha varredura: a página é NOVA e o editor desenha a
     *  página inteira outra vez, na prévia.
     *
     *  A fixture publica a página PELO SERVIÇO REAL (`saveTenantPublicPageDraft` +
     *  `publishTenantPublicPage`): é o mesmo caminho da fatia 1, e é o que garante que
     *  o portão mede o que o editor produz — e não uma linha montada à mão.
     */
    const pagina = await saveTenantPublicPageDraft({
      tenantId: tenant.id,
      actorId: admin.id,
      title: `Instituição Acessível ${RUN_ID}`,
      description: 'A casa dos cursos de graduação e pós-graduação, aberta ao público.',
      coverImageUrl: null,
      theme: { primaryColor: '#7b2ff7' },
      blocks: [
        {
          type: 'ABOUT',
          content: {
            title: 'Nossa história',
            foundedLabel: '1946',
            body: 'Fundada em 1946, a casa reúne cursos de graduação e pós-graduação.',
          },
        },
        { type: 'RICH_TEXT', content: { title: 'Como chegar', body: 'A portaria abre às 7h.' } },
        { type: 'PAST_EVENTS', content: { title: 'Edições anteriores', limit: 3 } },
        {
          type: 'CONTACT',
          content: {
            title: 'Contato e localização',
            address: 'Rua das Artes, 100 — Salvador/BA',
            email: 'secretaria@acessivel.test',
            phone: '(71) 3333-4444',
          },
        },
        {
          type: 'FAQ',
          content: {
            title: 'Perguntas frequentes',
            items: [
              { question: 'Preciso me inscrever?', answer: 'Sim, a inscrição é gratuita.' },
            ],
          },
        },
        {
          type: 'CUSTOM_HTML',
          content: { title: 'Aviso', html: '<p>Este HTML aparece como texto.</p>' },
        },
      ],
    });

    if (!pagina.ok) throw new Error(`Falha ao gravar a página: ${pagina.message}`);

    const publicada = await publishTenantPublicPage({ tenantId: tenant.id, actorId: admin.id });

    if (!publicada.ok) throw new Error(`Falha ao publicar a página: ${publicada.message}`);

    /**
     * Os três grupos precisam de evento em CADA um: um grupo vazio desenha uma frase
     * e nenhum cartão, e a varredura mediria menos do que a tela mostra. As janelas
     * são relativas ao agora porque é o INSTANTE que decide o grupo (o agrupador do
     * domínio) — data fixa faria o cenário mentir no dia seguinte.
     */
    await criarEventoComJanela({
      tenantId: tenant.id,
      slug: `acessivel-antigo-${RUN_ID}`,
      title: 'Mostra do ano passado',
      startsAt: new Date(hoje.getTime() - 30 * 86_400_000),
      endsAt: new Date(hoje.getTime() - 25 * 86_400_000),
    });

    /**
     * ─────────────────────────────────────────────────────────────────────────────
     *  AS DUAS TELAS DA FASE 65 — O CONTEÚDO QUE A VARREDURA PRECISA ENCONTRAR
     * ─────────────────────────────────────────────────────────────────────────────
     *  (1) A ABA "ACONTECENDO AGORA" precisa de uma atividade cuja JANELA CONTÉM o
     *  agora e de uma SALA (é a sala que dá nome ao grupo, e o "a seguir nesta sala"
     *  só existe quando há uma próxima). Ela é pendurada no evento que JÁ está em
     *  curso na vitrine ("Semana de portas abertas", de ontem a amanhã): um evento
     *  que está acontecendo e uma atividade que está acontecendo é o cenário
     *  coerente — e é o estado em que a pessoa realmente abre a aba.
     */
    const eventoEmCursoId = await criarEventoComJanela({
      tenantId: tenant.id,
      slug: `acessivel-em-curso-${RUN_ID}`,
      title: 'Semana de portas abertas',
      startsAt: new Date(hoje.getTime() - 86_400_000),
      endsAt: new Date(hoje.getTime() + 86_400_000),
    });

    eventoEmCursoSlug = `acessivel-em-curso-${RUN_ID}`;

    const sala = await createRoom({
      tenantId: tenant.id,
      eventId: eventoEmCursoId,
      name: SALA_EM_CURSO,
      capacity: 80,
    });

    /** Em curso DE VERDADE: começou há vinte minutos e termina daqui a quarenta. */
    atividadeEmCursoId = (
      await createActivity({
        tenantId: tenant.id,
        eventId: eventoEmCursoId,
        slug: `acessivel-agora-${RUN_ID}`,
        title: 'Mesa redonda sobre avaliação por pares',
        roomId: sala.id,
        startsAtOffsetDays: -20 / (24 * 60),
        workloadMinutes: 60,
      })
    ).id;

    /** A PRÓXIMA da mesma sala: é ela que dá conteúdo ao "a seguir nesta sala". */
    await createActivity({
      tenantId: tenant.id,
      eventId: eventoEmCursoId,
      slug: `acessivel-proxima-${RUN_ID}`,
      title: 'Oficina de rubricas',
      roomId: sala.id,
      startsAtOffsetDays: 1 / 24,
      workloadMinutes: 60,
    });

    /**
     * ─────────────────────────────────────────────────────────────────────────────
     *  O EVENTO DEDICADO AO ENDEREÇO DA SALA ONLINE (FASE 68 · fatia 5)
     * ─────────────────────────────────────────────────────────────────────────────
     *  A fase deu ESCRITOR à coluna `Event.onlineUrl` e pôs o endereço em TRÊS
     *  superfícies novas: o bloco de LOCAL da página pública (`VenueBlock`), o cartão
     *  do "acontecendo agora" (`NowCard`) e a página da atividade. Nenhuma das três
     *  tinha histórico de varredura, e as três são LINKS dentro de cartão — a família
     *  exata do defeito da FASE 66 (o rótulo que media 4,44:1 sobre a
     *  `--ef-background` do organizador e sobreviveu porque a tela onde ele mora não
     *  era medida).
     *
     *  ─────────────────────────────────────────────────────────────────────────────
     *  POR QUE UM EVENTO PRÓPRIO, E NÃO PENDURAR ISTO NO EVENTO EM CURSO DA F65
     *  ─────────────────────────────────────────────────────────────────────────────
     *  Duas razões, e a primeira é a que reprovou a varredura:
     *
     *   1. o bloco de LOCAL só existe quando o evento tem PÁGINA PUBLICADA com o bloco
     *      `VENUE_MAP` (sem página, a landing cai na composição padrão). Publicar a
     *      página do evento da F65 trocaria o desenho das OUTRAS duas varreduras dele
     *      — o caso "aba Programação" da F66 mede justamente a composição padrão;
     *   2. duas atividades em curso no MESMO evento multiplicam os `agora-barra`
     *      (um por cartão) e os `agora-cracha-*`/`agora-balcao-*`, e as catracas do
     *      portão e da regressão visual afirmam contagens EXATAS. Uma segunda atividade
     *      aqui quebraria asserções alheias ao assunto desta fase.
     *
     *  O evento nasce EM CURSO (de ontem a amanhã) porque a aba do "agora" e o cartão
     *  dela só desenham atividade cuja janela contém o instante: um evento futuro
     *  desenharia o estado vazio e a varredura mediria menos do que a tela mostra.
     */
    const eventoDaSalaId = await criarEventoComJanela({
      tenantId: tenant.id,
      slug: `acessivel-sala-${RUN_ID}`,
      title: 'Jornada de transmissão ao vivo',
      startsAt: new Date(hoje.getTime() - 86_400_000),
      endsAt: new Date(hoje.getTime() + 86_400_000),
      onlineUrl: ENDERECO_DO_EVENTO,
    });

    eventoDaSalaSlug = `acessivel-sala-${RUN_ID}`;

    /**
     * ─────────────────────────────────────────────────────────────────────────────
     *  A PÁGINA PUBLICADA COM OS DOIS BLOCOS QUE A VARREDURA PRECISA
     * ─────────────────────────────────────────────────────────────────────────────
     *  `SCHEDULE` desenha o CARTÃO DA ATIVIDADE (onde o endereço da atividade
     *  aparece) e `VENUE_MAP` é o bloco de LOCAL (o `VenueBlock`). Uma página
     *  configurada SUBSTITUI a composição padrão, então os dois entram: publicar só o
     *  `VENUE_MAP` deixaria a programação de fora.
     */
    await e2eDb.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true)`;

      const page = await tx.eventPage.create({
        data: {
          id: randomUUID(),
          tenantId: tenant.id,
          eventId: eventoDaSalaId,
          slug: 'principal',
          title: 'Página do evento',
          isHome: true,
          isPublished: true,
        },
      });

      for (const [ordem, tipo] of (['SCHEDULE', 'VENUE_MAP'] as const).entries()) {
        await tx.pageBlock.create({
          data: {
            id: randomUUID(),
            tenantId: tenant.id,
            pageId: page.id,
            type: tipo,
            content: {},
            style: {},
            displayOrder: ordem,
            isVisible: true,
          },
        });
      }
    });

    const salaOnline = await createRoom({
      tenantId: tenant.id,
      eventId: eventoDaSalaId,
      name: SALA_ONLINE,
      capacity: 40,
    });

    atividadeDaSalaId = (
      await createActivity({
        tenantId: tenant.id,
        eventId: eventoDaSalaId,
        slug: `acessivel-online-${RUN_ID}`,
        title: ATIVIDADE_ONLINE_TITULO,
        roomId: salaOnline.id,
        startsAtOffsetDays: -15 / (24 * 60),
        workloadMinutes: 60,
        onlineUrl: ENDERECO_DA_ATIVIDADE,
      })
    ).id;

    /** E a inscrição CONFIRMADA da administradora NESTA atividade: o "quem tem direito". */
    await inscreverNaAtividade({
      tenantId: tenant.id,
      eventId: eventoDaSalaId,
      activityId: atividadeDaSalaId,
      userId: admin.id,
    });

    /**
     * A PRÓXIMA da MESMA sala do evento dedicado — sem ela o grupo desenha só o cartão
     * em curso e a tela mede menos do que mostra.
     */
    await createActivity({
      tenantId: tenant.id,
      eventId: eventoDaSalaId,
      slug: `acessivel-sala-proxima-${RUN_ID}`,
      title: 'Oficina de transmissão',
      roomId: salaOnline.id,
      startsAtOffsetDays: 1 / 24,
      workloadMinutes: 60,
    });

    /**
     * ─────────────────────────────────────────────────────────────────────────────
     *  O EVENTO DE TEMA ESCURO (FASE 69 · E84) — a combinação que o portão não media
     * ─────────────────────────────────────────────────────────────────────────────
     *  O organizador declara `colorMode: 'dark'` e o visitante entra no CLARO (o padrão
     *  de quem nunca escolheu): é exatamente o par que media **2,10:1** sobre a
     *  `--ef-background` e **1,86:1** sobre o `.ef-card` antes do conserto da FASE 69, e
     *  é o par em que ele era invisível para este arquivo — todos os outros casos de
     *  evento abrem o tema PADRÃO (claro).
     *
     *  A cor primária entra junto para o tema ser o do ORGANIZADOR de verdade (e não
     *  só o modo trocado): a página do evento publica a identidade dele, e é sobre ela
     *  que os papéis semânticos da plataforma precisam se ajeitar.
     */
    eventoEscuroSlug = `acessivel-escuro-${RUN_ID}`;

    const eventoEscuroId = await criarEventoComJanela({
      tenantId: tenant.id,
      slug: eventoEscuroSlug,
      title: 'Mostra noturna de avaliação',
      startsAt: new Date(hoje.getTime() - 86_400_000),
      endsAt: new Date(hoje.getTime() + 86_400_000),
      theme: { colorMode: 'dark', primaryColor: '#7c3aed', accentColor: '#0f766e' },
    });

    const salaEscura = await createRoom({
      tenantId: tenant.id,
      eventId: eventoEscuroId,
      name: SALA_ESCURA,
      capacity: 40,
    });

    atividadeEscuraId = (
      await createActivity({
        tenantId: tenant.id,
        eventId: eventoEscuroId,
        slug: `acessivel-escuro-atividade-${RUN_ID}`,
        title: ATIVIDADE_ESCURA_TITULO,
        roomId: salaEscura.id,
        startsAtOffsetDays: -15 / (24 * 60),
        workloadMinutes: 60,
      })
    ).id;

    /**
     * (2) "MINHA AGENDA" precisa das DUAS marcas e de um CHOQUE. As duas atividades
     * nascem no MESMO instante (o mesmo deslocamento de dias) com durações
     * diferentes: a palestra cai DENTRO do minicurso, e `intervalsOverlap` responde
     * choque por CONTER — a borda decidida na fatia 1 (encostar não é choque).
     */
    atividadeLongaId = (
      await createActivity({
        tenantId: tenant.id,
        eventId: event.id,
        slug: `acessivel-longa-${RUN_ID}`,
        title: 'Minicurso de avaliação por pares',
        startsAtOffsetDays: 30,
        workloadMinutes: 240,
      })
    ).id;

    atividadeInternaId = (
      await createActivity({
        tenantId: tenant.id,
        eventId: event.id,
        slug: `acessivel-interna-${RUN_ID}`,
        title: 'Palestra sobre rubricas',
        startsAtOffsetDays: 30,
        workloadMinutes: 60,
      })
    ).id;

    /**
     * As duas marcas são gravadas pelo SERVIÇO REAL onde ele existe: o favorito passa
     * por `favoriteActivity` (a régua da fatia 1 — atividade visível, evento público,
     * RLS no meio). A inscrição não tem serviço de fixture aqui, e vai pelo banco,
     * como o resto das fixtures deste arquivo.
     */
    const favorito = await favoriteActivity({
      tenantId: tenant.id,
      userId: admin.id,
      activityId: atividadeLongaId,
    });

    if (!favorito.ok) throw new Error(`Falha ao favoritar: ${favorito.message}`);

    await inscreverNaAtividade({
      tenantId: tenant.id,
      eventId: event.id,
      activityId: atividadeInternaId,
      userId: admin.id,
    });

    /** A fixture escreve direto no banco: sem isto, uma leitura feita no meio dela fica guardada. */
    await invalidatePublicEventCache({
      tenantId: tenant.id,
      eventSlug: eventoSlug,
      includeDirectory: true,
    });
  } finally {
    await api.dispose();
  }
});

test.afterAll(async () => {
  await cleanupRun();
  await e2eDb.$disconnect();
});

/** A lista de isenções é exceção, não configuração. */
test('a lista de isenções continua curta', () => {
  expect(
    ISENCOES.length,
    `Isenções de acessibilidade: ${ISENCOES.map((item) => `${item.id} (${item.classeAncestral})`).join(', ')}`,
  ).toBeLessThanOrEqual(MAX_ISENCOES);
});

// ═══════════════════════════════════════════════════════════════════════════════
test.describe('telas públicas', () => {
  test('a landing da plataforma não tem violação crítica', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('body')).toBeVisible();

    await expectNoCriticalViolations(page, 'landing da plataforma (/)');
  });

  /**
   * ─────────────────────────────────────────────────────────────────────────────
   *  A VITRINE LOGADA ENTRA NO PORTÃO (FASE 75)
   * ─────────────────────────────────────────────────────────────────────────────
   *  A raiz deixou de redirecionar quem tem sessão e ganhou uma VARIANTE de cabeçalho
   *  que nenhum caso media: um botão só ("Minha área") no lugar dos dois convites.
   *  Variante nova de cabeçalho é variante nova para o `axe` — o botão é outro
   *  elemento, com outro ícone, outro preenchimento (`primary`) e outro nome acessível
   *  —, e o caso anônimo acima passaria IGUAL se ele nascesse ilegível: "o botão
   *  sumiu" e "o botão apareceu" não são violações de regra nenhuma.
   *
   *  ─────────────────────────────────────────────────────────────────────────────
   *  POR QUE ELE AFIRMA O BOTÃO ANTES DE VARRER — E SEM ISENÇÃO NOVA
   * ─────────────────────────────────────────────────────────────────────────────
   *  A varredura mede o DOM que existe. Sem as duas asserções abaixo, o caso seria
   *  verde medindo a tela de VISITANTE (que é o que ela desenharia se o cabeçalho
   *  ignorasse a sessão). A isenção continua sendo nenhuma: o cabeçalho novo não tem
   *  cor própria — usa `primary`/`primary-foreground`, o mesmo par do botão "Criar
   *  conta" que já passava aqui.
   */
  test('a landing da plataforma com sessão não tem violação crítica', async ({ page }) => {
    await signInAs(page, adminEmail);

    await page.goto('/');
    await expect(page.getByTestId('platform-home-page')).toBeVisible();

    /** A VARIANTE logada: um botão só, e ele é o desta tela. */
    await expect(page.getByRole('link', { name: 'Minha área' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Entrar', exact: true })).toHaveCount(0);

    await expectNoCriticalViolations(page, 'landing da plataforma logada (/)');
  });

  test('a tela de login não tem violação crítica', async ({ page }) => {
    await page.goto('/login');
    await expect(page.locator('main form')).toBeVisible();

    await expectNoCriticalViolations(page, 'login (/login)');
  });

  test('a validação pública de certificado não tem violação crítica', async ({ page }) => {
    /**
     * O código inexistente é o caso mais comum da vida real (link digitado errado,
     * certificado revogado) — e é a tela que um TERCEIRO abre sem login. Se o estado
     * de erro não for acessível, quem depende de leitor de tela não sabe o resultado.
     */
    await page.goto(`/validar/CERT-INEXISTENTE-${RUN_ID}`);
    await expect(page.locator('body')).toBeVisible();

    await expectNoCriticalViolations(page, 'validação pública (/validar/<code>)');
  });

  test('o diretório público de instituições não tem violação crítica', async ({ page }) => {
    await page.goto('/organizacoes');
    await expect(page.locator('body')).toBeVisible();

    await expectNoCriticalViolations(page, 'diretório de instituições (/organizacoes)');
  });

  /**
   * ─────────────────────────────────────────────────────────────────────────────
   *  A DESCOBERTA DE EVENTOS ENTRA NO PORTÃO (FASE 82 · fatia 3)
   * ─────────────────────────────────────────────────────────────────────────────
   *  `/eventos` deixou de ser só a vitrine de descoberta: com a regra de entrada,
   *  ela é a TELA DE ENTRADA de quem não tem vínculo nenhum (o degrau 5 de
   *  `resolveEntryDestination`). O seletor de instituição, no mesmo ramo, também
   *  passou a apontar para cá — e nenhuma das duas telas estava no `axe`.
   *
   *  É a mesma forma do defeito da FASE 66 e da FASE 70: a tela que nasce como
   *  porta de entrada ficava fora da catraca. O `axe` mede o que está no DOM —
   *  uma busca, as abas, os cartões e o controle de aparência do visitante —, e
   *  "a tela sumiu" não é violação de regra nenhuma; por isso o caso AFIRMA o
   *  formulário, o cartão do evento da fixture e o controle de tema antes de
   *  varrer.
   *
   *  ─────────────────────────────────────────────────────────────────────────────
   *  UM CASO SÓ, E NÃO ANÔNIMO × LOGADO
   * ─────────────────────────────────────────────────────────────────────────────
   *  A tela NÃO lê a sessão: o cabeçalho, a busca e os cartões são os mesmos para
   *  visitante e para pessoa autenticada (não há variante de "Minha área" aqui,
   *  ao contrário da raiz da plataforma). Um segundo caso com `signInAs` mediria
   *  exatamente o mesmo DOM — e um caso que não muda de desenho só engorda a
   *  suíte. A busca por `q=<RUN_ID>` é o que garante que o cartão da fixture está
   *  na página 1, independentemente do que outras execuções deixaram no banco.
   */
  test('a descoberta de eventos não tem violação crítica', async ({ page }) => {
    await page.goto(`/eventos?q=${RUN_ID}`);

    await expect(page.getByTestId('public-events-directory')).toBeVisible();
    await expect(page.getByTestId('events-search-form')).toBeVisible();
    await expect(page.getByTestId(`event-card-${eventId}`)).toBeVisible();
    await expect(page.locator('footer').getByTestId('theme-choice')).toBeVisible();

    await expectNoCriticalViolations(page, `descoberta de eventos (/eventos?q=${RUN_ID})`);
  });

  /**
   * ─────────────────────────────────────────────────────────────────────────────
   *  A PÁGINA PÚBLICA DA INSTITUIÇÃO TAMBÉM PASSA PELO PORTÃO (FASE 64)
   * ─────────────────────────────────────────────────────────────────────────────
   *  `/t/<slug>` deixou de ser um redirect para o painel e virou a VITRINE da casa:
   *  capa, identidade, os três grupos de eventos e até seis tipos de bloco, todos
   *  desenhados ali pela primeira vez. Nada disso tinha histórico de varredura, e é
   *  a superfície mais exposta do produto — quem chega de um link compartilhado NÃO
   *  tem sessão, e a página é a única chance de a instituição ser encontrada.
   *
   *  ─────────────────────────────────────────────────────────────────────────────
   *  POR QUE O CASO AFIRMA O CONTEÚDO ANTES DE VARRER
   * ─────────────────────────────────────────────────────────────────────────────
   *  O `axe` mede o que está no DOM, e "o grupo sumiu" não é violação de regra
   *  nenhuma: uma página que perdesse os cartões, os blocos ou o controle de
   *  aparência passaria IGUAL. As asserções abaixo prendem o conteúdo da fixture — os
   *  três grupos com o evento certo em cada um, os blocos publicados e a peça da
   *  FASE 63 no rodapé —, e só então a varredura mede a tela que existe.
   */
  test('a página pública da instituição não tem violação crítica', async ({ page }) => {
    await page.goto(`/t/${tenantSlug}`);

    await expect(page.getByTestId('tenant-public-page')).toBeVisible();
    await expect(page.getByTestId('tenant-page-title')).toHaveText(
      `Instituição Acessível ${RUN_ID}`,
    );

    /**
     * Os TRÊS grupos, com conteúdo em cada — nenhum deles vazio.
     *
     * ─────────────────────────────────────────────────────────────────────────────
     *  O GRUPO "ACONTECENDO AGORA" TEM TRÊS CARTÕES DESDE A FASE 69
     * ─────────────────────────────────────────────────────────────────────────────
     *  A contagem subiu DUAS vezes, e cada uma por um evento que precisa estar EM CURSO
     *  para a varredura medir o que quer medir:
     *
     *    • **FASE 68 (fatia 5)** — o evento dedicado ao endereço da sala online
     *      (`eventoDaSalaSlug`) nasce em curso porque é a janela que faz a aba do "agora"
     *      e o cartão dela desenharem: 1 → 2;
     *    • **FASE 69 (E84)** — o evento de TEMA ESCURO (`eventoEscuroSlug`) nasce em
     *      curso pelo mesmo motivo, e é o único jeito de o portão medir a combinação que
     *      a dívida registrava (organizador escuro × visitante claro): 2 → 3.
     *
     *  Os outros dois grupos continuam com um. A contagem explícita é o que mantém esta
     *  asserção útil: um grupo que esvaziasse continuaria "passando" se a régua fosse só
     *  `> 0`, e um evento novo que ninguém contasse reprova aqui — que foi exatamente o
     *  que aconteceu quando a fixture do tema escuro entrou.
     */
    await expect(
      page.getByTestId('tenant-group-upcoming').getByTestId('tenant-event-card'),
    ).toHaveCount(1);
    await expect(
      page.getByTestId('tenant-group-ongoing').getByTestId('tenant-event-card'),
    ).toHaveCount(3);
    await expect(page.getByTestId('tenant-group-past').getByTestId('tenant-event-card')).toHaveCount(
      1,
    );

    /** Os blocos: o `ABOUT` publicado, o histórico automático e o contato. */
    await expect(page.getByText('Fundada em 1946, a casa reúne cursos')).toBeVisible();
    await expect(page.locator('#edicoes-anteriores')).toContainText('Mostra do ano passado');
    await expect(page.getByText('secretaria@acessivel.test')).toBeVisible();

    /**
     * O controle de aparência do VISITANTE vive no rodapé DESTA página (FASE 63/64) e
     * fica FORA do escopo do tema da instituição — é ele que garante que a paleta da
     * casa não mata o claro/escuro de quem lê.
     */
    const controle = page.getByTestId('tenant-page-footer').getByTestId('theme-choice');

    await expect(controle).toBeVisible();
    await expect(controle.locator('[aria-pressed="true"]')).toHaveCount(1);

    await expectNoCriticalViolations(page, `página pública da instituição (/t/${tenantSlug})`);
  });

  /**
   * ─────────────────────────────────────────────────────────────────────────────
   *  O CONTROLE DE APARÊNCIA DO VISITANTE TAMBÉM PASSA PELO PORTÃO (FASE 63)
   * ─────────────────────────────────────────────────────────────────────────────
   *  A FASE 63 pôs no rodapé das páginas públicas da PLATAFORMA uma peça nova: um
   *  `<form>` com três `<button name="tema">` que funciona sem JavaScript, dentro de
   *  um `role="group"` nomeado pelo texto VISÍVEL ("Aparência:"). Nada disso tinha
   *  histórico de varredura — e as três coisas que o `axe` reprova e que esta peça
   *  pode quebrar sozinha são exatamente as que o desenho usa: contraste (o texto
   *  mudo ao lado de três botões, um deles com o preenchimento de `primary`), nome
   *  acessível do conjunto (o `aria-labelledby` apontando para um `id`) e rótulo de
   *  cada botão.
   *
   *  ─────────────────────────────────────────────────────────────────────────────
   *  POR QUE A VARREDURA EXISTENTE DA RAIZ NÃO BASTAVA
   *  ─────────────────────────────────────────────────────────────────────────────
   *  O primeiro caso deste bloco (`a landing da plataforma não tem violação
   *  crítica`) varre `/` — e passaria IGUAL se o controle não existisse: o `axe`
   *  mede o que está no DOM, e "o controle sumiu" não é violação de regra nenhuma.
   *  Por isso estes dois casos AFIRMAM a peça antes de varrer (o `<form>` dentro do
   *  `<footer>`, os três estados e EXATAMENTE um com `aria-pressed="true"`) e varrem
   *  o tema ESCOLHIDO, e não o sistema operacional da máquina que roda a suíte.
   *
   *  ─────────────────────────────────────────────────────────────────────────────
   *  POR QUE O MODO ESCURO, E POR QUE O DIRETÓRIO
   * ─────────────────────────────────────────────────────────────────────────────
   *  A FASE 61 varreu o modo escuro do PAINEL autenticado — e nada mais: a escala
   *  escura das páginas públicas nunca foi medida aqui, e é onde o rodapé da FASE 63
   *  vive. O cookie `ef_tema=escuro` entra ANTES do `goto` (o mesmo caminho do caso
   *  do painel escuro): o servidor desenha o escuro na PRIMEIRA resposta, e o `axe`
   *  lê a paleta de verdade em vez de um tema aplicado depois pelo cliente.
   *
   *  O diretório entra porque é a outra superfície do mesmo controle: ali o rodapé
   *  fica depois de uma vitrine de CARTÕES (`bg-card`, texto mudo, botão `primary`)
   *  e de um formulário de busca — e a busca é o que traz a instituição DESTA
   *  execução para a tela (`q=<slug da fixture>`), em vez de uma página de vitrine
   *  emprestada de execuções anteriores.
   */
  test('a raiz pública com o controle de aparência no rodapé não tem violação crítica', async ({
    page,
    baseURL,
  }) => {
    await page.context().addCookies([
      { name: 'ef_tema', value: 'escuro', url: baseURL ?? 'http://localhost:3000' },
    ]);

    await page.goto('/');
    /** A prova de que quem entregou o escuro foi o SERVIDOR, e não o cliente. */
    await expect(page.locator('html')).toHaveAttribute('data-tema', 'escuro');

    const controle = page.locator('footer').getByTestId('theme-choice');

    await expect(controle, 'o controle de aparência não está no rodapé de `/`').toBeVisible();
    await expect(controle).toContainText('Aparência:');
    await expect(controle.getByRole('button')).toHaveCount(3);
    await expect(controle.getByRole('group')).toHaveAccessibleName(/Aparência/);

    /** E o estado atual é UM só: três botões idênticos não respondem "qual vale?". */
    await expect(controle.locator('[aria-pressed="true"]')).toHaveCount(1);
    await expect(page.getByTestId('theme-option-escuro')).toHaveAttribute('aria-pressed', 'true');

    await expectNoCriticalViolations(
      page,
      'raiz pública com o controle de aparência (/ · ef_tema=escuro)',
    );
  });

  test('o diretório público com o controle de aparência no rodapé não tem violação crítica', async ({
    page,
    baseURL,
  }) => {
    await page.context().addCookies([
      { name: 'ef_tema', value: 'escuro', url: baseURL ?? 'http://localhost:3000' },
    ]);

    /**
     * A busca recorta a vitrine para a instituição DESTA execução (`createTenant`
     * deriva o slug de `RUN_ID`): o cenário mede o diretório COM o cartão que ele
     * mesmo criou, e não o que outra execução deixou na página 1.
     */
    await page.goto(`/organizacoes?q=acessibilidade-${RUN_ID}`);
    await expect(page.locator('html')).toHaveAttribute('data-tema', 'escuro');

    const cartoes = page.getByTestId('directory-card');

    await expect(cartoes, 'a vitrine não mostrou a instituição da fixture').toHaveCount(1);
    await expect(cartoes.first()).toContainText(`Instituição Acessível ${RUN_ID}`);

    const controle = page.locator('footer').getByTestId('theme-choice');

    await expect(controle, 'o controle de aparência não está no rodapé do diretório').toBeVisible();
    await expect(controle.locator('[aria-pressed="true"]')).toHaveCount(1);

    await expectNoCriticalViolations(
      page,
      `diretório público com o controle de aparência (/organizacoes?q=acessibilidade-${RUN_ID} · ef_tema=escuro)`,
    );
  });

  /**
   * ─────────────────────────────────────────────────────────────────────────────
   *  A PÁGINA DA CHAMADA COM O RESULTADO PUBLICADO ENTRA NO PORTÃO (FASE 73 · fatia 4)
   * ─────────────────────────────────────────────────────────────────────────────
   *  A fatia entregou a superfície PÚBLICA do resultado: a seção com a etiqueta do
   *  estado, a data, o texto, a LISTA (protocolo, título, tipo, autores) e os próximos
   *  passos — desenhada pelo componente que a prévia do organizador já usava. Nenhum
   *  dos 31 casos abria `/eventos/<slug>/chamada/<callSlug>`, e é a mesma forma dos
   *  defeitos da FASE 66 (o rótulo de 4,44:1 que sobreviveu porque a tela não era
   *  medida) e da FASE 70/72: **a catraca não cobria o alvo**.
   *
   *  ─────────────────────────────────────────────────────────────────────────────
   *  O VISITANTE É ANÔNIMO, E O CONTEÚDO É CONFERIDO ANTES DA VARREDURA
   * ─────────────────────────────────────────────────────────────────────────────
   *  A página é pública para LER — quem chega de um link compartilhado não tem
   *  sessão. Sem sessão, o bloco do formulário não existe e o que se mede é o que o
   *  visitante de fora vê (o aviso de que é preciso entrar + a chamada + a seção).
   *
   *  As asserções de conteúdo vêm antes do `axe` porque "a seção sumiu" não é
   *  violação de regra nenhuma: uma página sem o resultado passaria igual.
   */
  test('a página pública da chamada com resultado publicado não tem violação crítica', async ({
    page,
  }) => {
    await page.goto(
      `/t/${tenantSlug}/eventos/${eventoSlug}/chamada/${CHAMADA_PUBLICA_SLUG}`,
    );

    await expect(page.getByTestId('call-title')).toHaveText(
      `Chamada com resultado parcial ${RUN_ID}`,
    );

    const secao = page.getByTestId('call-result-section');

    await expect(secao).toBeVisible({ timeout: 30_000 });
    await expect(secao).toContainText('Resultado parcial');
    await expect(secao).toContainText('Publicado em');
    await expect(secao).toContainText(
      'A lista dos trabalhos aprovados desta chamada está abaixo.',
    );
    await expect(secao.getByTestId('call-result-public-item')).toHaveCount(1);
    await expect(secao).toContainText('Envie a versão final até 10 de novembro');

    await expectNoCriticalViolations(
      page,
      `página pública da chamada com resultado (/t/${tenantSlug}/eventos/<slug>/chamada/<slug>)`,
    );
  });

  // ───────────────────────────────────────────────────────────────────────────────
  //  AS PÁGINAS DE ERRO (FASE 75 · decisão 4)
  // ───────────────────────────────────────────────────────────────────────────────
  /**
   * ─────────────────────────────────────────────────────────────────────────────
   *  POR QUE ESTES CASOS ENTRAM NO PORTÃO
   * ─────────────────────────────────────────────────────────────────────────────
   *  Até a FASE 75 o app tinha **zero `not-found.tsx` e zero `error.tsx`**: essas
   *  telas simplesmente não existiam, e por isso não havia o que medir — o 404 caía
   *  na página padrão do Next. Uma vez que passam a existir, elas são superfícies
   *  como qualquer outra, e uma página de erro inacessível é pior que a padrão: é a
   *  tela onde a pessoa já está sem saída.
   *
   *  O que o `axe` mede aqui é diferente do resto do arquivo: não há formulário nem
   *  tabela — há UM título, UM parágrafo e dois links. O que ele pode reprovar é o
   *  contraste do texto secundário sobre o cartão e o nome acessível dos links, e é
   *  exatamente o tipo de coisa que nasce errada numa tela escrita às pressas.
   *
   *  O `<main>` único também é medido, e aqui ele tem um veneno próprio: as três
   *  cascas que hospedam essas páginas (a barra lateral autenticada, o cabeçalho
   *  público e o `<body>` da raiz) já não são landmark — se alguém devolver o `<main>`
   *  à casca "para a página de erro ficar centralizada", `expectNoCriticalViolations`
   *  reprova com `Received: 2`.
   */
  test('a página de não encontrado da área pública não tem violação crítica', async ({ page }) => {
    /**
     * Endereço que não existe na vitrine da instituição — o caso NORMAL de quem chega
     * por link antigo. Anônimo de propósito: é assim que o visitante a vê.
     */
    await page.goto(`/t/${tenantSlug}/eventos/evento-inexistente-${RUN_ID}`);

    const tela = page.getByTestId('area-not-found-public');
    await expect(tela).toBeVisible();
    await expect(tela).toContainText('Página não encontrada');

    /**
     * As três hipóteses na MESMA frase: sem elas, o `axe` passaria igual e a página
     * poderia virar oráculo de existência de recurso privado.
     */
    await expect(tela).toContainText(
      'Este endereço não existe, foi removido ou não está disponível para você.',
    );
    await expect(tela.getByRole('link', { name: 'Ver os eventos da instituição' })).toBeVisible();

    await expectNoCriticalViolations(
      page,
      `página de não encontrado da área pública (/t/${tenantSlug}/eventos/<inexistente>)`,
    );
  });

  test('a página de não encontrado da raiz não tem violação crítica', async ({ page }) => {
    /** Endereço que não é rota nenhuma — o outro caminho que a mesma página cobre. */
    await page.goto(`/endereco-inexistente-${RUN_ID}`);

    const tela = page.getByTestId('area-not-found-platform');
    await expect(tela).toBeVisible();
    await expect(tela.getByRole('link', { name: 'Ir para a página inicial' })).toBeVisible();

    await expectNoCriticalViolations(
      page,
      'página de não encontrado da raiz (endereço inexistente)',
    );
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
test.describe('telas autenticadas', () => {
  test('o painel da instituição não tem violação crítica', async ({ page }) => {
    await signInAs(page, adminEmail);

    await page.goto(`/t/${tenantSlug}/dashboard`);
    /**
     * `.last()` porque a CASCA do painel também é um `<main>` e a página traz o dela:
     * são DOIS landmarks `main` na mesma página — achado desta varredura, registrado no
     * relatório da dívida H5. Não é violação de WCAG AA (landmark único é
     * `best-practice`), então o portão não reprova; a correção é estrutural, no shell,
     * e mexe em todas as telas autenticadas de uma vez.
     */
    await expect(page.getByRole('main').last()).toBeVisible();

    await expectNoCriticalViolations(page, `painel da instituição (/t/${tenantSlug}/dashboard)`);
  });

  /**
   * ─────────────────────────────────────────────────────────────────────────────
   *  A BARRA RECOLHIDA TAMBÉM PASSA PELO PORTÃO (FASE 59)
   * ─────────────────────────────────────────────────────────────────────────────
   *  A varredura anterior mede a barra INTEIRA. A recolhida é outra tela para o
   *  `axe`: o rótulo de cada item sai da área visível (vira `sr-only`), o bloco de
   *  contexto e o de conta perdem o texto, e é exatamente aí que um link sem nome
   *  acessível (`link-name`) aparece — o defeito que esta varredura existe para
   *  prender.
   *
   *  O cookie é gravado ANTES do `goto` de propósito: a barra precisa nascer
   *  recolhida no HTML do servidor, que é como a pessoa a encontra quando volta ao
   *  painel. Recolher por clique mediria o estado depois de uma hidratação, e não
   *  o que o servidor entrega.
   */
  test('o painel com a barra recolhida não tem violação crítica', async ({ page, baseURL }) => {
    await signInAs(page, adminEmail);

    await page.context().addCookies([
      { name: 'ef_nav', value: 'rail', url: baseURL ?? 'http://localhost:3000' },
    ]);

    await page.goto(`/t/${tenantSlug}/dashboard`);
    await expect(page.locator('aside[data-nav]')).toHaveAttribute('data-nav', 'rail');

    /**
     * Os itens do menu continuam nomeados MESMO sem o rótulo desenhado — e é isto
     * que a varredura confirma por outro caminho (o `axe` reprova `link-name`).
     */
    await expect(
      page.locator('aside[data-nav]').getByRole('link', { name: 'Painel', exact: true }),
    ).toHaveAccessibleName('Painel');

    await expectNoCriticalViolations(
      page,
      `painel com a barra recolhida (/t/${tenantSlug}/dashboard · ef_nav=rail)`,
    );

    /**
     * A barra volta ao estado normal para o resto do arquivo: o cookie é do
     * CONTEXTO do navegador, e um teste seguinte que abrisse o painel mediria a
     * barra recolhida sem ter pedido.
     */
    await page.context().addCookies([
      { name: 'ef_nav', value: 'full', url: baseURL ?? 'http://localhost:3000' },
    ]);
  });

  /**
   * ─────────────────────────────────────────────────────────────────────────────
   *  E O MODO ESCURO TAMBÉM PASSA PELO PORTÃO (FASE 61 · dívida H3)
   * ─────────────────────────────────────────────────────────────────────────────
   *  Até aqui toda varredura deste arquivo media UMA paleta: a clara, que é o `:root`
   *  de sempre. O modo noturno traz um conjunto NOVO de pares texto/fundo — e nenhum
   *  deles tem histórico de medição.
   *
   *  O navegador entra com a escolha JÁ gravada (`ef_tema=escuro`, o mesmo cookie que o
   *  layout raiz lê no servidor), então a página chega escura desde a primeira
   *  resposta: o `axe` mede a paleta escura de verdade, e não um tema aplicado depois
   *  por JavaScript — que é justamente o que não queremos que exista.
   */
  test('o painel em modo escuro não tem violação crítica', async ({ page, baseURL }) => {
    await signInAs(page, adminEmail);

    await page.context().addCookies([
      { name: 'ef_tema', value: 'escuro', url: baseURL ?? 'http://localhost:3000' },
    ]);

    await page.goto(`/t/${tenantSlug}/dashboard`);
    /** A prova de que o SERVIDOR entregou o escuro (e não o cliente, depois). */
    await expect(page.locator('html')).toHaveAttribute('data-tema', 'escuro');

    await expectNoCriticalViolations(
      page,
      `painel em modo escuro (/t/${tenantSlug}/dashboard · ef_tema=escuro)`,
    );

    /**
     * A paleta volta à CLARA para o resto do arquivo: o cookie é do CONTEXTO do
     * navegador, e um teste seguinte mediria o escuro sem ter pedido. `claro` é
     * escolha explícita de propósito: sem cookie o modo é o do SISTEMA, e a varredura
     * passaria a depender da preferência da máquina que roda a suíte.
     */
    await page.context().addCookies([
      { name: 'ef_tema', value: 'claro', url: baseURL ?? 'http://localhost:3000' },
    ]);
  });

  /**
   * ─────────────────────────────────────────────────────────────────────────────
   *  O EDITOR DA PÁGINA DA INSTITUIÇÃO (FASE 64 · fatias 3 e 4)
   * ─────────────────────────────────────────────────────────────────────────────
   *  A tela de administração é a outra metade da fase, e é a mais densa das duas: ela
   *  traz formulários de identidade e de paleta, dois envios de imagem, a lista de
   *  blocos com quatro ações cada, o guia dos tipos de bloco e — o que mais importa
   *  aqui — a PRÉVIA DA PÁGINA INTEIRA, desenhada pelo MESMO componente do visitante.
   *
   *  ─────────────────────────────────────────────────────────────────────────────
   *  A PRÉVIA DO EDITOR NÃO TRAZ UM SEGUNDO `<main>` (FASE 64 · fatia 5)
   *  ─────────────────────────────────────────────────────────────────────────────
   *  O `TenantPublicPage` desenha o `<main>` dele — e deve desenhar: na página
   *  pública ele É o conteúdo, e é exatamente um. Dentro do editor, a prévia o traria
   *  como SEGUNDO landmark, e a tela ficaria com dois "conteúdo principal" para quem
   *  navega por leitor de tela. O conserto é na CAUSA: a prévia pede
   *  `landmark="none"` e desenha um `<div>` (ver o comentário longo em
   *  `administracao/pagina/page.tsx`). O que a prévia MOSTRA não mudou: mesmos filhos,
   *  mesmas classes, mesmo `data-testid`.
   *
   *  Por isso a régua do landmark continua a ESTRITA (`page.locator('main')`, um só),
   *  sem depender de nenhuma propriedade de estilo: ZERO continua pegando a tela sem o
   *  seu conteúdo, e DOIS continua pegando a casca voltando a ser landmark — o defeito
   *  H5 da FASE 52.
   *
   *  O caso é o mesmo que a própria fase escreveu no spec do editor
   *  (`f64-editor-da-pagina.spec.ts`, bloco (d)): um portão que não roda não é portão,
   *  e aqui ele roda junto com os outros dezesseis.
   */
  test('o editor da página da instituição não tem violação crítica', async ({ page }) => {
    await signInAs(page, adminEmail);

    await page.goto(`/t/${tenantSlug}/administracao/pagina`);

    await expect(page.getByTestId('tenant-page-status')).toBeVisible();
    await expect(page.getByTestId('tenant-block-editor')).toBeVisible();
    await expect(page.getByTestId('tenant-page-preview-banner')).toBeVisible();

    await expectNoCriticalViolations(
      page,
      `editor da página da instituição (/t/${tenantSlug}/administracao/pagina)`,
    );
  });

  /**
   * ─────────────────────────────────────────────────────────────────────────────
   *  AS DUAS TELAS DA FASE 65 ENTRAM NO PORTÃO (fatia 5)
   * ─────────────────────────────────────────────────────────────────────────────
   *  A fase entregou duas superfícies novas, e nenhuma delas tinha varredura:
   *
   *    • **"minha agenda"** (`/t/<slug>/minha-agenda`) — a grade do dia com as duas
   *      marcas, o resumo e o bloco de choque. É uma tela DENSA para o padrão desta
   *      suíte: quatro contadores num `<dl>`, cartões com três botões cada (link,
   *      `.ics`, Google, favoritar), duas seções com `aria-labelledby` e um aviso com
   *      `role="note"`. É onde falta de rótulo e contraste fora do token aparecem;
   *    • **a aba "Acontecendo agora"** (`/t/<slug>/eventos/<slug>?aba=agora`) — a
   *      primeira peça do produto com `role="progressbar"` e `aria-valuetext`, dentro
   *      do `ThemeScope` do evento. A barra é o que o `axe` pode reprovar sozinho: um
   *      preenchimento sobre um trilho sem contraste é violação de componente.
   *
   *  ─────────────────────────────────────────────────────────────────────────────
   *  POR QUE O CASO DO "AGORA" ENTRA COM SESSÃO (e não como visitante)
   *  ─────────────────────────────────────────────────────────────────────────────
   *  A aba é pública, mas ela desenha DOIS caminhos que só existem para quem tem o
   *  que fazer ali: "Abrir o meu crachá" (exige sessão) e "Abrir o balcão de
   *  credenciamento" (exige `registration:checkin`, conferida no servidor). Varrer a
   *  versão anônima mediria um DOM MENOR — e os dois links são justamente os nós que
   *  esta varredura existe para prender (link sem nome acessível, contraste do
   *  `currentColor` do tema). Com a administradora (que tem a permissão), a varredura
   *  mede a UNIÃO do que a tela pode desenhar. A régua do landmark continua a mesma:
   *  a página herda UM `<main>` da `EventLanding`.
   */
  test('a tela "minha agenda" não tem violação crítica', async ({ page }) => {
    await signInAs(page, adminEmail);

    await page.goto(`/t/${tenantSlug}/minha-agenda?evento=${eventId}`);

    /** A tela é a CERTA e tem conteúdo — os quatro números que a fixture montou. */
    await expect(page.getByRole('heading', { level: 1, name: 'Minha agenda' })).toBeVisible();
    await expect(page.getByTestId('minha-agenda')).toBeVisible();
    await expect(page.getByTestId('resumo-itens')).toHaveText('2');
    await expect(page.getByTestId('resumo-inscritas')).toHaveText('1');
    await expect(page.getByTestId('resumo-favoritas')).toHaveText('1');
    await expect(page.getByTestId('resumo-choques')).toHaveText('1');

    /** As DUAS marcas, cada uma no seu cartão — é a leitura de relance da grade. */
    await expect(page.getByTestId(`agenda-item-${atividadeLongaId}`)).toHaveAttribute(
      'data-mark',
      'FAVORITO',
    );
    await expect(page.getByTestId(`agenda-item-${atividadeInternaId}`)).toHaveAttribute(
      'data-mark',
      'INSCRITO',
    );

    /** E o choque, com os dois títulos: o aviso que INFORMA e não bloqueia nada. */
    await expect(page.getByTestId('minha-agenda-choques-secao')).toBeVisible();
    await expect(page.getByTestId(`choque-${atividadeInternaId}`)).toBeVisible();

    /**
     * O caminho de exportação está na tela e é um LINK de verdade: a fatia 3 tirou o
     * download do estado de cliente, e a varredura mede o `<a>` que a pessoa usa.
     */
    await expect(page.getByTestId('minha-agenda-exportacao')).toBeVisible();

    await expectNoCriticalViolations(
      page,
      `minha agenda (/t/${tenantSlug}/minha-agenda?evento=<id>)`,
    );
  });

  /**
   * ─────────────────────────────────────────────────────────────────────────────
   *  A ABA "PROGRAMAÇÃO" ENTRA NO PORTÃO (FASE 66) — E ELA JÁ TINHA UM DEFEITO
   * ─────────────────────────────────────────────────────────────────────────────
   *  A FASE 65 fechou a aba "Acontecendo agora" neste portão e deixou registrado, com
   *  o número na mão, que a aba "Programação" estava FORA dele — e que o `eyebrow` do
   *  `SectionHeading` (o rótulo "Programação") media **4,44:1** sobre a
   *  `--ef-background` do organizador, abaixo dos 4,5:1 do AA. O defeito sobreviveu
   *  por UM motivo: a tela onde ele mora não era medida. Este caso é a outra metade da
   *  correção (a catraca de unidade é `tests/unit/f66-contraste-do-rotulo.test.ts`).
   *
   *  ─────────────────────────────────────────────────────────────────────────────
   *  POR QUE O CASO AFIRMA O CONTEÚDO ANTES DE VARRER
   * ─────────────────────────────────────────────────────────────────────────────
   *  O `axe` mede o que está no DOM. Se a aba perdesse a grade, ou se o cabeçalho de
   *  seção deixasse de ser desenhado, a varredura passaria IGUAL — e o nó que esta fase
   *  corrigiu nem estaria na página. Por isso as três asserções: a aba ATIVA (o
   *  `aria-current` vem do servidor, sem estado de cliente), a seção `#programacao` com
   *  o rótulo do cabeçalho, e as DUAS atividades da fixture na grade.
   */
  test('a aba "Programação" não tem violação crítica', async ({ page }) => {
    await signInAs(page, adminEmail);

    await page.goto(`/t/${tenantSlug}/eventos/${eventoSlug}`);

    /** A aba navegada é a ATIVA — e a irmã não é. */
    await expect(page.getByTestId('aba-programacao')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('aba-agora')).not.toHaveAttribute('aria-current', 'page');

    const programacao = page.locator('#programacao');

    await expect(programacao).toBeVisible();

    /**
     * O RÓTULO do cabeçalho de seção — o nó que a FASE 66 corrigiu. O `<header>` tem
     * DOIS `<p>` (o rótulo e a descrição), e o filtro por texto é o que diz qual deles
     * a asserção está medindo: contar "quantos `<p>` o cabeçalho tem" mediria o desenho,
     * não o fato.
     */
    const rotulo = programacao.locator('header p', { hasText: 'Programação' });

    await expect(rotulo).toHaveCount(1);
    await expect(rotulo).toHaveText('Programação');
    await expect(programacao).toContainText('Minicurso de avaliação por pares');
    await expect(programacao).toContainText('Palestra sobre rubricas');

    await expectNoCriticalViolations(
      page,
      `aba "programação" (/t/${tenantSlug}/eventos/<slug>)`,
    );
  });

  /**
   * ═══════════════════════════════════════════════════════════════════════════════
   *  A PÁGINA DE INSCRIÇÃO COM OS CAMPOS DECLARADOS ENTRA NO PORTÃO (FASE 70)
   *
   *  ─────────────────────────────────────────────────────────────────────────────
   *  A ÁREA NOVA FICOU SEM SELO — E AS CATRACAS FICARAM VERDES POR ISSO
   *  ─────────────────────────────────────────────────────────────────────────────
   *  A FASE 70 pôs na página de inscrição uma superfície que não existia: os campos que
   *  o ORGANIZADOR declara (seis tipos, seis controles) e, ao lado deles, a ajuda e a
   *  finalidade que o texto longo obriga a declarar. Nenhum dos 28 casos deste arquivo
   *  abria `/eventos/<slug>/inscricao` — e as catracas da F53/F54 continuaram verdes
   *  porque **nenhuma delas afirmava aquele selo**. É o mesmo padrão que a FASE 66
   *  registrou ("o defeito não sobreviveu por ser sutil: sobreviveu porque a tela onde
   *  ele mora não era medida"), agora na dimensão da PÁGINA.
   *
   *  ─────────────────────────────────────────────────────────────────────────────
   *  POR QUE O CASO AFIRMA O CONTEÚDO ANTES DE VARRER
   *  ─────────────────────────────────────────────────────────────────────────────
   *  O `axe` mede o que está no DOM, e "o campo sumiu" não é violação de regra nenhuma:
   *  uma página que perdesse o bloco inteiro — ou que desenhasse só o primeiro campo —
   *  passaria IGUAL. As asserções prendem o que a fase criou: o formulário na tela, o
   *  bloco das perguntas com o título visível, e CADA UM dos seis controles, pelo
   *  `data-testid` que o próprio componente emite (`event-declared-field-<key>`).
   *
   *  ─────────────────────────────────────────────────────────────────────────────
   *  A SESSÃO É DA ADMINISTRADORA, E É O QUE FAZ O FORMULÁRIO EXISTIR
   *  ─────────────────────────────────────────────────────────────────────────────
   *  Sem sessão a página oferece "Entre para se inscrever", e o formulário — com os
   *  campos declarados dentro dele — nem é renderizado: a varredura mediria uma tela
   *  em que o nó da fase não está. A administradora tem `registration:create` (é
   *  permissão de PARTICIPANTE, e todo papel de instituição a herda) e NÃO tem
   *  inscrição no evento da fixture, então ela vê o formulário de verdade.
   *
   *  NENHUMA ISENÇÃO NOVA: `ISENCOES` continua vazio, e é isso que faz este caso valer.
   * ═══════════════════════════════════════════════════════════════════════════════
   */
  test('a página de inscrição com os campos declarados não tem violação crítica', async ({ page }) => {
    await signInAs(page, adminEmail);

    await page.goto(`/t/${tenantSlug}/eventos/${eventoSlug}/inscricao`);

    /** A página é a CERTA e o formulário é o de inscrição no evento. */
    await expect(
      page.getByRole('heading', { level: 1, name: 'Inscreva-se no evento' }),
    ).toBeVisible();
    await expect(page.getByTestId('event-registration-form')).toBeVisible();

    /**
     * OS SEIS CAMPOS DECLARADOS, um a um. A lista é escrita à mão de propósito: um
     * campo que deixasse de ser desenhado (um tipo a mais no domínio, um ramo perdido no
     * componente) reprova aqui em vez de sumir da medição.
     */
    const bloco = page.getByTestId('event-declared-fields');

    await expect(bloco).toBeVisible();
    await expect(bloco).toContainText('Perguntas do evento');

    for (const key of [
      'instituicao',
      'observacoes',
      'chegada',
      'libras',
      'acompanhantes',
      'chegada_em',
    ]) {
      await expect(page.getByTestId(`event-declared-field-${key}`)).toBeVisible();
    }

    /**
     * A AJUDA e a FINALIDADE — os dois parágrafos de texto pequeno que a fase acrescentou
     * ao lado do controle. Eles são o alvo mais provável de contraste fora do token
     * (a família exata do defeito da FASE 66) e o `aria-describedby` é o que liga cada um
     * ao seu campo: sem afirmá-los, a varredura mediria a tela sem eles.
     */
    await expect(bloco).toContainText('Onde você estuda ou trabalha hoje.');
    await expect(bloco).toContainText('Registrar pedidos que não cabem nas outras perguntas.');

    /** O controle NATIVO de cada tipo — é o que o `axe` reprova por regra própria. */
    await expect(page.getByTestId('event-declared-field-observacoes')).toHaveJSProperty(
      'tagName',
      'TEXTAREA',
    );
    await expect(page.getByTestId('event-declared-field-chegada')).toHaveJSProperty(
      'tagName',
      'SELECT',
    );
    await expect(page.getByTestId('event-declared-field-libras')).toHaveJSProperty(
      'tagName',
      'SELECT',
    );
    await expect(page.getByTestId('event-declared-field-chegada_em')).toHaveAttribute(
      'type',
      'date',
    );

    await expectNoCriticalViolations(
      page,
      `página de inscrição com os campos declarados (/t/${tenantSlug}/eventos/<slug>/inscricao)`,
    );
  });

  test('a aba "Acontecendo agora" não tem violação crítica', async ({ page }) => {
    await signInAs(page, adminEmail);

    await page.goto(`/t/${tenantSlug}/eventos/${eventoEmCursoSlug}?aba=agora`);

    /** A aba navegada é a ATIVA (link com `aria-current`, sem estado de cliente). */
    await expect(page.getByTestId('aba-agora')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('aba-programacao')).not.toHaveAttribute('aria-current', 'page');

    const secao = page.getByTestId('agora');

    await expect(secao).toBeVisible();
    await expect(page.getByTestId(`agora-sala-${SALA_EM_CURSO}`)).toBeVisible();
    await expect(page.getByTestId(`agora-item-${atividadeEmCursoId}`)).toContainText(
      'Mesa redonda sobre avaliação por pares',
    );

    /**
     * ─────────────────────────────────────────────────────────────────────────────
     *  A BARRA ACESSÍVEL — ESCOPADA AO CARTÃO DELA (FASE 68 · fatia 5)
     * ─────────────────────────────────────────────────────────────────────────────
     *  `role="progressbar"` SEM `aria-label` é exatamente o defeito que passa
     *  despercebido no olho e reprova no leitor de tela, e é o motivo de esta tela
     *  entrar no portão. A asserção é feita DENTRO do cartão (`agora-item-<id>`) e não
     *  na página: a aba pode ter MAIS de um cartão em curso, e `agora-barra` solto
     *  resolveria para o primeiro — ou, com dois, para nenhum (o `strict mode` do
     *  Playwright reprova, que foi como este caso nasceu vermelho quando a fixture
     *  ganhou uma segunda atividade).
     */
    const cartao = page.getByTestId(`agora-item-${atividadeEmCursoId}`);
    const barra = cartao.getByTestId('agora-barra');

    await expect(barra).toHaveAttribute('role', 'progressbar');
    await expect(barra).toHaveAttribute('aria-valuemin', '0');
    await expect(barra).toHaveAttribute('aria-valuemax', '100');
    await expect(barra).toHaveAttribute(
      'aria-label',
      'Tempo restante da atividade Mesa redonda sobre avaliação por pares',
    );
    await expect(cartao.getByTestId('agora-restante')).toHaveText(/termina em /);

    /** E os DOIS caminhos do dia do evento: o crachá e o balcão. */
    await expect(cartao.getByTestId(`agora-cracha-${atividadeEmCursoId}`)).toBeVisible();
    await expect(cartao.getByTestId(`agora-balcao-${atividadeEmCursoId}`)).toBeVisible();

    /** O que vem depois NA MESMA SALA — o "a seguir" que a visão por sala existe para dar. */
    await expect(page.getByTestId(`agora-proxima-${SALA_EM_CURSO}`)).toBeVisible();

    await expectNoCriticalViolations(
      page,
      `aba "acontecendo agora" (/t/${tenantSlug}/eventos/<slug>?aba=agora)`,
    );
  });

  /**
   * ═══════════════════════════════════════════════════════════════════════════════
   *  O ENDEREÇO DA SALA ONLINE NAS TRÊS SUPERFÍCIES (FASE 68 · fatia 5)
   *
   *  ─────────────────────────────────────────────────────────────────────────────
   *  POR QUE ESTES CASOS EXISTEM
   *  ─────────────────────────────────────────────────────────────────────────────
   *  A fase criou o ESCRITOR da coluna `Event.onlineUrl` e desenhou o endereço em
   *  TRÊS lugares, todos novos e nenhum com histórico de varredura:
   *
   *    • `evento-sala-online`      — o bloco de LOCAL da página pública (`VenueBlock`);
   *    • `agora-sala-online-<id>`  — o cartão do "acontecendo agora" (`NowCard`);
   *    • `atividade-sala-online`   — a página da atividade.
   *
   *  Os três são LINKS de texto pequeno — a família exata do defeito da FASE 66, onde
   *  um rótulo media 4,44:1 sobre a `--ef-background` e sobreviveu porque a tela onde
   *  ele mora não era medida. Nenhuma isenção nova entra por causa deles.
   *
   *  ─────────────────────────────────────────────────────────────────────────────
   *  POR QUE O CASO AFIRMA O CONTEÚDO ANTES DE VARRER
   *  ─────────────────────────────────────────────────────────────────────────────
   *  O `axe` mede o que está no DOM, e "o link sumiu" não é violação de regra
   *  nenhuma: uma tela que perdesse o endereço passaria IGUAL. As asserções prendem
   *  o `href` e a presença de cada nó — e o `href` de cada um é DIFERENTE (o do
   *  evento e o da atividade), então a falha diz QUAL vazou para o lugar do outro.
   *
   *  A página do evento precisa de PÁGINA PUBLICADA com os blocos `SCHEDULE` e
   *  `VENUE_MAP`: sem ela a landing cai na composição padrão e o bloco de LOCAL nem
   *  existe. É por isso que a fixture tem um evento dedicado (`eventoDaSalaSlug`).
   */
  test('o bloco de local com a sala online não tem violação crítica', async ({ page }) => {
    await signInAs(page, adminEmail);

    await page.goto(`/t/${tenantSlug}/eventos/${eventoDaSalaSlug}`);

    /**
     * A administradora vê o endereço do EVENTO por ser EQUIPE dele
     * (`event:update`/`event:manage`, a régua de `seesEventOnlineRoom`) — ela é
     * `ADMIN` nesta instituição. É a metade da régua que o cartão do agora NÃO exercita:
     * lá quem abriu a porta foi a INSCRIÇÃO na atividade; aqui, a permissão.
     */
    const bloco = page.getByTestId('evento-sala-online');

    await expect(bloco).toBeVisible();
    await expect(bloco).toHaveAttribute('href', ENDERECO_DO_EVENTO);

    /** O bloco é o do LOCAL: o endereço físico continua ao lado, não no lugar dele. */
    await expect(page.locator('#local')).toContainText('Salvador');

    await expectNoCriticalViolations(
      page,
      `bloco de local com a sala online (/t/${tenantSlug}/eventos/<slug>)`,
    );
  });

  test('a aba "Acontecendo agora" com a sala online não tem violação crítica', async ({ page }) => {
    await signInAs(page, adminEmail);

    await page.goto(`/t/${tenantSlug}/eventos/${eventoDaSalaSlug}?aba=agora`);

    const cartao = page.getByTestId(`agora-item-${atividadeDaSalaId}`);

    await expect(cartao).toContainText(ATIVIDADE_ONLINE_TITULO);

    /**
     * O LINK NOVO DO CARTÃO, e a prova de que ele está no DOM. O endereço é o DA
     * ATIVIDADE — as duas projeções (`seesEventOnlineRoom` × `seesActivityOnlineRoom`)
     * são caminhos diferentes, e é isto que diz qual delas o cartão desenha.
     */
    const linkDaSala = cartao.getByTestId(`agora-sala-online-${atividadeDaSalaId}`);

    await expect(linkDaSala).toBeVisible();
    await expect(linkDaSala).toHaveAttribute('href', ENDERECO_DA_ATIVIDADE);
    await expect(linkDaSala).toHaveText(/Entrar na sala online/);

    /**
     * E o GRUPO da sala aparece na aba: `agora-sala-*` (o grupo) e
     * `agora-sala-online-*` (o cartão) são prefixos que se parecem, e afirmar os dois
     * separadamente é o que impede um de ser lido como o outro — o §4 do plano da fase
     * avisou que nome novo com prefixo parecido quebra a contagem da regressão visual.
     */
    await expect(page.getByTestId(`agora-sala-${SALA_ONLINE}`)).toBeVisible();

    await expectNoCriticalViolations(
      page,
      `aba "acontecendo agora" com a sala online (/t/${tenantSlug}/eventos/<slug>?aba=agora)`,
    );
  });

  test('a página da atividade com a sala online não tem violação crítica', async ({ page }) => {
    await signInAs(page, adminEmail);

    await page.goto(
      `/t/${tenantSlug}/eventos/${eventoDaSalaSlug}/atividades/acessivel-online-${RUN_ID}`,
    );

    /**
     * O link é o nó novo, e ele só existe porque a administradora tem lugar nesta
     * atividade (inscrição CONFIRMADA, criada na fixture). É a mesma régua do cartão
     * do agora, noutro desenho.
     */
    const link = page.getByTestId('atividade-sala-online');

    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', ENDERECO_DA_ATIVIDADE);

    await expectNoCriticalViolations(
      page,
      `página da atividade com a sala online (/t/${tenantSlug}/eventos/<slug>/atividades/<slug>)`,
    );
  });

  /**
   * ═══════════════════════════════════════════════════════════════════════════════
   *  O TEMA ESCURO DO ORGANIZADOR ENTRA NO PORTÃO (FASE 69 · a quitação da E84)
   *
   *  ─────────────────────────────────────────────────────────────────────────────
   *  A DÍVIDA QUE O PORTÃO NÃO ALCANÇAVA — E ISSO É O ACHADO, NÃO O CONSERTO
   *  ─────────────────────────────────────────────────────────────────────────────
   *  A E84 registrava que o token de texto da PLATAFORMA desenhado dentro do tema do
   *  organizador desabava no modo escuro dele: **2,10:1** sobre a `--ef-background` e
   *  **1,86:1** sobre o `.ef-card`. O portão tinha 26 casos e passava — porque **todos
   *  os casos do evento abriam o tema PADRÃO (claro)** com o visitante no claro. É a
   *  mesma forma do defeito da FASE 66 ("o defeito não sobreviveu por ser sutil:
   *  sobreviveu porque a tela onde ele mora não era medida"), agora na dimensão do
   *  MODO.
   *
   *  Os dois casos abaixo cobrem as DUAS metades do par, uma por evento:
   *
   *    • **organizador ESCURO × visitante CLARO** — o par da medição original (2,10:1),
   *      no evento de tema escuro da fixture;
   *    • **organizador CLARO × visitante ESCURO** — o outro lado, medido em 1,62:1 e
   *      1,35:1 na mesma fase. Ele reusa o evento EM CURSO da FASE 65 e troca só o
   *      cookie do visitante: `ef_tema` é do CONTEXTO, e é o que faz a rampa da
   *      plataforma ser a escura dentro de um escopo de evento claro.
   *
   *  Nenhuma isenção nova, e nenhuma asserção de cor aqui: quem mede o número é a
   *  catraca de unidade da fase (`tests/unit/f69-contraste-do-tema-do-evento.test.ts`,
   *  18 casos). O que este portão prende é o que só o navegador sabe — que o nó existe,
   *  que ele herdou a rampa certa e que o `axe` não acha violação no par real.
   *
   *  ─────────────────────────────────────────────────────────────────────────────
   *  POR QUE O `agora-legenda` É AFIRMADO ANTES DE VARRER
   *  ─────────────────────────────────────────────────────────────────────────────
   *  Ele é o nó que a fase usou para MEDIR (o `<p class="text-sm text-muted-foreground">`
   *  do cabeçalho da aba): um token de TEXTO da plataforma dentro do escopo do evento.
   *  Sem afirmá-lo, uma aba que perdesse a legenda passaria verde — o `axe` não reprova
   *  a ausência de um nó, e a varredura mediria uma tela mais pobre do que a que a
   *  dívida descreve.
   */
  test('a aba "Acontecendo agora" num evento de tema ESCURO não tem violação crítica', async ({
    page,
  }) => {
    await signInAs(page, adminEmail);

    await page.goto(`/t/${tenantSlug}/eventos/${eventoEscuroSlug}?aba=agora`);

    /**
     * O modo do TEMA chegou ao servidor. O atributo vive no ESCOPO do evento
     * (`.ef-theme`, `theme-scope.tsx`) e não no `<html>`: é ele que faz o CSS reagir ao
     * claro/escuro do ORGANIZADOR sem lógica de cliente.
     */
    const escopo = page.locator('[data-theme-mode]');

    await expect(escopo).toHaveCount(1);
    await expect(escopo).toHaveAttribute('data-theme-mode', 'dark');

    const secao = page.getByTestId('agora');

    await expect(secao).toBeVisible();
    await expect(page.getByTestId(`agora-item-${atividadeEscuraId}`)).toContainText(
      ATIVIDADE_ESCURA_TITULO,
    );

    /**
     * O nó que a dívida media. Ele é `text-muted-foreground` (token da PLATAFORMA)
     * desenhado sobre a superfície do organizador — o par exato da E84.
     */
    const legenda = page.getByTestId('agora-legenda');

    await expect(legenda).toBeVisible();
    await expect(legenda).toContainText('em curso neste momento');

    await expect(page.getByTestId(`agora-sala-${SALA_ESCURA}`)).toBeVisible();

    await expectNoCriticalViolations(
      page,
      `aba "acontecendo agora" com tema ESCURO do organizador (/t/${tenantSlug}/eventos/<slug>?aba=agora)`,
    );
  });

  test('a aba "Acontecendo agora" com o VISITANTE no escuro não tem violação crítica', async ({
    page,
    baseURL,
  }) => {
    await signInAs(page, adminEmail);

    /**
     * A escolha do visitante entra ANTES da navegação (o layout raiz lê o cookie no
     * servidor): a página chega com a rampa escura da plataforma desde a primeira
     * resposta, e não aplicada depois por JavaScript — que é o que não queremos.
     */
    await page.context().addCookies([
      { name: 'ef_tema', value: 'escuro', url: baseURL ?? 'http://localhost:3000' },
    ]);

    await page.goto(`/t/${tenantSlug}/eventos/${eventoEmCursoSlug}?aba=agora`);

    /** A prova de que o SERVIDOR entregou o escuro do visitante. */
    await expect(page.locator('html')).toHaveAttribute('data-tema', 'escuro');

    await expect(page.getByTestId('agora')).toBeVisible();
    await expect(page.getByTestId('agora-legenda')).toBeVisible();

    await expectNoCriticalViolations(
      page,
      `aba "acontecendo agora" com VISITANTE no escuro (/t/${tenantSlug}/eventos/<slug>?aba=agora · ef_tema=escuro)`,
    );

    /**
     * O cookie volta ao CLARO para o resto do arquivo: ele é do CONTEXTO do navegador, e
     * um caso seguinte mediria o escuro sem ter pedido. `claro` é escolha explícita de
     * propósito — sem cookie o modo é o do SISTEMA, e a suíte passaria a depender da
     * preferência da máquina que a roda (a mesma nota do caso do painel escuro da F61).
     */
    await page.context().addCookies([
      { name: 'ef_tema', value: 'claro', url: baseURL ?? 'http://localhost:3000' },
    ]);
  });

  /**
   * ─────────────────────────────────────────────────────────────────────────────
   *  A ABA "SEGMENTOS" E A PÁGINA DE DESCADASTRO ENTRAM NO PORTÃO (FASE 67)
   * ─────────────────────────────────────────────────────────────────────────────
   *  A fase entregou duas superfícies novas, e nenhuma das duas tinha varredura:
   *
   *    • **a aba "Segmentos"** (`?aba=segmentos`) — o formulário `GET` com os campos
   *      que o CATÁLOGO declara (seleção, data, hora, número), o resultado com as
   *      frases explicativas, a prévia da lista e o passo de confirmação. É a tela
   *      mais densa da fase, e é onde rótulo ausente e contraste fora do token
   *      aparecem;
   *    • **a página de descadastro** (`/t/<slug>/descadastro/<token>`, SEM LOGIN) —
   *      a tela que a pessoa abre de um e-mail. É pública e é acessível por qualquer
   *      um que tenha o endereço, então ela é a superfície mais exposta da fase.
   *
   *  ─────────────────────────────────────────────────────────────────────────────
   *  POR QUE OS CASOS AFIRMAM O CONTEÚDO ANTES DE VARRER
   *  ─────────────────────────────────────────────────────────────────────────────
   *  O `axe` mede o que está no DOM, e "a tela esvaziou" não é violação de regra
   *  nenhuma. Sem as asserções, uma aba que perdesse o resultado — ou uma página que
   *  não desenhasse os dois blocos da promessa — passaria IGUAL, e o portão estaria
   *  medindo uma tela que ninguém usa.
   *
   *  O segmento entra MONTADO (a definição vai na URL, que é como a tela funciona) e
   *  COM RESULTADO: a administradora está inscrita na atividade da fixture, então a
   *  contagem é 1 e a lista tem uma pessoa. Um segmento sem resultado desenharia o
   *  estado vazio e nenhuma das frases.
   */
  test('a aba "Segmentos" da comunicação não tem violação crítica', async ({ page }) => {
    await signInAs(page, adminEmail);

    const query = new URLSearchParams({
      aba: 'segmentos',
      segmento: '1',
      evento: eventId,
      c0: 'inscrito-na-atividade',
      p0_atividade: atividadeInternaId,
    });

    await page.goto(`/t/${tenantSlug}/administracao/comunicacao?${query.toString()}`);

    /** A aba certa está ativa, e a caixa de saída continua ao lado. */
    await expect(page.getByTestId('communication-tab-segmentos')).toHaveAttribute(
      'aria-current',
      'page',
    );

    /** O formulário com os campos que o CATÁLOGO declara — e o resultado com frases. */
    await expect(page.getByTestId('segment-form')).toBeVisible();
    await expect(page.locator('select[name="p0_atividade"]')).toBeVisible();
    await expect(page.getByTestId('segment-count')).toHaveText('1');
    await expect(page.getByTestId('segment-explanation')).toContainText(
      'Quem está inscrito na atividade',
    );
    await expect(page.getByTestId('segment-people')).toBeVisible();

    /**
     * O bloco dos MARCADORES é a peça de texto novo da fatia 3 (`{nome}`,
     * `{instituicao}`, `{evento}`), e ele só existe porque o formulário está na tela.
     */
    await expect(page.getByTestId('segment-marker-note')).toContainText('{nome}');
    await expect(page.getByTestId('segment-template-note')).toContainText('descadastro');

    await expectNoCriticalViolations(
      page,
      `aba "segmentos" da comunicação (/t/${tenantSlug}/administracao/comunicacao?aba=segmentos)`,
    );
  });

  /**
   * A PÁGINA DE DESCADASTRO, NOS DOIS ESTADOS (FASE 67 · fatia 3).
   *
   * É a tela SEM LOGIN: quem a abre vem de um e-mail, muitas vezes sem nunca ter
   * entrado na plataforma. Ela desenha o bloco de situação, os DOIS blocos da
   * promessa (o que para e o que continua) e os formulários — o de saída e o de
   * volta. Nada disso tinha histórico de varredura.
   *
   * ─────────────────────────────────────────────────────────────────────────────
   *  POR QUE SÃO DOIS CASOS, E NÃO UM
   * ─────────────────────────────────────────────────────────────────────────────
   *  Os dois estados desenham DOM DIFERENTE, e a diferença não é cosmética: quem
   *  está DENTRO vê o formulário de saída e o caminho de volta avulso; quem está
   *  FORA vê a data em que saiu (`unsubscribe-since`) e o bloco "Voltar a receber"
   *  no lugar do de confirmação. Um caso só mediria metade dos nós que a fase criou
   *  — e o estado "fora" é justamente o que a pessoa encontra quando volta ao
   *  endereço, que é o uso mais comum de uma página de descadastro.
   *
   * O endereço é DERIVADO pelo serviço (`unsubscribeUrlFor`), com o token de
   * verdade: é o mesmo endereço que o rodapé do e-mail leva, porque o token é
   * determinístico por (instituição, pessoa).
   */
  test('a página de descadastro (recebendo) não tem violação crítica', async ({ page }) => {
    const endereco = unsubscribeUrlFor({ tenantSlug, tenantId, userId: adminId });

    if (!endereco) throw new Error('Não foi possível derivar o endereço de descadastro.');

    await page.goto(endereco);

    await expect(page.getByTestId('unsubscribe-state')).toBeVisible();
    await expect(page.getByTestId('unsubscribe-state-value')).toHaveAttribute('data-out', 'false');

    /** Os dois blocos da promessa — o que a página existe para dizer. */
    await expect(page.getByTestId('unsubscribe-what-stops')).toContainText('recados em massa');
    await expect(page.getByTestId('unsubscribe-keeps-list')).toContainText('Certificado');

    /** E os dois formulários, os dois no DOM: sair e voltar a receber. */
    await expect(page.getByTestId('unsubscribe-form')).toBeVisible();
    await expect(page.getByTestId('resubscribe-form')).toBeVisible();

    await expectNoCriticalViolations(
      page,
      `página de descadastro, recebendo (/t/${tenantSlug}/descadastro/<token>)`,
    );
  });

  test('a página de descadastro (fora da lista) não tem violação crítica', async ({ page }) => {
    const saida = await unsubscribePerson({
      tenantId,
      userId: adminId,
      channel: 'MANUAL',
      reason: 'Fixture da varredura de acessibilidade da FASE 67.',
    });

    if (!saida.ok) throw new Error(`Falha ao descadastrar a fixture: ${saida.message}`);

    const endereco = unsubscribeUrlFor({ tenantSlug, tenantId, userId: adminId });
    if (!endereco) throw new Error('Não foi possível derivar o endereço de descadastro.');

    await page.goto(endereco);

    await expect(page.getByTestId('unsubscribe-state-value')).toHaveAttribute('data-out', 'true');
    await expect(page.getByTestId('unsubscribe-since')).toBeVisible();
    await expect(page.getByTestId('resubscribe-form')).toBeVisible();
    await expect(page.getByTestId('unsubscribe-confirm-submit')).toHaveCount(0);

    await expectNoCriticalViolations(
      page,
      `página de descadastro, fora da lista (/t/${tenantSlug}/descadastro/<token>)`,
    );

    /**
     * ─────────────────────────────────────────────────────────────────────────────
     *  A ADMINISTRADORA FICA FORA DA LISTA ATÉ O FIM DO ARQUIVO — E ISSO É INÓCUO
     * ─────────────────────────────────────────────────────────────────────────────
     *  O que o descadastro muda é só o que uma CAMPANHA alcança; nenhuma das outras
     *  telas deste arquivo consulta essa condição (nem a caixa de saída, nem o
     *  painel, nem o diretório). A varredura anterior, que mediria a aba "Segmentos"
     *  com a pessoa fora, roda ANTES desta — e é isso que dá aos dois casos a
     *  cobertura dos dois estados.
     */
    await expect(page.getByTestId('unsubscribe-state')).toBeVisible();
  });

  test('o diretório de participantes não tem violação crítica', async ({ page }) => {    await signInAs(page, adminEmail);

    await page.goto(`/t/${tenantSlug}/participantes`);
    await expect(page.getByRole('main').last()).toBeVisible();

    /**
     * Esta é a tela mais DENSA do sistema num só lugar: filtros, tabela, seleção e o
     * painel de exportação da FASE 49 — o melhor alvo para o portão pegar rótulo
     * ausente, nome de botão e contraste fora do token de aviso.
     */
    await expectNoCriticalViolations(page, `diretório de participantes (/t/${tenantSlug}/participantes)`);
  });

  // ───────────────────────────────────────────────────────────────────────────────
  //  A RAIZ DO EVENTO E A TELA DE EXEMPLO (FASE 77)
  // ───────────────────────────────────────────────────────────────────────────────
  /**
   * ─────────────────────────────────────────────────────────────────────────────
   *  DUAS SUPERFÍCIES NOVAS NA MESMA FASE, E NENHUMA DELAS É "MAIS UMA TELA"
   * ─────────────────────────────────────────────────────────────────────────────
   *  A raiz do evento ganhou **um bloco de texto com links** (o caminho de partida,
   *  dentro da prontidão) e **um painel de formulário** (a exportação, dentro de
   *  "Operar"). São justamente os dois lugares onde o `axe` morde: link com nome
   *  ambíguo (`link-name` passa, `identical-links-same-purpose` é best-practice) e
   *  formulário com botão sem rótulo próprio — e ainda a faixa de `Badge` com
   *  `withDot`, que é um nó de cor a mais sobre a superfície do cartão.
   *
   *  A tela de exemplo é densa de outro jeito: sete seções, três tabelas e um
   *  `Alert` de aviso (a variante de cor que a FASE 52 mediu e separou). Ela nasceu
   *  **sem consulta** e **sem escrita**, mas isso não a dispensa do portão: quem
   *  chega nela é, por definição, quem **não sabe usar** o produto.
   *
   *  As duas asserções antes da varredura são o que impede o caso de passar medindo
   *  MENOS do que a fase entregou: sem `event-launch-path` visível, a raiz seria a
   *  tela antiga; sem `event-export`, o painel não teria renderizado (o gate exige
   *  `participant:read`, que a administradora tem — o teste NÃO pode passar se o
   *  gate começar a negar por engano).
   */
  test('a raiz do evento com o caminho de partida e a nova tela de participantes não têm violação crítica', async ({
    page,
  }) => {
    await signInAs(page, adminEmail);

    await page.goto(`/t/${tenantSlug}/administracao/eventos/${eventId}`);

    await expect(page.getByTestId('event-launch-path')).toBeVisible();
    await expect(page.getByTestId('event-launch-path-summary')).toBeVisible();

    await expectNoCriticalViolations(
      page,
      `raiz do evento com caminho de partida (/t/${tenantSlug}/administracao/eventos/<id>)`,
    );

    await page.goto(`/t/${tenantSlug}/administracao/eventos/${eventId}/participantes`);
    await expect(page.getByTestId('event-export')).toBeVisible();
    await expect(page.getByTestId('event-export-create-participantes')).toBeVisible();
    await expect(page.getByTestId('event-export-create-presencas')).toBeVisible();

    await expectNoCriticalViolations(
      page,
      `participantes do evento (/t/${tenantSlug}/administracao/eventos/<id>/participantes)`,
    );
  });

  // ───────────────────────────────────────────────────────────────────────────────
  //  A EMISSÃO EM LOTE DO EVENTO (FASE 85 · fatia 1)
  // ───────────────────────────────────────────────────────────────────────────────
  test('a tela de certificados do evento não tem violação crítica', async ({ page }) => {
    await signInAs(page, adminEmail);

    /**
     * ─────────────────────────────────────────────────────────────────────────────
     *  A TELA NOVA ENTRA NO PORTÃO (a exigência da F58)
     * ─────────────────────────────────────────────────────────────────────────────
     *  A fatia entregou uma superfície de GESTÃO que recebe permissão
     *  (`certificate:issue`) e nasceu fora do `axe` — é exatamente a forma do
     *  defeito da F66: **a catraca não cobria o alvo**. A tela tem o painel de
     *  lote inteiro: título de seção, `fieldset` com `legend`, quatro caixas
     *  rotuladas, um botão de envio e o link do inventário. Sem a espera pelo
     *  painel, a varredura mediria uma página que ainda não o desenhou.
     *
     *  A FASE 85 (fatia 2) acrescentou a SIMULAÇÃO: quatro `StatCard`, a frase da
     *  estimativa, o estado da fila e a lista de descartados dentro de um
     *  `<details>` NATIVO. A estrutura mudou o suficiente para o caso ser
     *  reescrito — e a lista é ABERTA antes da varredura: conteúdo escondido num
     *  `<details>` fechado não é medido, e um `<li>` sem contraste passaria.
     *
     *  A FASE 86 (fatia 5) acrescentou a REGRA DE PRESENÇA: um `<dl>` com quatro
     *  pares de termo/definição e, para quem tem `event:manage`, dois campos
     *  numéricos com `label`, `hint` e o botão de salvar. É a forma de estrutura
     *  que o `axe` mede (`label`, `aria-describedby`, botão com nome) — a seção
     *  entra no caso para a catraca não ficar cega justamente na superfície nova.
     */
    await page.goto(`/t/${tenantSlug}/administracao/eventos/${eventId}/certificados`);

    await expect(page.getByTestId('issue-panel')).toBeVisible();
    await expect(page.getByTestId('issue-panel-event')).toBeVisible();
    await expect(page.getByTestId('issue-scope')).toBeVisible();
    await expect(page.getByTestId('issue-eligible')).toBeVisible();
    await expect(page.getByTestId('issue-discarded-count')).toBeVisible();
    await expect(page.getByTestId('issue-certificates')).toBeVisible();
    await expect(page.getByTestId('issue-estimate')).toBeVisible();
    await expect(page.getByTestId('issue-queue')).toBeVisible();
    await expect(page.getByTestId('issue-batch')).toBeVisible();
    await expect(page.getByTestId('certificate-inventory-link')).toBeVisible();
    await expect(page.getByTestId('event-template-summary')).toBeVisible();
    await expect(page.getByTestId('event-template-list')).toBeVisible();

    // A política de presença e o formulário de edição (FASE 86 · fatia 5).
    await expect(page.getByTestId('certificate-policy')).toBeVisible();
    await expect(page.getByTestId('certificate-policy-current')).toBeVisible();
    await expect(page.getByTestId('certificate-policy-form')).toBeVisible();
    await expect(page.getByTestId('certificate-policy-min-ratio')).toBeVisible();
    await expect(page.getByTestId('certificate-policy-min-minutes')).toBeVisible();
    await expect(page.getByTestId('certificate-policy-save')).toBeVisible();

    await page.getByTestId('issue-discarded-summary').click();
    await expect(page.getByTestId('issue-discarded')).toBeVisible();

    await expectNoCriticalViolations(
      page,
      `certificados do evento (/t/${tenantSlug}/administracao/eventos/<id>/certificados)`,
    );
  });

  test('a tela de modelos de certificado com o campo do corpo não tem violação crítica', async ({
    page,
  }) => {
    await signInAs(page, adminEmail);

    /**
     * ─────────────────────────────────────────────────────────────────────────────
     *  A PÁGINA DE MODELOS ENTRA NO PORTÃO (FASE 86 · fatia 3)
     * ─────────────────────────────────────────────────────────────────────────────
     *  O editor ganhou uma superfície densa: `textarea` do gabarito, a legenda com
     *  DOZE botões de inserir, contador, erros do validador e duas prévias. Nenhum
     *  dos casos deste arquivo abria `/administracao/certificados/modelos`, então a
     *  catraca não cobria o alvo — a mesma forma do defeito da F66.
     *
     *  O caminho é barato e não precisa de fixture: o modelo pronto abre o editor, e
     *  trocar o tipo do terceiro elemento para `BODY` revela o campo e a legenda (o
     *  `<select>` é o mesmo da tela, não um estado inventado pelo teste). O `BODY`
     *  vazio põe no DOM também a lista de erros do validador.
     */
    // Desde a FASE 148 o editor nasce da criação em 2 etapas, em rota própria.
    await page.goto(`/t/${tenantSlug}/administracao/certificados/modelos/novo?preset=classico-institucional`);
    await page.getByTestId('template-name').fill('Modelo Acessível');
    await page.getByTestId('template-create-step-submit').click();
    await page.waitForURL(/\/editar\?salvo=1$/);

    await expect(page.getByTestId('template-editor')).toBeVisible();
    await expect(page.getByTestId('template-preview')).toBeVisible();
    await expect(page.getByTestId('template-preview-worst-svg')).toBeVisible();

    await page.getByTestId('elements-advanced-toggle').click();
    await page.getByLabel('Tipo do elemento 3').selectOption('BODY');
    await expect(page.getByTestId('body-field-2')).toBeVisible();
    await expect(page.getByTestId('body-variable-legend-2')).toBeVisible();
    await expect(page.getByTestId('body-errors-2')).toBeVisible();

    await expectNoCriticalViolations(
      page,
      `modelos de certificado (/t/${tenantSlug}/administracao/certificados/modelos)`,
    );
  });

  test('a tela de modelos do EVENTO não tem violação crítica', async ({ page }) => {
    await signInAs(page, adminEmail);

    /**
     * ─────────────────────────────────────────────────────────────────────────────
     *  A SUB-ROTA NOVA ENTRA NO PORTÃO (FASE 86 · fatia 4)
     * ─────────────────────────────────────────────────────────────────────────────
     *  A tela do evento acrescenta ao editor duas superfícies que a da instituição
     *  não tem: o alvo FIXO (texto no lugar do `<select>`) e a lista de modelos
     *  HERDADOS. E o caminho é o mesmo do modelo pronto — sem fixture, porque o que
     *  se mede é o render inteiro (galeria, presets, editor e a seção herdada).
     *
     *  Uma varredura só na tela da instituição deixaria esta de fora: é a forma do
     *  defeito da F66/F58 — a catraca não cobria o alvo.
     */
    // Desde a FASE 148 o editor nasce da criação em 2 etapas, em rota própria.
    await page.goto(`/t/${tenantSlug}/administracao/eventos/${eventId}/certificados/modelos/novo?preset=classico-institucional`);
    await page.getByTestId('template-name').fill('Modelo Acessível do Evento');
    await page.getByTestId('template-create-step-submit').click();
    await page.waitForURL(/\/editar\?salvo=1$/);

    await expect(page.getByTestId('template-editor')).toBeVisible();
    await expect(page.getByTestId('template-event-fixed')).toBeVisible();
    await expect(page.getByTestId('template-preview')).toBeVisible();

    await expectNoCriticalViolations(
      page,
      `modelos de certificado do evento (/t/${tenantSlug}/administracao/eventos/<id>/certificados/modelos)`,
    );
  });

  test('a tela do evento de exemplo não tem violação crítica', async ({ page }) => {
    await signInAs(page, adminEmail);

    /**
     * A guarda é de VÍNCULO (a administradora tem), e a tela não busca nada: a
     * varredura mede o render inteiro sem depender de fixture — o que ela prova é
     * que a fixture estática também passa pelo mesmo portão das telas com dado.
     */
    await page.goto(`/t/${tenantSlug}/exemplo`);

    await expect(page.getByTestId('demo-banner')).toBeVisible();
    await expect(page.getByTestId('demo-evento')).toBeVisible();
    await expect(page.getByTestId('demo-programacao')).toBeVisible();

    await expectNoCriticalViolations(page, `evento de exemplo (/t/${tenantSlug}/exemplo)`);
  });

  // ───────────────────────────────────────────────────────────────────────────────
  //  As VISTAS do quadro de demandas (FASE 57) — uma varredura por vista
  // ───────────────────────────────────────────────────────────────────────────────
  test('o quadro de demandas (Kanban) não tem violação crítica', async ({ page }) => {
    await signInAs(page, adminEmail);

    await page.goto(`/t/${tenantSlug}/administracao/eventos/${eventId}/demandas`);
    await expect(page.getByTestId('demand-board-kanban')).toBeVisible();

    await expectNoCriticalViolations(
      page,
      `quadro de demandas · Kanban (/t/${tenantSlug}/administracao/eventos/<id>/demandas)`,
    );
  });

  test('o quadro de demandas (Gantt) não tem violação crítica', async ({ page }) => {
    await signInAs(page, adminEmail);

    /**
     * O Gantt é a vista com mais texto pequeno e mais cor fora do token: eixo de dias,
     * barras com tom por situação e a faixa "sem data". Se a acessibilidade valesse só
     * para o Kanban, esta tela nasceria fora do portão.
     */
    await page.goto(`/t/${tenantSlug}/administracao/eventos/${eventId}/demandas?vista=gantt`);
    await expect(page.getByTestId('demand-gantt')).toBeVisible();

    await expectNoCriticalViolations(
      page,
      `quadro de demandas · Gantt (/t/${tenantSlug}/administracao/eventos/<id>/demandas?vista=gantt)`,
    );
  });

  test('o quadro de demandas (calendário) não tem violação crítica', async ({ page }) => {
    await signInAs(page, adminEmail);

    await page.goto(`/t/${tenantSlug}/administracao/eventos/${eventId}/demandas?vista=calendario`);
    await expect(page.getByTestId('demand-calendar')).toBeVisible();

    await expectNoCriticalViolations(
      page,
      `quadro de demandas · Calendário (/t/${tenantSlug}/administracao/eventos/<id>/demandas?vista=calendario)`,
    );
  });

  test('a ficha da demanda e as colunas do quadro não têm violação crítica', async ({ page }) => {
    await signInAs(page, adminEmail);

    const quadro = `/t/${tenantSlug}/administracao/eventos/${eventId}/demandas`;

    await page.goto(quadro);
    await page.getByTestId('demand-create').locator(':scope > summary').click();
    await page.locator('[data-testid^="demand-card-title-"]').first().click();
    await expect(page.getByTestId('demand-detail-facts')).toBeVisible();
    await page.getByTestId('demand-detail-edit').locator(':scope > summary').click();
    await expectNoCriticalViolations(page, `ficha da demanda (${quadro}/<id>)`);

    await page.goto(`${quadro}/colunas`);
    await expect(page.getByTestId('demand-columns-config')).toBeVisible();
    await expectNoCriticalViolations(page, `colunas do quadro (${quadro}/colunas)`);
  });

  // ───────────────────────────────────────────────────────────────────────────────
  //  A FILA DE DENÚNCIAS (FASE 56 · dívida E62) — tela de PLATAFORMA
  // ───────────────────────────────────────────────────────────────────────────────
  test('a fila de denúncias da plataforma não tem violação crítica', async ({ page }) => {
    await signInAs(page, superEmail);

    await page.goto('/superadmin/denuncias');
    await expect(page.getByTestId('moderation-queue')).toBeVisible();

    /**
     * A fila traz o relato de quem denunciou e o formulário de decisão (nota + dispensar
     * + ocultar). É onde uma decisão de moderação é tomada: se ela não for operável por
     * teclado e leitor de tela, quem decide fica sem o caminho.
     */
    await expectNoCriticalViolations(page, 'fila de denúncias (/superadmin/denuncias)');
  });

  // ───────────────────────────────────────────────────────────────────────────────
  //  A TELA DA API DO EVENTO (FASE 72 · fatia 3)
  // ───────────────────────────────────────────────────────────────────────────────
  test('a tela da API do organizador não tem violação crítica', async ({ page }) => {
    await signInAs(page, adminEmail);

    /**
     * A fixture deixa a chave ATIVA e uma seção ligada (ver o `beforeAll`): é a tela
     * completa — o aviso de credencial, os três interruptores, os `<pre>` das cinco
     * prévias (uma 200 e as outras 404) e a documentação. O estado vazio mediria
     * muito menos do que o organizador vê.
     */
    await page.goto(`/t/${tenantSlug}/administracao/eventos/${eventId}/api`);
    await expect(page.getByTestId('event-api-page')).toBeVisible();
    await expect(page.getByTestId('event-api-key-state-title')).toHaveText('Chave ativa');
    await expect(page.getByTestId('event-api-preview-status-evento')).toHaveText('HTTP 200');

    await expectNoCriticalViolations(
      page,
      `API do evento (/t/${tenantSlug}/administracao/eventos/<id>/api)`,
    );
  });

  // ───────────────────────────────────────────────────────────────────────────────
  //  A PÁGINA DE CHAMADAS COM O CARTÃO DO RESULTADO (FASE 73 · fatia 3)
  // ───────────────────────────────────────────────────────────────────────────────
  test('a página de chamadas com o cartão do resultado não tem violação crítica', async ({
    page,
  }) => {
    await signInAs(page, adminEmail);

    /**
     * A fixture traz DUAS chamadas com resultado (ver o `beforeAll`): a parcial, com o
     * texto, a lista e os três gestos de edição, e a final, com o reabrir. A espera é
     * pelo CARTÃO — e não pelo clique —, e confere que o texto, uma caixa rotulada, a
     * prévia e o reabrir existem antes de varrer: sem eles o `axe` mediria um cartão
     * desmontado e passaria sem medir o que a fase entregou.
     */
    await page.goto(`/t/${tenantSlug}/administracao/eventos/${eventId}/chamadas`);
    /** A chamada com resultado final nasce recolhida (não pede ação): abrir as duas. */
    await openDetails(page, `call-details-${chamadaParcialId}`);
    await openDetails(page, `call-details-${chamadaFinalId}`);

    const cartaoParcial = page.getByTestId(`call-result-${chamadaParcialId}`);
    const cartaoFinal = page.getByTestId(`call-result-${chamadaFinalId}`);

    await expect(cartaoParcial).toBeVisible();
    await expect(cartaoFinal).toBeVisible();

    await expect(page.getByTestId(`call-result-text-${chamadaParcialId}`)).toBeVisible();
    await expect(
      page
        .getByTestId(`call-result-option-${submissaoParcialPublicadaId}`)
        .getByRole('checkbox'),
    ).toBeChecked();
    await expect(page.getByTestId(`call-result-preview-${chamadaParcialId}`)).toContainText(
      'A lista dos trabalhos aprovados desta chamada está abaixo.',
    );
    /**
     * O REABRIR mora dentro do `<details>` de confirmação (é o padrão da F70/F72: a
     * consequência é lida ANTES do clique). Fechado, o botão não entra na varredura —
     * e o portão mediria três dos quatro gestos. Abrir o `<details>` é o gesto que o
     * organizador faz, e é ele que põe o quarto botão à vista.
     */
    await page
      .getByTestId(`call-result-reopen-${chamadaFinalId}`)
      .locator('summary')
      .click();
    await expect(
      page.getByTestId(`call-result-action-REABRIR-${chamadaFinalId}`),
    ).toBeVisible();

    await expectNoCriticalViolations(
      page,
      `chamadas com o resultado do organizador (/t/${tenantSlug}/administracao/eventos/<id>/chamadas)`,
    );
  });

  // ───────────────────────────────────────────────────────────────────────────────
  //  AS PÁGINAS DE ERRO DA CASCA AUTENTICADA (FASE 75 · decisão 4)
  // ───────────────────────────────────────────────────────────────────────────────
  /**
   * ─────────────────────────────────────────────────────────────────────────────
   *  AS DUAS TELAS ONDE A PESSOA JÁ ESTÁ SEM SAÍDA
   * ─────────────────────────────────────────────────────────────────────────────
   *  A área pública já mediu o par dela (no bloco de telas públicas). Aqui entram as
   *  telas que só existem DENTRO da casca — com a barra lateral, o bloco de conta e o
   *  contexto da instituição em volta.
   *
   *  Elas são mais densas do que parecem: o `<main>` divide a tela com a navegação
   *  inteira, e um cartão com dois botões precisa continuar alcançável por teclado
   *  sem que o foco caia num elemento escondido da barra recolhida.
   */
  test('a página de não encontrado do painel não tem violação crítica', async ({ page }) => {
    await signInAs(page, adminEmail);

    /**
     * Um UUID VÁLIDO que não existe: o caminho do `notFound()` normal (404), e não o
     * do id malformado — esse é o caso da página de erro, logo abaixo.
     */
    await page.goto(`/t/${tenantSlug}/administracao/eventos/${randomUUID()}`);

    const tela = page.getByTestId('area-not-found-app');
    await expect(tela).toBeVisible();
    await expect(tela).toContainText('Página não encontrada');
    await expect(tela.getByRole('link', { name: 'Voltar ao painel' })).toBeVisible();

    await expectNoCriticalViolations(
      page,
      `página de não encontrado do painel (/t/${tenantSlug}/administracao/eventos/<id inexistente>)`,
    );
  });

  test('a página de erro do painel não tem violação crítica', async ({ page }) => {
    /**
     * ═══════════════════════════════════════════════════════════════════════════════
     *  A PÁGINA DE ERRO AGORA É MEDIDA POR RENDER, NÃO POR UMA ROTA QUE ESTOURA
     *  (FASE 76 · fatia 3)
     * ═══════════════════════════════════════════════════════════════════════════════
     *
     *  Até a F75 este caso navegava para `/administracao/eventos/nao-e-uuid`: o
     *  texto ia ao Prisma, o Postgres recusava e o boundary desenhava a página de
     *  erro (armadilha 25). A F76 fechou esse caminho — o formato inválido agora é
     *  404 antes da consulta —, e a rota deixou de produzir o 500 que dava acesso à
     *  tela. Sem uma rota feita para falhar (e inventar uma seria medir o teste), a
     *  prova honesta é o RENDER estático do componente.
     *
     *  O Playwright não transforma o `.tsx` do app no próprio processo (o runtime
     *  de JSX dele devolve um objeto `{__pw_type, ...}`, e não um elemento React).
     *  Por isso o HTML vem de `tests/e2e/fixtures/f76-area-error-app.html`, gerado
     *  por `renderToStaticMarkup` e PRESO ao componente por igualdade exata em
     *  `tests/unit/f76-pagina-de-erro-axe.test.ts`: se a tela mudar e o fixture não,
     *  o teste de unidade reprova antes deste aqui medir um retrato velho.
     *
     *  O que se ganha mantendo o caso AQUI: o `axe` roda no Chromium, com o CSS da
     *  casa — inclusive `color-contrast`, que o jsdom não consegue medir. A
     *  cobertura da página de erro não cai: sai do caminho "rota 500" e entra no
     *  render, com a mesma régua WCAG AA e a mesma lista de isenções (vazia).
     */
    await page.goto('/');

    const css = await page.evaluate(() =>
      Array.from(document.querySelectorAll('link[rel="stylesheet"]')).map((link) =>
        link.getAttribute('href'),
      ),
    );

    expect(css.length, 'a página inicial não carregou o CSS da casa').toBeGreaterThan(0);

    const html = readFileSync(
      join(process.cwd(), 'tests/e2e/fixtures/f76-area-error-app.html'),
      'utf8',
    );

    /**
     * O fixture usa o slug `ufba-demo` (o mesmo do retrato); o alvo aqui é a TELA,
     * não o tenant da fixture. O href é conferido pela forma que o componente monta.
     */
    await page.setContent(
      `<!doctype html><html lang="pt-BR"><head><title>Página de erro</title>${css
        .filter((href): href is string => Boolean(href))
        .map((href) => `<link rel="stylesheet" href="${href}">`)
        .join('')}</head><body>${html}</body></html>`,
      { waitUntil: 'networkidle' },
    );

    const tela = page.getByTestId('area-error-app');
    await expect(tela).toBeVisible();
    await expect(tela).toContainText('Não foi possível abrir esta página');
    await expect(tela).toContainText('A falha foi do nosso lado, não sua');
    await expect(tela.getByRole('button', { name: 'Tentar de novo' })).toBeVisible();
    await expect(tela.getByRole('link', { name: 'Voltar ao painel' })).toHaveAttribute(
      'href',
      '/t/ufba-demo/dashboard',
    );

    await expectNoCriticalViolations(
      page,
      'página de erro do painel (render estático do componente area-error)',
    );
  });
});
