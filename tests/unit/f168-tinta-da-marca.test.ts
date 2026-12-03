/**
 * FASE 168 · ADR-586 — a classe, e não a intenção: quem usa `text-primary` recebe a tinta.
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { PAPEIS_DA_PLATAFORMA } from '../../src/domain/events/event-page-theme-rules';
import { buildTenantThemeScope } from '../../src/domain/tenancy/tenant-page-theme-rules';

const CSS = readFileSync('src/app/globals.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

describe('a marca tem dois papéis', () => {
  it.each(['text', 'border', 'ring', 'outline', 'text-decoration', 'accent'])(
    'a utilidade %s-primary lê a tinta',
    (ns) => {
      expect(CSS).toContain(`--${ns}-color-primary: var(--primary-text);`);
    },
  );

  it('bg-primary continua lendo o preenchimento', () => {
    expect(CSS).toContain('--color-primary: var(--primary);');
    expect(CSS).not.toContain('--background-color-primary');
  });

  it('o claro não muda um pixel e os DOIS blocos escuros declaram a tinta', () => {
    expect(CSS.match(/--primary-text: var\(--ef-primary-container\);/g)).toHaveLength(1);
    expect(CSS.match(/--primary-text: var\(--ef-primary\);/g)).toHaveLength(2);
    expect(CSS).toContain('--ring: var(--primary-text);');
  });
});

describe('quem tem modo próprio publica a própria tinta', () => {
  it('o tema do evento publica a do modo do ORGANIZADOR', () => {
    expect(PAPEIS_DA_PLATAFORMA.light['--primary-text']).toBe('#4f46e5');
    expect(PAPEIS_DA_PLATAFORMA.dark['--primary-text']).toBe('#a5b4fc');
  });

  it('a página da instituição usa o tom legível da marca dela', () => {
    for (const visitorMode of ['claro', 'escuro'] as const) {
      const { variables } = buildTenantThemeScope({
        theme: { primaryColor: '#7b2ff7' } as never,
        visitorMode,
      });
      expect(variables['--primary-text']).toBe(variables['--brand']);
    }
  });
});
