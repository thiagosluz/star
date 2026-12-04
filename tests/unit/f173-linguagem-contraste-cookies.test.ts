/**
 * FASE 173 — Linguagem, contraste do tema e aviso de cookies.
 *
 * Três promessas, cada uma presa aqui:
 *   1. o texto concorda com o número ("1 certificado emitido", "2 certificados emitidos"), e
 *      nenhum texto novo volta a escrever "certificado(s)";
 *   2. o menu mostra papel e plano pelo nome, não pelo código do banco;
 *   3. o tema não produz página ilegível: o rótulo é medido e o par texto × fundo é conferido.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { LandingThemeFields } from '@/components/admin/landing-theme-fields';
import {
  EVENT_THEME_PALETTE,
  resolveTheme,
  themeLabelVariables,
  themeLegibilityIssue,
  themeToCssVariables,
} from '@/domain/events/landing-page';
import {
  CONTRASTE_MINIMO,
  checkThemeLegibility,
  fimDoDegrade,
  rotuloSobre,
} from '@/domain/events/theme-contrast-rules';
import { razaoDeContraste } from '@/domain/shared/color-contrast';
import { concordarPt } from '@/domain/shared/text-rules';
import { membershipDetail, planLabel, rolesLabel } from '@/domain/tenancy/membership-label-rules';

const RAIZ = path.resolve(__dirname, '../..');

describe('F173 · concordarPt — o número decide singular ou plural', () => {
  it('1 fica no singular; 0 e mais de 1 vão para o plural', () => {
    expect(concordarPt('1 certificado(s) emitido(s)')).toBe('1 certificado emitido');
    expect(concordarPt('2 certificado(s) emitido(s)')).toBe('2 certificados emitidos');
    expect(concordarPt('0 certificado(s) emitido(s)')).toBe('0 certificados emitidos');
  });

  it('cada marca concorda com o ÚLTIMO número antes dela', () => {
    expect(concordarPt('1 certificado(s) solicitado(s) — 0 gerado(s)')).toBe(
      '1 certificado solicitado — 0 gerados',
    );
    expect(concordarPt('3 inscrição(ões) · 1 vaga(s)')).toBe('3 inscrições · 1 vaga');
  });

  it('as terminações irregulares: ões, ns, is, m, es', () => {
    expect(concordarPt('2 inscrição(ões)')).toBe('2 inscrições');
    expect(concordarPt('2 mensagem(ns)')).toBe('2 mensagens');
    expect(concordarPt('1 item(ns) pago(s)')).toBe('1 item pago');
    expect(concordarPt('3 elegível(is)')).toBe('3 elegíveis');
    expect(concordarPt('2 vencedor(es)')).toBe('2 vencedores');
    expect(concordarPt('2 já existia(m)')).toBe('2 já existiam');
  });

  it('número com separador de milhar conta como um número só', () => {
    expect(concordarPt('1.000 vaga(s)')).toBe('1.000 vagas');
  });

  it('sem número antes da marca, o texto fica no plural', () => {
    expect(concordarPt('Os pedido(s) foram recusados')).toBe('Os pedidos foram recusados');
  });

  it('texto sem marca passa intacto', () => {
    expect(concordarPt('Nada a dizer (a)')).toBe('Nada a dizer (a)');
  });
});

// ─── A catraca. Reescrever ~200 textos não serve se o próximo volta a escrever "(s)". Só
// passam: comentário, `http(s)` e as linhas de código em que `(s)` é parâmetro de
// função; texto dentro de `concordarPt(...)` é o caminho certo e não conta.
const MARCA = /\b(\w+)\((s|es|ns|ões|is|m)\)/gu;
const CODIGO_PERMITIDO = [
  'src/domain/proceedings/indexing-rules.ts:escapeXml(s)',
  'src/lib/proceedings/proceedings-service.ts:Boolean(s)',
  'src/components/credentials/use-offline-queue.ts:setSummary(s)',
];

function arquivosDeCodigo(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const caminho = path.join(dir, nome);
    if (statSync(caminho).isDirectory()) return arquivosDeCodigo(caminho);
    return /\.(ts|tsx)$/.test(nome) ? [caminho] : [];
  });
}

describe('F173 · catraca — nenhum texto de interface com marca de plural', () => {
  it('não sobra "(s)", "(ões)", "(ns)"… fora de comentário e de concordarPt', () => {
    const achados: string[] = [];

    for (const arquivo of arquivosDeCodigo(path.join(RAIZ, 'src'))) {
      const relativo = path.relative(RAIZ, arquivo).replaceAll('\\', '/');
      const linhas = readFileSync(arquivo, 'utf8').split(/\r?\n/);

      linhas.forEach((linha, i) => {
        const limpa = linha.trim();
        if (/^(\*|\/\/|\/\*)/.test(limpa)) return;
        if (linha.includes('MARCA_DE_PLURAL')) return;
        const contexto = linhas.slice(Math.max(0, i - 3), i + 1).join(' ');
        if (contexto.includes('concordarPt')) return;

        for (const m of linha.matchAll(MARCA)) {
          if (m[1] === 'http') continue;
          if (CODIGO_PERMITIDO.includes(`${relativo}:${m[0]}`)) continue;
          achados.push(`${relativo}:${i + 1} → ${m[0]}`);
        }
      });
    }

    expect(achados).toEqual([]);
  });
});

describe('F173 · papel e plano pelo nome', () => {
  it('papéis viram rótulos, sem repetir', () => {
    expect(rolesLabel(['OWNER', 'OWNER'])).not.toContain('OWNER');
    expect(rolesLabel([])).toBe('Sem papel');
    expect(rolesLabel([], 'Sem papel atribuído')).toBe('Sem papel atribuído');
  });

  it('plano vira "Plano …" e código desconhecido sai como veio', () => {
    expect(planLabel('PROFESSIONAL')).toMatch(/^Plano /);
    expect(planLabel('PROFESSIONAL')).not.toContain('PROFESSIONAL');
    expect(planLabel('XYZ')).toBe('XYZ');
  });

  it('o detalhe do menu nunca mostra o código do banco', () => {
    const detalhe = membershipDetail({ roles: ['OWNER'], plan: 'FREE' });
    expect(detalhe).not.toMatch(/OWNER|FREE/);
    expect(detalhe).toContain(' · ');
    expect(membershipDetail({ roles: ['ADMIN'], plan: null })).not.toContain(' · ');
  });
});

describe('F173 · legibilidade do tema', () => {
  it('sobre cor clara o rótulo deixa de ser branco e passa do mínimo', () => {
    const amarelo = '#ffe14d';
    const rotulo = rotuloSobre([amarelo], '#1f2937');
    expect(rotulo).not.toBe('#ffffff');
    expect(razaoDeContraste(rotulo, amarelo)!).toBeGreaterThanOrEqual(CONTRASTE_MINIMO);
  });

  it('sobre cor escura o rótulo continua branco', () => {
    expect(rotuloSobre(['#1e3a8a'], '#1f2937')).toBe('#ffffff');
  });

  it('o rótulo do topo serve às DUAS pontas do degradê', () => {
    const primaria = '#1e3a8a';
    const destaque = '#fde68a';
    const vars = themeLabelVariables({ primary: primaria, accent: destaque, text: '#111827' });
    const fim = fimDoDegrade(primaria, destaque);
    const pior = Math.min(
      razaoDeContraste(vars['--ef-on-hero'], primaria)!,
      razaoDeContraste(vars['--ef-on-hero'], fim)!,
    );
    expect(pior).toBeGreaterThanOrEqual(3);
  });

  it('as variáveis do rótulo saem publicadas junto do tema', () => {
    const vars = themeToCssVariables(resolveTheme({ primaryColor: '#fef08a' }).theme);
    expect(vars['--ef-on-primary']).toBeDefined();
    expect(vars['--ef-on-hero']).toBeDefined();
    expect(vars['--ef-on-primary']).not.toBe('#ffffff');
  });

  it('texto × fundo ilegível é recusado com a razão medida, em português', () => {
    const problema = checkThemeLegibility({ text: '#cccccc', background: '#ffffff' });
    expect(problema).not.toBeNull();
    expect(problema!.ratio).toBeLessThan(CONTRASTE_MINIMO);
    expect(problema!.message).toMatch(/contraste de 1,6:1, e o mínimo é 4,5:1/);
  });

  it('par legível ou impossível de medir não é problema', () => {
    expect(checkThemeLegibility({ text: '#111827', background: '#ffffff' })).toBeNull();
    expect(checkThemeLegibility({ text: 'azul', background: '#ffffff' })).toBeNull();
  });

  it('o papel não escolhido entra com o padrão do modo', () => {
    // Só o texto claro, no modo claro: o fundo padrão é claro e o par fica ilegível.
    const claro = resolveTheme({ textColor: '#eeeeee', colorMode: 'light' }).theme;
    expect(themeLegibilityIssue(claro)).not.toBeNull();
    // O tema padrão é legível nos dois modos.
    for (const modo of ['light', 'dark'] as const) {
      const paleta = EVENT_THEME_PALETTE[modo];
      expect(checkThemeLegibility({ text: paleta.text, background: paleta.background })).toBeNull();
    }
  });

  it('o CSS do tema usa o rótulo medido, não branco fixo', () => {
    const css = readFileSync(
      path.join(RAIZ, 'src/app/t/[tenantSlug]/(public)/eventos/event-theme.css'),
      'utf8',
    );
    expect(css).toContain('var(--ef-on-primary)');
    expect(css).toContain('var(--ef-on-hero)');
  });
});

describe('F173 · o editor avisa antes de salvar', () => {
  const tema = (textColor: string) => ({
    primaryColor: '#1d4ed8',
    secondaryColor: '',
    accentColor: '',
    backgroundColor: '#ffffff',
    textColor,
    colorMode: 'light',
    radius: 12,
    fontFamily: 'inter',
    spacing: 'normal',
    heroStyle: 'gradient',
    animation: 'none',
  });

  it('par ilegível mostra o aviso com a medida, no mesmo texto da recusa', () => {
    const html = renderToStaticMarkup(createElement(LandingThemeFields, { theme: tema('#dddddd') }));
    expect(html).toContain('data-testid="theme-legibility-warning"');
    expect(html).toContain('contraste de 1,4:1');
  });

  it('par legível não mostra aviso nenhum', () => {
    const html = renderToStaticMarkup(createElement(LandingThemeFields, { theme: tema('#111827') }));
    expect(html).not.toContain('theme-legibility-warning');
  });
});

describe('F173 · aviso de cookies compacto', () => {
  const banner = readFileSync(path.join(RAIZ, 'src/components/privacy/cookie-consent-banner.tsx'), 'utf8');

  it('não cita nomes técnicos de cookie (o inventário fica em /privacidade)', () => {
    expect(banner).not.toMatch(/<code>|ef_tema<|ef_nav</);
  });

  it('mantém as duas escolhas e o link para o detalhe', () => {
    expect(banner).toContain('Só essenciais');
    expect(banner).toContain('Aceitar preferências');
    expect(banner).toContain('/privacidade#cookies');
  });

  it('fica no fluxo, no topo: não flutua sobre conteúdo nem sobre a barra do celular', () => {
    expect(banner).not.toMatch(/\b(sticky|fixed)\b/);
    const layout = readFileSync(path.join(RAIZ, 'src/app/layout.tsx'), 'utf8');
    expect(layout.indexOf('<CookieConsentBanner />')).toBeLessThan(layout.indexOf('{children}'));
  });
});
