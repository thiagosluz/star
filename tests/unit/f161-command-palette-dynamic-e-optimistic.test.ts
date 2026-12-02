/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  FASE 161 — Command Palette (`Ctrl+K`), `next/dynamic` e UI Otimista
 *
 *  Valida:
 *   1. `flattenNavGroupsToCommands` deduplica hrefs e preserva grupos RBAC.
 *   2. `buildEventContextCommands` injeta os 12 atalhos do evento ativo só em rotas de evento.
 *   3. `filterCommandPaletteItems` busca sem acento, multi-termo e prioriza rótulo.
 *   4. `nextCommandIndex` faz navegação circular segura.
 *   5. Catraca estrutural: `AppShell` monta `<CommandPalette />`, `midiakit/page.tsx` e
 *      `pesquisa/page.tsx` usam `next/dynamic`, e `EventModulesPanel` usa `useOptimistic` + `toast`.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  buildEventContextCommands,
  filterCommandPaletteItems,
  flattenNavGroupsToCommands,
  nextCommandIndex,
} from '@/domain/shell/command-palette-rules';

const ROOT = process.cwd();
const SAMPLE_EVENT_ID = '11111111-2222-4333-8444-555555555555';

describe('FASE 161 — Domínio do Command Palette (command-palette-rules)', () => {
  it('achata grupos de navegação preservando ordem e deduplicando hrefs', () => {
    const items = flattenNavGroupsToCommands([
      {
        title: 'Participação',
        items: [
          { href: '/t/ufba/dashboard', label: 'Painel' },
          { href: '/t/ufba/eventos', label: 'Eventos' },
        ],
      },
      {
        title: 'Operação',
        items: [
          { href: '/t/ufba/eventos', label: 'Eventos duplicado' },
          { href: '/t/ufba/credenciamento', label: 'Credenciamento' },
        ],
      },
    ]);

    expect(items).toHaveLength(3);
    expect(items.map((i) => i.href)).toEqual([
      '/t/ufba/dashboard',
      '/t/ufba/eventos',
      '/t/ufba/credenciamento',
    ]);
  });

  it('gera atalhos contextuais do evento ativo somente em rotas de gestão de evento com UUID', () => {
    expect(buildEventContextCommands('/t/ufba/dashboard')).toEqual([]);
    expect(buildEventContextCommands('/t/ufba/administracao/eventos/novo')).toEqual([]);

    const cmds = buildEventContextCommands(
      `/t/ufba/administracao/eventos/${SAMPLE_EVENT_ID}/programacao`,
    );
    expect(cmds).toHaveLength(13);
    expect(cmds[0]?.group).toBe('Evento atual');
    expect(cmds.some((c) => c.href.endsWith('/dados#cracha-verso'))).toBe(true);
    expect(cmds.some((c) => c.href.endsWith('/midiakit'))).toBe(true);
    expect(cmds.some((c) => c.href.endsWith('/financeiro'))).toBe(true);
    expect(cmds.some((c) => c.href.endsWith('/pesquisa'))).toBe(true);
  });

  it('filtra sem acento, suporta múltiplos termos e prioriza correspondência no rótulo', () => {
    const items = [
      ...buildEventContextCommands(`/t/ufba/administracao/eventos/${SAMPLE_EVENT_ID}`),
      ...flattenNavGroupsToCommands([
        { title: 'Participação', items: [{ href: '/t/ufba/dashboard', label: 'Painel' }] },
      ]),
    ];

    const midia = filterCommandPaletteItems(items, 'midia kit');
    expect(midia[0]?.href).toBe(`/t/ufba/administracao/eventos/${SAMPLE_EVENT_ID}/midiakit`);

    const nps = filterCommandPaletteItems(items, 'satisfacao nps');
    expect(nps[0]?.href).toBe(`/t/ufba/administracao/eventos/${SAMPLE_EVENT_ID}/pesquisa`);

    const vazio = filterCommandPaletteItems(items, 'termo-inexistente-xyz');
    expect(vazio).toEqual([]);
  });

  it('navega circularmente entre índices com segurança para lista vazia', () => {
    expect(nextCommandIndex(0, 0, 1)).toBe(0);
    expect(nextCommandIndex(0, 5, -1)).toBe(4);
    expect(nextCommandIndex(4, 5, 1)).toBe(0);
    expect(nextCommandIndex(2, 5, 1)).toBe(3);
  });
});

describe('FASE 161 — Catracas estruturais (AppShell, next/dynamic e useOptimistic)', () => {
  it('monta CommandPalette no AppShell e usa next/dynamic + useOptimistic nos alvos', () => {
    const shellSrc = fs.readFileSync(path.join(ROOT, 'src/components/shell/app-shell.tsx'), 'utf8');
    expect(shellSrc).toContain('<CommandPalette');
    expect(shellSrc).toContain('flattenNavGroupsToCommands');

    const midiakitPage = fs.readFileSync(
      path.join(ROOT, 'src/app/t/[tenantSlug]/(app)/administracao/eventos/[eventId]/midiakit/page.tsx'),
      'utf8',
    );
    expect(midiakitPage).toContain("from 'next/dynamic'");
    expect(midiakitPage).toContain('PageSkeleton');

    const pesquisaPage = fs.readFileSync(
      path.join(ROOT, 'src/app/t/[tenantSlug]/(app)/administracao/eventos/[eventId]/pesquisa/page.tsx'),
      'utf8',
    );
    expect(pesquisaPage).toContain("from 'next/dynamic'");
    expect(pesquisaPage).toContain('PageSkeleton');

    const modulesPanel = fs.readFileSync(
      path.join(ROOT, 'src/components/admin/event-modules-panel.tsx'),
      'utf8',
    );
    expect(modulesPanel).toContain('useOptimistic');
    expect(modulesPanel).toContain('toast.success');
  });
});
