/**
 * FASE 175 — catracas que varrem o código inteiro, num lugar só.
 *
 * Uma catraca lê o código-fonte porque a regra que ela protege É sobre o código —
 * "ninguém mais faz X" —, não sobre o que a tela faz. Essas regras moravam espalhadas
 * nos testes das fases que as criaram, misturadas com buscas de texto que só fingiam
 * testar comportamento. Aqui ficam só as de varredura, cada uma com a regra que protege
 * e a fase que a criou. Comportamento se prova usando a tela (tests/componentes, E2E).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { hasAuditEntityLabel } from '@/domain/admin/audit-presentation-rules';
import { GAMIFICATION_FACTS } from '@/domain/gamification/gamification-facts';
import { MISSION_FILTER_TRIGGERS } from '@/domain/gamification/mission-form-rules';

const RAIZ = process.cwd();

function arquivosDe(pasta: string): string[] {
  return (readdirSync(join(RAIZ, pasta), { recursive: true }) as string[])
    .map((rel) => join(pasta, rel).replace(/\\/g, '/'))
    .filter((rel) => rel.endsWith('.ts') || rel.endsWith('.tsx'));
}

const FONTES = arquivosDe('src').map((rel) => ({ rel, texto: readFileSync(join(RAIZ, rel), 'utf8') }));
const CLIENTES = FONTES.filter(({ texto }) => /^\s*['"]use client['"]/.test(texto));

// ─── O número de testes que leem o código-fonte só desce ─────────────────────────
// Ler o `.tsx` num teste é o atalho que parece prova e não é: o texto continua lá com
// a tela quebrada (FASE 175). A leitura é legítima quando a REGRA é sobre o código
// (este arquivo, listas congeladas, fonte única); para comportamento, use a tela.
// Quem tirar uma leitura baixa o teto; quem precisar de uma nova, justifica no PR.
const TETO_DE_ARQUIVOS_QUE_LEEM_SRC = 78;

function testesQueLeemSrc(): string[] {
  return ['tests/unit', 'tests/integration', 'tests/componentes']
    .flatMap((pasta) => arquivosDeTeste(pasta))
    .filter((rel) => {
      const texto = readFileSync(join(RAIZ, rel), 'utf8');
      return /readFileSync|readdirSync/.test(texto) && /['"`]src(\/|['"`])/.test(texto);
    });
}

function arquivosDeTeste(pasta: string): string[] {
  return (readdirSync(join(RAIZ, pasta), { recursive: true }) as string[])
    .map((rel) => join(pasta, rel).replace(/\\/g, '/'))
    .filter((rel) => /\.test\.tsx?$/.test(rel));
}

describe('F175 · catracas de código', () => {
  it(`no máximo ${TETO_DE_ARQUIVOS_QUE_LEEM_SRC} arquivos de teste leem o código-fonte — e nenhum de componente`, () => {
    const leem = testesQueLeemSrc();
    expect(leem.filter((rel) => rel.startsWith('tests/componentes/'))).toEqual([]);
    expect(leem.length, leem.join('\n')).toBeLessThanOrEqual(TETO_DE_ARQUIVOS_QUE_LEEM_SRC);
  });

  it('a varredura enxerga o código (sanidade: sem isto, as catracas abaixo passariam vazias)', () => {
    expect(FONTES.length).toBeGreaterThan(500);
    expect(CLIENTES.length).toBeGreaterThan(100);
  });

  // FASE 106 · ADR-437 — confirmação é o <ConfirmDialog> do sistema: o diálogo nativo
  // não tem o texto, o tom nem o foco do produto, e bloqueia a aba inteira.
  it('ninguém chama window.confirm, window.alert ou window.prompt', () => {
    const violacoes = FONTES.filter(({ texto }) => /\bwindow\.(confirm|alert|prompt)\s*\(/.test(texto)).map(
      ({ rel }) => rel,
    );
    expect(violacoes).toEqual([]);
  });

  // FASE 107 · ADR-441 — o link interno passa pelo AppLink, que acende a barra de
  // progresso; um next/link direto navega sem dar sinal de que algo está acontecendo.
  it('nenhum componente cliente além do AppLink importa next/link', () => {
    const violacoes = CLIENTES.filter(
      ({ rel, texto }) => rel !== 'src/components/ui/app-link.tsx' && /from\s+['"]next\/link['"]/.test(texto),
    ).map(({ rel }) => rel);
    expect(violacoes).toEqual([]);
  });

  // FASE 73 → 175 — HTML cru na tela é por onde texto de terceiro vira script. A F73
  // proibia na página pública da chamada, lendo UM arquivo; a lista abaixo é a de hoje,
  // congelada: só diminui. Entrar nela exige justificar no PR por que o HTML é confiável.
  it('dangerouslySetInnerHTML só nos arquivos que já o usavam (lista congelada)', () => {
    const LISTA_CONGELADA = [
      'src/app/t/[tenantSlug]/(public)/eventos/[eventSlug]/anais/[protocol]/page.tsx',
      'src/components/admin/certificate-template-create-step.tsx',
      'src/components/admin/certificate-template/template-preview-panel.tsx',
      'src/components/admin/certificate-templates-screen.tsx',
      'src/components/credentials/own-badge.tsx',
    ];
    const usam = FONTES.filter(({ texto }) => texto.includes('dangerouslySetInnerHTML')).map(({ rel }) => rel);
    expect(usam.filter((rel) => !LISTA_CONGELADA.includes(rel))).toEqual([]);
  });

  // FASE 163 · ADR-573 — o giro 3D do crachá tem saída para quem pediu menos movimento:
  // sem o bloco `prefers-reduced-motion`, a pessoa com vestibulopatia vê o cartão girar.
  it('o giro do crachá respeita prefers-reduced-motion', () => {
    const css = readFileSync(join(RAIZ, 'src/app/globals.css'), 'utf8');
    const blocos = css.split('@media (prefers-reduced-motion: reduce)').slice(1);
    const doCracha = blocos.find((bloco) => /^\s*\{\s*\.badge-flip-card\s*\{/.test(bloco));
    expect(doCracha, 'falta o bloco de movimento reduzido do crachá').toBeDefined();
    expect(doCracha).toMatch(/^\s*\{\s*\.badge-flip-card\s*\{[^}]*transition:\s*none/);
    expect(doCracha).toMatch(/\.badge-flip-card\[data-flipped='true'\]\s*\{[^}]*transform:\s*none/);
  });

  // FASE 178 · ADR-626 — "Pesquisa de satisfação respondida" é gatilho de missão porque a
  // pesquisa é o ÚNICO emissor de XP com a origem BONUS. Um segundo emissor faria a missão
  // "responda à pesquisa" avançar com outro fato. (O motor usa BONUS como rótulo do
  // contexto "só carta", que não avança missão — por isso ele está na lista.)
  it('só a pesquisa emite XP com a origem BONUS', () => {
    const emissores = FONTES.filter(
      ({ rel, texto }) => rel.startsWith('src/lib/') && /source:\s*'BONUS'/.test(texto),
    ).map(({ rel }) => rel);
    expect(emissores.sort()).toEqual(['src/lib/gamification/reward-engine.ts', 'src/lib/surveys/survey-service.ts']);
  });

  // FASE 178 · ADR-626 — os campos que dependem do gatilho somem por CSS (sem JavaScript).
  // A lista de gatilhos do CSS tem de ser a mesma do domínio, senão o campo aparece onde o
  // servidor o descarta (ou some onde ele valeria).
  it('o CSS dos campos condicionais usa os mesmos gatilhos do domínio', () => {
    const css = readFileSync(join(RAIZ, 'src/app/globals.css'), 'utf8').replace(/\s+/g, ' ');
    const regraDe = (campo: string) => {
      const fim = css.indexOf(`[data-mission-field='${campo}'],`, css.indexOf('display: none; } .mission-form:has('));
      const inicio = css.lastIndexOf('.mission-form:has(', fim);
      return css.slice(inicio, fim);
    };
    const gatilhosNoCss = (trecho: string) => [...trecho.matchAll(/\[value='([A-Z_]+)'\]/g)].map((m) => m[1]).sort();

    expect(gatilhosNoCss(regraDe('activity'))).toEqual([...MISSION_FILTER_TRIGGERS.activityType].sort());
    expect(gatilhosNoCss(regraDe('track'))).toEqual([...MISSION_FILTER_TRIGGERS.trackId].sort());

    for (const fato of GAMIFICATION_FACTS.filter((f) => f.condition !== null)) {
      expect(css).toContain(
        `.card-form:has(select[name='trigger'] option[value='${fato.cardTrigger}']:checked) [data-card-field='${fato.condition}']`,
      );
    }
  });
  // FASE 182 · ADR-638 — data formatada sem fuso sai no fuso do PROCESSO, e o contêiner
  // roda em UTC: "18/12/2026, 06:00" para um evento marcado às 09:00 em Salvador. Toda
  // chamada de data (`toLocaleDateString`, `toLocaleTimeString`, ou `toLocaleString` com
  // opção de data/hora) diz o fuso — o do evento, ou `PLATFORM_TIME_ZONE`.
  it('nenhuma data é formatada sem dizer o fuso', () => {
    const violacoes: string[] = [];
    for (const { rel, texto } of FONTES) {
      const chamada = /\.(toLocaleDateString|toLocaleTimeString|toLocaleString)\s*\(/g;
      for (let achado = chamada.exec(texto); achado; achado = chamada.exec(texto)) {
        const inicioDaLinha = texto.lastIndexOf('\n', achado.index) + 1;
        if (/^\s*(\*|\/\/)/.test(texto.slice(inicioDaLinha, achado.index))) continue;
        // Os argumentos, até o parêntese que fecha a chamada.
        let nivel = 1;
        let fim = chamada.lastIndex;
        while (fim < texto.length && nivel > 0) {
          if (texto[fim] === '(') nivel += 1;
          else if (texto[fim] === ')') nivel -= 1;
          fim += 1;
        }
        const argumentos = texto.slice(chamada.lastIndex, fim);
        const ehData =
          achado[1] !== 'toLocaleString' || /\b(dateStyle|timeStyle|hour|minute|day|month|weekday)\b/.test(argumentos);
        if (ehData && !/\btimeZone\b/.test(argumentos)) {
          violacoes.push(`${rel}:${texto.slice(0, achado.index).split('\n').length}`);
        }
      }
    }
    expect(violacoes).toEqual([]);
  });

  it('nenhuma página filha repete a marca no título: o modelo do layout raiz já põe "· Koveno" (F185)', () => {
    // A raiz é o único segmento em que o modelo NÃO se aplica (ele vale para os filhos).
    const raiz = new Set(['src/app/page.tsx', 'src/app/layout.tsx']);
    const repetidos = FONTES.filter(({ rel }) => /^src\/app\/.*\/(page|layout)\.tsx$/.test(rel) && !raiz.has(rel))
      .filter(({ texto }) => /title:\s*[`'"][^`'"]*·\s*Koveno[`'"]/.test(texto))
      .map(({ rel }) => rel);
    expect(repetidos).toEqual([]);
  });

  it('nenhum componente cliente importa a lista de municípios do IBGE (~140 KB no pacote, F187)', () => {
    // A tela recebe as cidades do estado escolhido pela página ou por `/api/localidades/municipios`;
    // o componente cliente só pode importar `brazil-states` (as 27 UFs, sem a lista).
    const lista = /brazil-locations|ibge-municipios\.json/;
    expect(CLIENTES.filter(({ texto }) => lista.test(texto)).map(({ rel }) => rel)).toEqual([]);
    const ufs = FONTES.find(({ rel }) => rel === 'src/domain/shared/brazil-states.ts');
    expect(ufs, 'brazil-states.ts existe').toBeDefined();
    expect(lista.test(ufs!.texto)).toBe(false);
  });

  it('todo contêiner com overflow-x-auto é posicionado (relative), senão o sr-only dentro dele alarga a página (F188)', () => {
    // O `sr-only` é `position: absolute`: o bloco que o contém é o ancestral POSICIONADO mais
    // próximo, não o que rola. Sem `relative` no contêiner, o rótulo escondido de uma coluna
    // escapa do recorte e a página inteira ganha rolagem lateral (Participantes e Panorama a
    // 375, 800 e 1024 px). A regra é sobre o código, por isso a varredura.
    const semAncora = FONTES.flatMap(({ rel, texto }) =>
      [...texto.matchAll(/(?:className=|cn\()\s*\{?\s*[`'"]([^`'"]*\boverflow-x-auto\b[^`'"]*)[`'"]/g)]
        .filter((m) => !/(^|\s)(relative|absolute|fixed|sticky)(\s|$)/.test(m[1]!))
        .map((m) => `${rel}: ${m[1]}`),
    );
    expect(semAncora).toEqual([]);
  });

  it('todo tipo de registro gravado na auditoria tem nome em português (F188 · S11)', () => {
    // O resumo da auditoria mostrava "Event api key": o rótulo é derivado do tipo quando
    // falta, e o derivado é o nome técnico. Tipo novo entra com o nome dele.
    const tipos = new Set(
      FONTES.filter(({ rel }) => !rel.startsWith('src/generated/')).flatMap(({ texto }) =>
        [...texto.matchAll(/entityType: '([A-Za-z_]+)'/g)].map((m) => m[1]!),
      ),
    );
    tipos.delete('asc');
    tipos.delete('desc');
    expect(tipos.size).toBeGreaterThan(40);
    expect([...tipos].filter((tipo) => !hasAuditEntityLabel(tipo))).toEqual([]);
  });
});
